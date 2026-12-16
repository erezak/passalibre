const assert = require('node:assert/strict')
const { createHash } = require('node:crypto')
const { get } = require('node:http')
const { test } = require('node:test')
const { createOneDriveOAuth } = require('../dist/desktop/desktop/onedrive-oauth.js')

const clientId = '01234567-89ab-4def-8123-456789abcdef'
const scope = 'Files.Read'

function sendCallback(url, params) {
  const redirect = new URL(url.searchParams.get('redirect_uri'))
  redirect.search = new URLSearchParams(params).toString()
  return new Promise((resolve, reject) => {
    get({
      hostname: '127.0.0.1', port: redirect.port, path: redirect.pathname + redirect.search,
      headers: { Host: redirect.host },
    }, response => {
      response.resume()
      response.once('end', () => resolve(response.statusCode))
    }).once('error', reject)
  })
}

test('OneDrive rejects a mismatched state and exchanges the code with PKCE', async () => {
  let authorize
  const oauth = createOneDriveOAuth({
    clientId,
    async openExternal(url) {
      authorize = new URL(url)
      assert.equal(await sendCallback(authorize, { state: 'bad', code: 'ignored' }), 400)
      assert.equal(await sendCallback(authorize, { state: authorize.searchParams.get('state'), code: 'one' }), 200)
    },
    async fetcher(url, options) {
      assert.equal(url, 'https://login.microsoftonline.com/consumers/oauth2/v2.0/token')
      assert.equal(options.body.get('code'), 'one')
      assert.equal(options.body.get('client_secret'), null)
      assert.equal(createHash('sha256').update(options.body.get('code_verifier')).digest('base64url'),
        authorize.searchParams.get('code_challenge'))
      return Response.json({ token_type: 'Bearer', scope, expires_in: 3600, access_token: 'fixture-token' })
    },
  })
  await oauth.connect()
  assert.equal(await oauth.token(), 'fixture-token')
  await oauth.disconnect()
  await assert.rejects(oauth.token(), /Sign in/)
})

test('OneDrive serializes expired-token refreshes and retains the rotated token', async t => {
  const now = t.mock.method(Date, 'now', () => 100_000)
  const refreshes = []
  const oauth = createOneDriveOAuth({
    clientId,
    async openExternal(url) {
      const authorize = new URL(url)
      assert.match(authorize.searchParams.get('scope'), /offline_access/)
      await sendCallback(authorize, { state: authorize.searchParams.get('state'), code: 'one' })
    },
    async fetcher(_url, options) {
      if (options.body.get('grant_type') === 'authorization_code') return Response.json({
        token_type: 'Bearer', scope, expires_in: 60, access_token: 'initial', refresh_token: 'first',
      })
      refreshes.push(options.body.get('refresh_token'))
      return Response.json({ token_type: 'Bearer', expires_in: 60, access_token: 'next', refresh_token: 'rotated' })
    },
  })
  await oauth.connect()
  now.mock.mockImplementation(() => 131_000)
  assert.deepEqual(await Promise.all([oauth.token(), oauth.token()]), ['next', 'next'])
  assert.deepEqual(refreshes, ['first'])
  now.mock.mockImplementation(() => 162_000)
  assert.equal(await oauth.token(), 'next')
  assert.deepEqual(refreshes, ['first', 'rotated'])
})

test('OneDrive restores the saved grant and asks separately for backup consent', async () => {
  let saved
  let grant = scope
  const store = {
    async read() { return saved },
    async write(value) { saved = value },
    async clear() { saved = undefined },
  }
  const requests = []
  const create = () => createOneDriveOAuth({
    clientId, store,
    async openExternal(url) {
      const authorize = new URL(url)
      requests.push(authorize.searchParams.get('scope'))
      await sendCallback(authorize, { state: authorize.searchParams.get('state'), code: 'one' })
    },
    async fetcher(_url, options) {
      return Response.json({
        token_type: 'Bearer', scope: grant, expires_in: 3600, access_token: 'transient-access',
        refresh_token: options.body.get('grant_type') === 'authorization_code' ? 'saved-refresh' : 'rotated-refresh',
      })
    },
  })
  const first = create()
  await first.connect()
  assert.doesNotMatch(requests[0], /Files.ReadWrite/)
  assert.doesNotMatch(saved, /transient-access/)
  const second = create()
  assert.equal(await second.isConnected(), true)
  assert.equal(await second.isConnected('backup'), false)
  assert.equal(await second.token(), 'transient-access')
  assert.match(saved, /rotated-refresh/)
  await assert.rejects(second.token('backup'), /Connect OneDrive backup/)

  await assert.rejects(second.connect('backup'), /required OneDrive permissions/)
  grant = 'Files.Read Files.ReadWrite.AppFolder'
  const previous = saved
  await assert.rejects(second.connect('backup', async () => {
    throw new Error('Different OneDrive account')
  }), /Different OneDrive account/)
  assert.equal(saved, previous)
  assert.equal(await second.isConnected('backup'), false)
  await second.connect('backup')
  assert.match(requests.at(-1), /Files.ReadWrite.AppFolder/)
  assert.equal(await create().isConnected('backup'), true)
  await second.disconnect()
  assert.equal(await create().isConnected(), false)
})
