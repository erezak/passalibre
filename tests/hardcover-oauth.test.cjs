const assert = require('node:assert/strict')
const { createHash } = require('node:crypto')
const { request } = require('node:http')
const { test } = require('node:test')
const { createHardcoverOAuth, hardcoverOAuthScheme } = require('../dist/desktop/desktop/plugins/hardcover-oauth.js')

const clientId = 'public-client-id'
const issuer = 'https://api.hardcover.app'
const makeTokens = (extra = {}) => Response.json({ token_type: 'Bearer', access_token: 'access-token', ...extra })

function startOAuth(t, { useCustomCallback = true, readingStatusSync = false, fetcher = async () => makeTokens() } = {}) {
  const browser = Promise.withResolvers()
  const oauth = createHardcoverOAuth({ clientId, fetcher, openExternal: async url => browser.resolve(new URL(url)) })
  const signIn = oauth.signIn(useCustomCallback, readingStatusSync)
  // Observe failures immediately while tests inspect the callback or wait for cancellation.
  void signIn.catch(() => {})
  t.after(() => oauth.cancel())
  return { oauth, signIn, opened: browser.promise }
}

function callback(auth, params = {}) {
  const query = new URLSearchParams({ state: auth.searchParams.get('state'), iss: issuer, code: 'auth-code', ...params })
  return `${auth.searchParams.get('redirect_uri')}?${query}`
}

test('Hardcover OAuth uses the system-browser authorization code flow with PKCE S256 and catalog scope', async t => {
  const sent = []
  const { oauth, signIn, opened } = startOAuth(t, {
    fetcher: async (url, init) => {
      sent.push({ url, init })
      return makeTokens()
    },
  })
  const auth = await opened
  assert.equal(hardcoverOAuthScheme, 'dev.booklane.passalibre')
  assert.equal(auth.origin + auth.pathname, 'https://hardcover.app/oauth2/authorize')
  assert.equal(auth.searchParams.get('client_id'), clientId)
  assert.equal(auth.searchParams.get('redirect_uri'), 'dev.booklane.passalibre:/oauth/hardcover')
  assert.equal(auth.searchParams.get('response_type'), 'code')
  assert.equal(auth.searchParams.get('scope'), 'read:catalog')
  assert.equal(auth.searchParams.get('code_challenge_method'), 'S256')
  assert.match(auth.searchParams.get('state'), /^[A-Za-z0-9_-]{32}$/)
  assert.equal(oauth.acceptDeepLink(callback(auth)), true)
  assert.equal(oauth.acceptDeepLink(callback(auth)), false)
  const getAccessToken = await signIn
  assert.equal(await getAccessToken(), 'access-token')
  assert.equal(sent.length, 1)
  const { url, init } = sent[0]
  assert.equal(url, `${issuer}/oauth2/token`)
  assert.equal(init.method, 'POST')
  assert.equal(init.redirect, 'error')
  assert.equal(init.credentials, 'omit')
  assert.equal(init.headers['Content-Type'], 'application/x-www-form-urlencoded')
  const form = new URLSearchParams(init.body)
  const verifier = form.get('code_verifier')
  assert.match(verifier, /^[A-Za-z0-9_-]{43}$/)
  assert.equal(auth.searchParams.get('code_challenge'), createHash('sha256').update(verifier).digest('base64url'))
  assert.deepEqual(Object.fromEntries(form), {
    grant_type: 'authorization_code',
    code: 'auth-code',
    redirect_uri: 'dev.booklane.passalibre:/oauth/hardcover',
    code_verifier: verifier,
    client_id: clientId,
  })
})

test('Hardcover OAuth rejects invalid callback state, issuer, path and authority without using up the attempt', async t => {
  const { oauth, signIn, opened } = startOAuth(t)
  const auth = await opened
  const valid = callback(auth)
  await assert.rejects(oauth.signIn(true), /already in progress/)
  for (const url of [
    callback(auth, { state: 'incorrect' }),
    callback(auth, { iss: 'https://hardcover.app' }),
    valid.replace(/&iss=[^&]+/, ''),
    valid.replace('/oauth/hardcover', '/oauth/../oauth/hardcover'),
    valid.replace(':/oauth', ':///oauth'),
    valid.replace(':/oauth', '://untrusted/oauth'),
    valid.replace('/hardcover?', '/hardcover/?'),
    valid + '&code=duplicate',
    valid + '&state=duplicate',
    valid + '&iss=duplicate',
    valid + '#fragment',
  ]) assert.equal(oauth.acceptDeepLink(url), false, url)
  assert.equal(oauth.acceptDeepLink(valid), true)
  await signIn
})

