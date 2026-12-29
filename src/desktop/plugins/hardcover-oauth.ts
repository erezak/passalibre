import { createHash, randomBytes } from 'node:crypto'
import { createServer, type Server, type ServerResponse } from 'node:http'

import { hardcoverOAuthScheme } from '../../shared/included-plugins.js'
export { hardcoverOAuthScheme }

const issuer = 'https://api.hardcover.app'
const authorizeEndpoint = 'https://hardcover.app/oauth2/authorize'
const tokenEndpoint = `${issuer}/oauth2/token`
const catalogScope = 'read:catalog'
const readingStatusScopes = ['read:me:content', 'read:library', 'write:library'] as const
const validScope = /^[a-z][a-z0-9:_-]*(?: +[a-z][a-z0-9:_-]*)*$/
const readingAuthorization = 'Authorize reading status sync in Hardcover settings before syncing.'
const callbackPath = '/oauth/hardcover'
const customCallback = `${hardcoverOAuthScheme}:${callbackPath}`
const loopbackHost = '127.0.0.1'
const signInTimeout = 180_000
const tokenTimeout = 15_000
const responseLimit = 64 * 1024

type CredentialStore = {
  read(): Promise<string | undefined>
  write(value: string): Promise<void>
  clear(): Promise<void>
}
const validAccess = /^[a-zA-Z0-9._~+/\-]+=*$/
const validRefresh = /^[\x21-\x7e]+$/

type AccessToken = (() => Promise<string>) & {
  supportsReadingStatus(): boolean
  getReadingStatusToken(): Promise<string>
}
type Tokens = { access: string; refresh?: string; expiresAt?: number; refreshAt?: number; scope?: string; readingStatusSync?: true }

function hasCatalogScope(scope: string) {
  const scopes = new Set(scope.split(/ +/))
  return scopes.has('all') || scopes.has(catalogScope) || (scopes.has('read:catalog:data') && scopes.has('read:catalog:search'))
}

function hasReadingStatusScope(scope?: string) {
  const scopes = new Set(scope?.split(/ +/))
  // Hardcover may return parent permissions or their complete expanded set.
  // The caller must still opt into reading sync separately.
  return scopes.has('all') || (scopes.has('write:library') &&
    (scopes.has('read:me:content') || scopes.has('read:me')) &&
    (scopes.has('read:library') || ['public', 'following', 'private'].every(level => scopes.has('read:library:' + level))))
}
type Pending = {
  state: string
  readingStatusSync: boolean
  verifier: string
  redirectUri?: string
  controller: AbortController
  timer: ReturnType<typeof setTimeout>
  listener?: Server
  used: boolean
  resolve: (tokens: Tokens) => void
  reject: (error: Error) => void
}

function writeCallback(response: ServerResponse, status: number, message: string) {
  response.writeHead(status, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'",
    Connection: 'close',
  })
  response.end(message)
}

// Never propagate a response body, callback URL or transport exception to the renderer.
class SignInError extends Error {}

function exchangeFailure(status: number, code?: unknown) {
  const prefix = `Hardcover sign-in failed (HTTP ${status}). `
  if (status === 429) return new SignInError(prefix + 'Too many requests. Wait a few minutes before signing in again.')
  if (status >= 500) return new SignInError(prefix + 'Hardcover is temporarily unavailable. Try again later.')
  if (code === 'invalid_grant') return new SignInError(prefix + 'Hardcover rejected the authorization code. Start a new sign-in.')
  if (code === 'invalid_client' || code === 'unauthorized_client') {
    return new SignInError(prefix + 'Hardcover rejected the Passalibre app registration.')
  }
  if (code === 'invalid_scope') return new SignInError(prefix + 'Hardcover rejected the requested permissions.')
  if (status === 407) return new SignInError(prefix + 'Check your proxy authentication settings.')
  return new SignInError(prefix + 'The token endpoint rejected the request.')
}

