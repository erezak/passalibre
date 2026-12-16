import { createHash, randomBytes } from 'node:crypto'
import { createServer } from 'node:http'

const authority = 'https://login.microsoftonline.com/consumers/oauth2/v2.0'
type Mode = 'import' | 'backup'
type Credential = { accessToken: string; expiresAt: number; refreshToken?: string; mode: Mode }
type CredentialStore = {
  read(): Promise<string | undefined>
  write(value: string): Promise<void>
  clear(): Promise<void>
}
const clientIdPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const validRefresh = (value: unknown): value is string =>
  typeof value === 'string' && value.length <= 16384 && /^[\x21-\x7e]+$/.test(value)
const scopes = (mode: Mode) => [
  'https://graph.microsoft.com/Files.Read',
  ...(mode === 'backup' ? ['https://graph.microsoft.com/Files.ReadWrite.AppFolder'] : []),
  'offline_access',
].join(' ')
const allows = (current: Credential, mode: Mode) => mode === 'import' || current.mode === 'backup'
const callbackPath = '/oauth/onedrive'
const signInTimeout = 5 * 60_000

export function createOneDriveOAuth({ clientId, fetcher, openExternal, store }: {
  clientId: string | undefined
  fetcher: typeof fetch
  openExternal: (url: string) => Promise<void>
  store?: CredentialStore
}) {
  let credential: Credential | undefined
  let pending: AbortController | undefined
  let refreshing: { controller: AbortController; promise: Promise<string> } | undefined

  let revision = 0
  let restored: Promise<void> | undefined
  let storage = Promise.resolve()

  function storeChange(change: () => Promise<void>) {
    const operation = storage.then(change)
    storage = operation.catch(() => {})
    return operation
  }

  function restore() {
    if (!store || !clientId || !clientIdPattern.test(clientId)) return Promise.resolve()
    const currentRevision = revision
    return restored ??= store.read().then(raw => {
      if (!raw || currentRevision !== revision || credential) return
      try {
        const saved = JSON.parse(raw)
        if (saved?.version === 1 && saved.clientId === clientId && validRefresh(saved.refreshToken) &&
          (saved.mode === 'import' || saved.mode === 'backup')) {
          credential = { accessToken: '', expiresAt: 0, refreshToken: saved.refreshToken, mode: saved.mode }
        }
      } catch {
        // A malformed record cannot authenticate this session.
      }
    }).catch(error => {
      if (currentRevision === revision) restored = undefined
      throw error
    })
  }

  async function persist(next: Credential) {
    if (!store) return
    if (!next.refreshToken) throw new Error('Microsoft did not grant persistent OneDrive sign-in.')
    await storeChange(() => store.write(JSON.stringify({
      version: 1, clientId, mode: next.mode, refreshToken: next.refreshToken,
    })))
  }

  async function exchange(params: Record<string, string>, signal: AbortSignal, mode: Mode,
    previous?: Credential): Promise<Credential> {
    const result = await fetcher(`${authority}/token`, {
      method: 'POST', redirect: 'error', signal,
      body: new URLSearchParams({ client_id: clientId ?? '', scope: scopes(mode), ...params }),
    })
    signal.throwIfAborted()
    if (!result.ok) {
      if (result.status === 400 || result.status === 401) {
        if (previous && credential === previous) {
          credential = undefined
          if (store) await storeChange(() => store.clear())
        }
        throw new Error('Microsoft could not authorize OneDrive. Sign in again to continue.')
      }
      throw new Error('Microsoft could not complete OneDrive sign-in.')
    }
    const token = await result.json()
    const granted = new Set(typeof token?.scope === 'string' && token.scope.toLowerCase()
      .split(/\s+/).map((scope: string) => scope.replace(/^https:\/\/graph\.microsoft\.com\//, '')) || [])
    const verifiedScopes = (previous && token?.scope === undefined) ||
      (granted.has('files.read') && (mode !== 'backup' || granted.has('files.readwrite.appfolder')))
    if (typeof token?.access_token !== 'string' || !/^[a-zA-Z0-9._~+/-]+=*$/.test(token.access_token) ||
      typeof token.token_type !== 'string' || token.token_type.toLowerCase() !== 'bearer' ||
      !Number.isSafeInteger(token.expires_in) || token.expires_in <= 30 ||
      !verifiedScopes || (token.refresh_token !== undefined &&
        !validRefresh(token.refresh_token))) {
      throw new Error('Microsoft did not grant the required OneDrive permissions.')
    }
    signal.throwIfAborted()
    return { accessToken: token.access_token, expiresAt: Date.now() + (token.expires_in - 30) * 1000,
      refreshToken: token.refresh_token ?? previous?.refreshToken, mode }
  }

  return {
    async connect(mode: Mode = 'import', validate?: (accessToken: string) => Promise<void>) {
      if (!clientId || !clientIdPattern.test(clientId)) {
        throw new Error('OneDrive sign-in requires a configured Microsoft application ID.')
      }
      if (pending) throw new Error('OneDrive sign-in is already in progress.')
      const controller = new AbortController()
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(signInTimeout)])
      pending = controller
      const state = randomBytes(32).toString('base64url')
      const verifier = randomBytes(32).toString('base64url')
      let resolve!: (code: string) => void
      let reject!: (reason: Error) => void
      const callback = new Promise<string>((accept, fail) => {
        resolve = accept
        reject = fail
      })
      const cancelled = () => reject(new Error('OneDrive sign-in was canceled or timed out.'))
      void callback.catch(() => {})
      const server = createServer((request, response) => {
        const address = server.address()
        const host = address && typeof address !== 'string' ? `localhost:${address.port}` : ''
        let url: URL
        try {
          if (!request.url?.startsWith('/') || request.url.startsWith('//') || request.headers.host !== host) throw new Error()
          url = new URL(request.url, 'http://localhost')
        } catch {
          response.writeHead(400).end()
          return
        }
        if (request.method !== 'GET' || url.pathname !== callbackPath ||
          url.searchParams.getAll('state').length !== 1 || url.searchParams.get('state') !== state) {
          response.writeHead(400).end()
          return
        }
        const codes = url.searchParams.getAll('code')
        if (codes.length !== 1 || !codes[0] || codes[0].length > 8192 || url.searchParams.has('error')) {
          response.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' })
            .end('OneDrive sign-in failed. Return to Passalibre to try again.')
          reject(new Error('Microsoft did not authorize OneDrive access.'))
          return
        }
        response.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' })
          .end('Return to Passalibre to finish signing in.')
        resolve(codes[0])
      })
      signal.addEventListener('abort', cancelled, { once: true })
      try {
        await new Promise<void>((ready, fail) => {
          server.once('error', fail)
          server.listen({ host: '127.0.0.1', port: 0 }, ready)
        })
        const address = server.address()
        if (!address || typeof address === 'string') throw new Error('Could not start OneDrive sign-in.')
        const redirectUri = `http://localhost:${address.port}${callbackPath}`
        const query = new URLSearchParams({
          client_id: clientId, response_type: 'code', redirect_uri: redirectUri,
          scope: scopes(mode), state, code_challenge_method: 'S256',
          code_challenge: createHash('sha256').update(verifier).digest('base64url'),
        })
        const opened = openExternal(`${authority}/authorize?${query}`).catch(() => {
          throw new Error('Could not open the browser for OneDrive sign-in.')
        })
        const code = await Promise.race([callback, opened.then(() => callback)])
        server.close()
        const next = await exchange({ grant_type: 'authorization_code', redirect_uri: redirectUri,
          code, code_verifier: verifier }, signal, mode)
        signal.throwIfAborted()
        await validate?.(next.accessToken)
        signal.throwIfAborted()
        refreshing?.controller.abort()
        refreshing = undefined
        await persist(next)
        signal.throwIfAborted()
        credential = next
      } finally {
        pending = undefined
        signal.removeEventListener('abort', cancelled)
        server.close()
        server.closeAllConnections()
      }
    },
    async isConnected(mode: Mode = 'import') {
      await restore()
      return Boolean(credential && allows(credential, mode) &&
        (credential.refreshToken || credential.expiresAt > Date.now()))
    },
    async token(mode: Mode = 'import') {
      await restore()
      const current = credential
      if (!current) throw new Error('Sign in to OneDrive to continue.')
      if (!allows(current, mode)) throw new Error('Connect OneDrive backup to continue.')
      if (current.expiresAt > Date.now()) return current.accessToken
      if (!current.refreshToken) throw new Error('Sign in to OneDrive to continue.')
      if (pending) throw new Error('Wait for OneDrive sign-in to finish.')
      if (refreshing) return refreshing.promise
      const controller = new AbortController()
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(30_000)])
      const promise = exchange({ grant_type: 'refresh_token', refresh_token: current.refreshToken }, signal, current.mode, current)
        .then(async next => {
          if (credential !== current) throw new Error('OneDrive sign-in changed. Try again.')
          await persist(next)
          if (credential !== current) throw new Error('OneDrive sign-in changed. Try again.')
          credential = next
          return next.accessToken
        }).finally(() => {
          if (refreshing?.controller === controller) refreshing = undefined
        })
      refreshing = { controller, promise }
      return promise
    },
    async disconnect() {
      revision++
      restored = Promise.resolve()
      pending?.abort()
      refreshing?.controller.abort()
      refreshing = undefined
      credential = undefined
      if (store) await storeChange(() => store.clear())
    },
  }
}