test('Hardcover OAuth binds an ephemeral IPv4 loopback port and uses the exact redirect URI for exchange', async t => {
  const sent = []
  const { oauth, signIn, opened } = startOAuth(t, {
    useCustomCallback: false,
    fetcher: async (_url, init) => {
      sent.push(new URLSearchParams(init.body))
      return makeTokens()
    },
  })
  const auth = await opened
  const redirect = new URL(auth.searchParams.get('redirect_uri'))
  assert.match(redirect.href, /^http:\/\/127\.0\.0\.1:\d+\/oauth\/hardcover$/)
  const valid = callback(auth)
  assert.equal(oauth.acceptDeepLink(valid), false)
  assert.equal((await fetch(valid.replace('/hardcover?', '/unrelated?'))).status, 400)
  const forgedHostStatus = await new Promise((resolve, reject) => {
    request(valid, { headers: { host: 'untrusted.example' } }, response => {
      response.resume()
      resolve(response.statusCode)
    }).on('error', reject).end()
  })
  assert.equal(forgedHostStatus, 400)
  const page = await fetch(valid)
  assert.equal(page.status, 200)
  assert.equal(page.headers.get('cache-control'), 'no-store')
  assert.equal(page.headers.get('referrer-policy'), 'no-referrer')
  assert.match(await page.text(), /Return to Passalibre/)
  const getAccessToken = await signIn
  assert.equal(await getAccessToken(), 'access-token')
  assert.equal(sent[0].get('redirect_uri'), redirect.href)
  await assert.rejects(fetch(valid), /fetch failed/)
})

test('Hardcover OAuth cancels both a pending browser callback and an in-flight token exchange', async t => {
  const waiting = startOAuth(t)
  const first = await waiting.opened
  waiting.oauth.cancel()
  await assert.rejects(waiting.signIn, /cancelled/)
  assert.equal(waiting.oauth.acceptDeepLink(callback(first)), false)

  const requested = Promise.withResolvers()
  const tokenResponse = Promise.withResolvers()
  const exchanging = startOAuth(t, {
    fetcher: async (_url, init) => {
      requested.resolve(init.signal)
      return tokenResponse.promise
    },
  })
  assert.equal(exchanging.oauth.acceptDeepLink(callback(await exchanging.opened)), true)
  const signal = await requested.promise
  exchanging.oauth.cancel()
  assert.equal(signal.aborted, true)
  await assert.rejects(exchanging.signIn, /cancelled/)
  tokenResponse.resolve(makeTokens())
})

test('Hardcover OAuth shares an in-flight refresh and uses only rotated refresh tokens', async t => {
  const sent = []
  const clock = t.mock.method(Date, 'now', () => 100_000)
  const { oauth, signIn, opened } = startOAuth(t, {
    fetcher: async (_url, init) => {
      sent.push(Object.fromEntries(new URLSearchParams(init.body)))
      const version = sent.length
      return makeTokens({ access_token: `access-${version}`, refresh_token: `refresh-${version}`, expires_in: 10 })
    },
  })
  oauth.acceptDeepLink(callback(await opened))
  const getAccessToken = await signIn
  assert.equal(await getAccessToken(), 'access-1')
  clock.mock.mockImplementation(() => 109_500)
  assert.deepEqual(await Promise.all([getAccessToken(), getAccessToken()]), ['access-2', 'access-2'])
  clock.mock.mockImplementation(() => 119_000)
  assert.equal(await getAccessToken(), 'access-3')
  assert.deepEqual(sent.slice(1), [
    { grant_type: 'refresh_token', refresh_token: 'refresh-1', client_id: clientId },
    { grant_type: 'refresh_token', refresh_token: 'refresh-2', client_id: clientId },
  ])
})

test('Hardcover OAuth never retries a spent refresh token when a response is lost', async t => {
  let requests = 0
  const clock = t.mock.method(Date, 'now', () => 100_000)
  const { oauth, signIn, opened } = startOAuth(t, {
    fetcher: async () => {
      if (++requests === 1) return makeTokens({ refresh_token: 'refresh-1', expires_in: 10 })
      throw new Error('network error with sensitive refresh-1')
    },
  })
  oauth.acceptDeepLink(callback(await opened))
  const getAccessToken = await signIn
  clock.mock.mockImplementation(() => 109_500)
  assert.equal(await getAccessToken(), 'access-token')
  assert.equal(await getAccessToken(), 'access-token')
  clock.mock.mockImplementation(() => 110_000)
  await assert.rejects(getAccessToken(), /session expired/)
  assert.equal(requests, 2)
})