async function readTokens(response: Response): Promise<Tokens> {
  const length = response.headers.get('content-length')
  if (!response.body || (length !== null && (!/^\d+$/.test(length) || Number(length) > responseLimit))) {
    void response.body?.cancel().catch(() => {})
    if (!response.ok) throw exchangeFailure(response.status)
    throw new SignInError('Hardcover returned an empty or oversized sign-in response.')
  }
  const reader = response.body.getReader()
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let size = 0
  let json = ''
  try {
    while (true) {
      const chunk = await reader.read()
      if (chunk.done) break
      size += chunk.value.byteLength
      if (size > responseLimit) throw response.ok ? new SignInError('Hardcover returned an oversized sign-in response.') : exchangeFailure(response.status)
      json += decoder.decode(chunk.value, { stream: true })
    }
    json += decoder.decode()
  } catch (error) {
    void reader.cancel().catch(() => {})
    throw error
  } finally {
    reader.releaseLock()
  }
  if (!response.ok) {
    let code: unknown
    try { code = JSON.parse(json)?.error } catch { /* Some gateways return HTML. */ }
    throw exchangeFailure(response.status, code)
  }
  const token = JSON.parse(json)
  if (typeof token?.token_type !== 'string' || token.token_type.toLowerCase() !== 'bearer' ||
      typeof token.access_token !== 'string' || !validAccess.test(token.access_token)) {
    throw new SignInError('Hardcover did not return a valid Bearer access token.')
  }
  const scope: unknown = token.scope
  if (scope !== undefined && (typeof scope !== 'string' || scope.length > 1024 ||
      !validScope.test(scope) || !hasCatalogScope(scope))) {
    throw new SignInError('Hardcover did not confirm catalog access. Review Passalibre permissions in Hardcover.')
  }
  const refresh = typeof token.refresh_token === 'string' && validRefresh.test(token.refresh_token)
    ? token.refresh_token
    : undefined
  const lifetime = typeof token.expires_in === 'number' && Number.isSafeInteger(token.expires_in) && token.expires_in >= 0
    ? token.expires_in * 1_000
    : undefined
  if (lifetime === undefined) return { access: token.access_token, refresh, scope }
  const now = Date.now()
  return {
    access: token.access_token,
    refresh,
    scope,
    expiresAt: now + lifetime,
    refreshAt: now + lifetime - Math.min(30_000, lifetime / 10),
  }
}

