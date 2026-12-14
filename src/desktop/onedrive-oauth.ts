import { createHash, randomBytes } from 'node:crypto'
import { createServer } from 'node:http'

const authority = 'https://login.microsoftonline.com/consumers/oauth2/v2.0'
const scopes = 'https://graph.microsoft.com/Files.Read https://graph.microsoft.com/Files.ReadWrite.AppFolder offline_access'
type Credential = { accessToken: string; expiresAt: number; refreshToken?: string }
const callbackPath = '/oauth/onedrive'
const signInTimeout = 5 * 60_000

export function createOneDriveOAuth({ clientId, fetcher, openExternal }: {
  clientId: string | undefined
  fetcher: typeof fetch
  openExternal: (url: string) => Promise<void>
}) {
  let credential: Credential | undefined
  let pending: AbortController | undefined
  let refreshing: { controller: AbortController; promise: Promise<string> } | undefined

  async function exchange(params: Record<string, string>, signal: AbortSignal, previous?: Credential): Promise<Credential> {
    const result = await fetcher(`${authority}/token`, {
      method: 'POST', redirect: 'error', signal,
      body: new URLSearchParams({ client_id: clientId ?? '', scope: scopes, ...params }),
    })
    if (!result.ok) {
      if (result.status === 400 || result.status === 401) {
        if (previous && credential === previous) credential = undefined
        throw new Error('Microsoft could not authorize OneDrive. Sign in again to continue.')
      }
      throw new Error('Microsoft could not complete OneDrive sign-in.')
    }
    const token = await result.json()
    const granted = new Set(typeof token.scope === 'string' && token.scope.toLowerCase()
      .split(/\s+/).map((scope: string) => scope.replace(/^https:\/\/graph\.microsoft\.com\//, '')) || [])
    const verifiedScopes = (previous && token.scope === undefined) ||
      (granted.has('files.read') && granted.has('files.readwrite.appfolder'))
    if (typeof token.access_token !== 'string' || !/^[a-zA-Z0-9._~+/-]+=*$/.test(token.access_token) ||
      typeof token.token_type !== 'string' || token.token_type.toLowerCase() !== 'bearer' ||
      !Number.isSafeInteger(token.expires_in) || token.expires_in <= 30 ||
      !verifiedScopes || (token.refresh_token !== undefined &&
        (typeof token.refresh_token !== 'string' || !token.refresh_token || token.refresh_token.length > 16384))) {
      throw new Error('Microsoft did not grant the OneDrive read and app-folder permissions.')
    }
    signal.throwIfAborted()
    return { accessToken: token.access_token, expiresAt: Date.now() + (token.expires_in - 30) * 1000,
      refreshToken: token.refresh_token ?? previous?.refreshToken }
  }

  return {
    async connect() {
      if (!clientId || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(clientId)) {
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
          scope: scopes, state, code_challenge_method: 'S256',
          code_challenge: createHash('sha256').update(verifier).digest('base64url'),
        })
        const opened = openExternal(`${authority}/authorize?${query}`).catch(() => {
          throw new Error('Could not open the browser for OneDrive sign-in.')
        })
        const code = await Promise.race([callback, opened.then(() => callback)])
        server.close()
        const next = await exchange({ grant_type: 'authorization_code', redirect_uri: redirectUri,
          code, code_verifier: verifier }, signal)
        signal.throwIfAborted()
        refreshing?.controller.abort()
        refreshing = undefined
        credential = next
      } finally {
        pending = undefined
        signal.removeEventListener('abort', cancelled)
        server.close()
        server.closeAllConnections()
      }
    },
    async token() {
      const current = credential
      if (!current) throw new Error('Sign in to OneDrive to continue.')
      if (current.expiresAt > Date.now()) return current.accessToken
      if (!current.refreshToken) throw new Error('Sign in to OneDrive to continue.')
      if (refreshing) return refreshing.promise
      const controller = new AbortController()
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(30_000)])
      const promise = exchange({ grant_type: 'refresh_token', refresh_token: current.refreshToken }, signal, current)
        .then(next => {
          if (credential !== current) throw new Error('OneDrive sign-in changed. Try again.')
          credential = next
          return next.accessToken
        }).finally(() => {
          if (refreshing?.controller === controller) refreshing = undefined
        })
      refreshing = { controller, promise }
      return promise
    },
    disconnect() {
      pending?.abort()
      refreshing?.controller.abort()
      refreshing = undefined
      credential = undefined
    },
  }
}