test('Hardcover OAuth surfaces safe errors and rejects oversized token bodies', async t => {
  for (const [fetcher, expected] of [
    [async () => Response.json({ error: 'invalid_grant', error_description: 'private' }, { status: 400 }), /HTTP 400.*authorization code/],
    [async () => Response.json({ error: 'invalid_client' }, { status: 401 }), /HTTP 401.*registration/],
    [async () => new Response('private', { status: 429 }), /HTTP 429.*Too many/],
    [async () => new Response('private', { status: 503 }), /HTTP 503.*unavailable/],
    [async () => new Response('private'), /unreadable token/],
    [async () => new Response('x'.repeat(65_537)), /oversized/],
    [async () => makeTokens({ access_token: 'private\r\nvalue' }), /Bearer/],
    [async () => { throw new Error('private') }, /Could not reach/],
  ]) {
    const { oauth, signIn, opened } = startOAuth(t, { fetcher })
    oauth.acceptDeepLink(callback(await opened))
    await assert.rejects(signIn, error => {
      assert.match(error.message, expected)
      assert.doesNotMatch(error.message, /private|auth-code|access-token/)
      return true
    })
  }
})

test('Hardcover OAuth cancels loopback setup immediately and can start another attempt', async t => {
  const opened = Promise.withResolvers()
  const oauth = createHardcoverOAuth({
    clientId,
    fetcher: async () => makeTokens(),
    openExternal: async url => opened.resolve(new URL(url)),
  })
  t.after(() => oauth.cancel())
  const loopback = oauth.signIn(false)
  oauth.cancel()
  await assert.rejects(loopback, /cancelled/)

  const custom = oauth.signIn(true)
  void custom.catch(() => {})
  const auth = await opened.promise
  assert.equal(auth.searchParams.get('redirect_uri'), 'dev.booklane.passalibre:/oauth/hardcover')
  const denial = new URL(callback(auth, { error: 'access_denied', error_description: 'sensitive detail' }))
  denial.searchParams.delete('code')
  assert.equal(oauth.acceptDeepLink(denial.href), true)
  await assert.rejects(custom, { message: 'Hardcover sign-in was declined or could not be authorized.' })
})

test('Hardcover OAuth checks catalog permissions when the provider reports granted scopes', async t => {
  for (const scope of ['read:catalog', 'read:catalog:search read:catalog:data', 'all']) {
    const { oauth, signIn, opened } = startOAuth(t, { fetcher: async () => makeTokens({ scope }) })
    oauth.acceptDeepLink(callback(await opened))
    assert.equal(await (await signIn)(), 'access-token')
  }
  for (const scope of ['read:catalog:data', 'read:me', '', null]) {
    const { oauth, signIn, opened } = startOAuth(t, { fetcher: async () => makeTokens({ scope }) })
    oauth.acceptDeepLink(callback(await opened))
    await assert.rejects(signIn, /did not confirm catalog access/)
  }
})

test('Hardcover refresh rotation is saved across restarts and a lost response cannot replay an old token', async t => {
  let stored
  let requests = 0
  let loseResponse = false
  const clock = t.mock.method(Date, 'now', () => 100_000)
  const browser = Promise.withResolvers()
  const create = () => createHardcoverOAuth({
    clientId,
    async openExternal(url) { browser.resolve(new URL(url)) },
    store: {
      async read() { return stored },
      async write(value) { stored = value },
      async clear() { stored = undefined },
    },
    async fetcher(_url, init) {
      const request = new URLSearchParams(init.body)
      if (request.get('grant_type') === 'refresh_token') {
        assert.equal(Object.hasOwn(JSON.parse(stored), 'refresh'), false)
        assert.equal(request.get('refresh_token'), requests === 1 ? 'first-refresh' : 'rotated-refresh')
      }
      requests++
      if (loseResponse) throw new Error('Response lost')
      return makeTokens({ access_token: 'access-' + requests, expires_in: 10,
        refresh_token: requests === 1 ? 'first-refresh' : 'rotated-refresh' })
    },
  })
  const oauth = create()
  t.after(() => oauth.cancel())
  const flow = oauth.signIn(true)
  oauth.acceptDeepLink(callback(await browser.promise))
  await flow
  clock.mock.mockImplementation(() => 110_000)
  const renewed = await create().getCredential()
  assert.equal(await renewed(), 'access-2')
  assert.equal(JSON.parse(stored).refresh, 'rotated-refresh')
  assert.equal(await (await create().getCredential())(), 'access-2')
  clock.mock.mockImplementation(() => 119_500)
  loseResponse = true
  assert.equal(await (await create().getCredential())(), 'access-2')
  assert.equal(Object.hasOwn(JSON.parse(stored), 'refresh'), false)
  clock.mock.mockImplementation(() => 120_000)
  assert.equal(await create().getCredential(), undefined)
  assert.equal(requests, 3)
})