export function createHardcoverOAuth({ clientId, fetcher, openExternal, store }: {
  clientId: string
  fetcher: typeof fetch
  openExternal: (url: string) => Promise<void>
  store?: CredentialStore
}) {
  let pending: Pending | undefined
  let credentials: Promise<AccessToken | undefined> | undefined

  function save(tokens: Tokens) {
    return store?.write(JSON.stringify({ version: 1, clientId, ...tokens }))
  }

  async function restore() {
    const saved = await store?.read()
    if (!saved) return
    try {
      const { version, clientId: savedClientId, access, refresh, expiresAt, refreshAt, scope, readingStatusSync } = JSON.parse(saved)
      if (version !== 1 || savedClientId !== clientId || typeof access !== 'string' || !validAccess.test(access) ||
          (refresh !== undefined && (typeof refresh !== 'string' || !validRefresh.test(refresh))) ||
          (expiresAt !== undefined && (!Number.isFinite(expiresAt) || expiresAt <= 0 ||
            !Number.isFinite(refreshAt) || refreshAt <= 0 || refreshAt > expiresAt)) ||
          (expiresAt === undefined && refreshAt !== undefined) ||
          (scope !== undefined && (typeof scope !== 'string' || scope.length > 1024 ||
            !validScope.test(scope) || !hasCatalogScope(scope))) ||
          (readingStatusSync !== undefined && readingStatusSync !== true)) throw new Error()
      if (!refresh && expiresAt !== undefined && expiresAt <= Date.now()) return
      return getAccessToken({ access, refresh, expiresAt, refreshAt, scope, readingStatusSync })
    } catch {
      throw new Error('Could not restore your Hardcover sign-in. Sign in again or disconnect to clear it.')
    }
  }

  async function exchange(parameters: Record<string, string>, cancellation?: AbortSignal) {
    const timeout = AbortSignal.timeout(tokenTimeout)
    const signal = cancellation ? AbortSignal.any([cancellation, timeout]) : timeout
    let onAbort: () => void = () => {}
    const aborted = new Promise<never>((_resolve, reject) => {
      onAbort = () => reject(signal.reason)
      signal.addEventListener('abort', onAbort, { once: true })
    })
    try {
      signal.throwIfAborted()
      const response = fetcher(tokenEndpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json',
          'User-Agent': 'Passalibre/Hardcover-13', 'X-Hardcover-Client': 'Passalibre/Hardcover-13',
        },
        body: new URLSearchParams({ ...parameters, client_id: clientId }).toString(),
        credentials: 'omit',
        redirect: 'error',
        cache: 'no-store',
        referrerPolicy: 'no-referrer',
        signal,
      }).then(async response => {
        try { return await readTokens(response) }
        catch (error) {
          if (error instanceof SignInError) throw error
          if (!response.ok) throw exchangeFailure(response.status)
          throw new SignInError('Hardcover returned an unreadable token response. Check your network or proxy settings.')
        }
      })
      return await Promise.race([response, aborted])
    } catch (error) {
      if (timeout.aborted) throw new Error('Hardcover token exchange timed out after 15 seconds. Check your network or proxy settings.')
      if (error instanceof SignInError) throw error
      throw new Error('Could not reach the Hardcover token endpoint. Check your network or proxy settings.')
    } finally {
      signal.removeEventListener('abort', onAbort)
    }
  }

  function getAccessToken(tokens: Tokens): AccessToken {
    let current = tokens
    let refreshing: Promise<string> | undefined
    async function accessToken() {
      const now = Date.now()
      if (refreshing) return refreshing
      if (current.refresh && current.refreshAt !== undefined && now >= current.refreshAt) {
        const refreshToken = current.refresh
        // Remove the old refresh token from disk before the server can spend it.
        // If the response is lost or the app exits, the old token must never be replayed.
        const spent = { ...current, refresh: undefined }
        refreshing = (async () => {
          await save(spent)
          current = spent
          const next = await exchange({ grant_type: 'refresh_token', refresh_token: refreshToken })
          const updated = { ...next, scope: next.scope ?? current.scope, readingStatusSync: current.readingStatusSync }
          await save(updated)
          current = updated
          return current.access
        })()
          .catch(() => {
            if (current.expiresAt !== undefined && Date.now() < current.expiresAt) return current.access
            throw new Error('Your Hardcover session expired. Please sign in again.')
          })
          .finally(() => { refreshing = undefined })
        return refreshing
      }
      if (current.expiresAt !== undefined && now >= current.expiresAt) {
        throw new Error('Your Hardcover session expired. Please sign in again.')
      }
      return current.access
    }
    const supportsReadingStatus = () => current.readingStatusSync === true && hasReadingStatusScope(current.scope)
    return Object.assign(accessToken, {
      supportsReadingStatus,
      async getReadingStatusToken() {
        if (!supportsReadingStatus()) throw new Error(readingAuthorization)
        const token = await accessToken()
        if (!supportsReadingStatus()) throw new Error(readingAuthorization)
        return token
      },
    })
  }

  function getCredential() {
    if (!credentials) {
      const restoration = restore().catch(error => {
        if (credentials === restoration) credentials = undefined
        throw error
      })
      credentials = restoration
    }
    return credentials
  }

  function finish(flow: Pending, result: Error | Tokens) {
    if (pending !== flow) return
    pending = undefined
    clearTimeout(flow.timer)
    flow.listener?.close()
    if (result instanceof Error) {
      flow.controller.abort()
      if (!flow.used) flow.listener?.closeAllConnections()
      flow.reject(result)
    } else {
      flow.resolve(result)
    }
  }

  function acceptCallback(flow: Pending, rawUrl: string): boolean {
    // Compare the raw address so URL normalization cannot turn another path or authority into the callback.
    if (pending !== flow || flow.used || !flow.redirectUri || rawUrl.length > 16_384 || rawUrl.includes('#') ||
        rawUrl.split('?', 1)[0] !== flow.redirectUri || /[\t\r\n]/.test(rawUrl)) return false
    const query = new URL(rawUrl).searchParams
    const states = query.getAll('state')
    const issuers = query.getAll('iss')
    const codes = query.getAll('code')
    const errors = query.getAll('error')
    if (states.length !== 1 || states[0] !== flow.state || issuers.length !== 1 || issuers[0] !== issuer ||
        !(codes.length === 1 && /^[\x21-\x7e]+$/.test(codes[0]) && errors.length === 0 ||
          errors.length === 1 && errors[0] && codes.length === 0)) return false

    flow.used = true
    flow.listener?.close()
    if (errors.length) {
      finish(flow, new Error('Hardcover sign-in was declined or could not be authorized.'))
    } else {
      void exchange({
        grant_type: 'authorization_code',
        code: codes[0],
        redirect_uri: flow.redirectUri,
        code_verifier: flow.verifier,
      }, flow.controller.signal).then(
        tokens => finish(flow, tokens),
        error => finish(flow, error),
      )
    }
    return true
  }

  function openBrowser(flow: Pending, redirectUri: string) {
    flow.redirectUri = redirectUri
    const url = new URL(authorizeEndpoint)
    url.search = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: flow.readingStatusSync ? [catalogScope, ...readingStatusScopes].join(' ') : catalogScope,
      state: flow.state,
      code_challenge: createHash('sha256').update(flow.verifier).digest('base64url'),
      code_challenge_method: 'S256',
    }).toString()
    void Promise.resolve().then(() => {
      if (pending === flow) return openExternal(url.href)
    }).catch(() => {
      finish(flow, new Error('Passalibre could not open a browser for Hardcover sign-in.'))
    })
  }

  function listen(flow: Pending) {
    const listener = createServer({ headersTimeout: 5_000, requestTimeout: 10_000 }, (request, response) => {
      const address = listener.address()
      if (!address || typeof address === 'string') {
        writeCallback(response, 400, 'Invalid Hardcover sign-in callback.')
        return
      }
      const authority = `${loopbackHost}:${address.port}`
      const accepted = request.method === 'GET' && request.headers.host === authority &&
        request.url?.startsWith(`${callbackPath}?`) && acceptCallback(flow, `http://${authority}${request.url}`)
      if (accepted) writeCallback(response, 200, 'Return to Passalibre to see the result of your Hardcover sign-in.')
      else writeCallback(response, 400, 'Invalid Hardcover sign-in callback.')
    })
    flow.listener = listener
    listener.on('error', () => finish(flow, new Error('Passalibre could not start the Hardcover sign-in listener.')))
    listener.setTimeout(10_000, socket => socket.destroy())
    listener.listen(0, loopbackHost, () => {
      const address = listener.address()
      if (pending === flow && address && typeof address !== 'string') {
        openBrowser(flow, `http://${loopbackHost}:${address.port}${callbackPath}`)
      }
    })
  }

  return {
    async signIn(useCustomCallback: boolean, readingStatusSync = false) {
      if (pending) throw new Error('A Hardcover sign-in is already in progress.')
      const tokens = await new Promise<Tokens>((resolve, reject) => {
        const flow: Pending = {
          state: randomBytes(24).toString('base64url'),
          readingStatusSync,
          verifier: randomBytes(32).toString('base64url'),
          controller: new AbortController(),
          timer: setTimeout(() => finish(flow, new Error('Hardcover sign-in timed out. Please try again.')), signInTimeout),
          used: false,
          resolve,
          reject,
        }
        pending = flow
        if (useCustomCallback) openBrowser(flow, customCallback)
        else listen(flow)
      })
      if (readingStatusSync && !hasReadingStatusScope(tokens.scope)) {
        throw new Error('Hardcover did not grant reading status access. Check the authorized app permissions and try again.')
      }
      if (store && (!tokens.refresh || tokens.expiresAt === undefined)) {
        throw new Error('Hardcover did not provide a renewable sign-in. Please try again.')
      }
      if (readingStatusSync) tokens.readingStatusSync = true
      await save(tokens)
      const accessToken = getAccessToken(tokens)
      credentials = Promise.resolve(accessToken)
      return accessToken
    },
    getCredential,
    async getReadingStatusCredential() {
      const access = await getCredential()
      return access?.supportsReadingStatus() ? access.getReadingStatusToken : undefined
    },
    async disconnect() {
      await store?.clear()
      credentials = Promise.resolve(undefined)
    },
    cancel() {
      if (pending) finish(pending, new Error('Hardcover sign-in was cancelled.'))
    },
    acceptDeepLink(url: string) {
      return pending?.redirectUri === customCallback && acceptCallback(pending, url)
    },
  }
}