const syncScope = 'read:catalog read:me:content read:library write:library'

test('Hardcover OAuth requires explicit consent and confirmed scopes for reading status sync', async t => {
  const normal = startOAuth(t, { fetcher: async () => makeTokens({ scope: syncScope }) })
  const normalAuth = await normal.opened
  assert.equal(normalAuth.searchParams.get('scope'), 'read:catalog')
  normal.oauth.acceptDeepLink(callback(normalAuth))
  await normal.signIn
  assert.equal(await normal.oauth.getReadingStatusCredential(), undefined)

  const granted = startOAuth(t, { readingStatusSync: true, fetcher: async () => makeTokens({ scope: syncScope }) })
  const authorization = await granted.opened
  assert.equal(authorization.searchParams.get('scope'), syncScope)
  granted.oauth.acceptDeepLink(callback(authorization))
  await granted.signIn
  assert.equal(await (await granted.oauth.getReadingStatusCredential())(), 'access-token')

  for (const scope of ['read:catalog read:me:content read:library', undefined]) {
    const clamped = startOAuth(t, { readingStatusSync: true, fetcher: async () => makeTokens({ scope }) })
    clamped.oauth.acceptDeepLink(callback(await clamped.opened))
    await assert.rejects(clamped.signIn, /did not grant reading status access/)
    assert.equal(await clamped.oauth.getReadingStatusCredential(), undefined)
  }
})

test('Hardcover resumes explicitly granted reading scopes across restarts and honors narrowed refresh scopes', async t => {
  let stored
  let requests = 0
  const clock = t.mock.method(Date, 'now', () => 100_000)
  const browser = Promise.withResolvers()
  const create = () => createHardcoverOAuth({
    clientId,
    async openExternal(url) { browser.resolve(new URL(url)) },
    store: {
      async read() { return stored },
      async write(value) { stored = value },
      async clear() { stored = undefined },
    },
    async fetcher() {
      requests++
      return makeTokens({ access_token: 'access-' + requests, refresh_token: 'refresh-' + requests,
        expires_in: 10, scope: requests === 1 ? syncScope : requests === 2 ? undefined : 'read:catalog' })
    },
  })
  const original = create()
  t.after(() => original.cancel())
  const flow = original.signIn(true, true)
  original.acceptDeepLink(callback(await browser.promise))
  await flow
  assert.equal(await (await create().getReadingStatusCredential())(), 'access-1')
  clock.mock.mockImplementation(() => 109_500)
  assert.equal(await (await create().getReadingStatusCredential())(), 'access-2')
  const restored = create()
  const syncCredential = await restored.getReadingStatusCredential()
  clock.mock.mockImplementation(() => 119_000)
  await assert.rejects(syncCredential(), /authorize reading status sync/i)
  assert.equal(await restored.getReadingStatusCredential(), undefined)
  assert.equal(await (await restored.getCredential())(), 'access-3')
  assert.equal(requests, 3)
})

test('Hardcover accepts equivalent grants only with explicit reading consent and complete library access', async t => {
  const expanded = 'read:catalog read:me read:library:following read:library:public read:library:private write:library'
  for (const scope of ['all', expanded]) {
    for (const readingStatusSync of [false, true]) {
      const { oauth, signIn, opened } = startOAuth(t, { readingStatusSync, fetcher: async () => makeTokens({ scope }) })
      oauth.acceptDeepLink(callback(await opened))
      assert.equal((await signIn).supportsReadingStatus(), readingStatusSync)
    }
  }
  const { oauth, signIn, opened } = startOAuth(t, {
    readingStatusSync: true, fetcher: async () => makeTokens({ scope: expanded.replace('read:library:private ', '') }),
  })
  oauth.acceptDeepLink(callback(await opened))
  await assert.rejects(signIn, /did not grant reading status/)
})
