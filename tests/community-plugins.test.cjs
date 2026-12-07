const assert = require('node:assert/strict')
const { generateKeyPairSync, sign } = require('node:crypto')
const { mkdtemp, rm, writeFile } = require('node:fs/promises')
const { join } = require('node:path')
const { tmpdir } = require('node:os')
const { test } = require('node:test')
const { setTimeout: sleep } = require('node:timers/promises')
const { createCommunityPlugins } = require('../dist/desktop/desktop/community-plugins.js')

const { privateKey, publicKey } = generateKeyPairSync('ed25519')
const name = text => [text.length, ...Buffer.from(text)]
const section = (type, body) => [type, body.length, ...body]
const wasmEcho = Buffer.from([
  0, 97, 115, 109, 1, 0, 0, 0,
  ...section(1, [1, 0x60, 1, 0x7f, 1, 0x7f]),
  ...section(2, [1, ...name('passalibre'), ...name('memory'), 2, 1, 2, 2]),
  ...section(3, [1, 0]),
  ...section(7, [1, ...name('reading_event'), 0, 0]),
  ...section(10, [1, 16, 0, 0x41, 0x80, 0x80, 4, 0x41, 0, 0x20, 0, 0xfc, 10, 0, 0, 0x20, 0, 0x0b]),
])
const endpoint = 'https://reading.example.com/events'
const event = {
  kind: 'status-changed', source: 'local', previousStatus: 'reading',
  book: { id: 'local-only', title: 'Synthetic Book', authors: ['Fixture Writer'], status: 'finished', identifiers: [] },
}

function packageJson(overrides = {}) {
  const payload = Buffer.from(JSON.stringify({
    version: 1, id: 'fixture', name: 'Reading Fixture', release: '1.0', endpoint,
    events: ['status-changed'], fields: ['status'], wasm: wasmEcho.toString('base64'), ...overrides,
  }))
  return {
    publicKey: publicKey.export({ type: 'spki', format: 'der' }).toString('base64'),
    payload: payload.toString('base64'),
    signature: sign(null, payload, privateKey).toString('base64'),
  }
}

async function setup(t, send) {
  const profile = await mkdtemp(join(tmpdir(), 'passalibre-community-'))
  t.after(() => rm(profile, { recursive: true, force: true }))
  const file = join(profile, 'plugin.json')
  const write = (value = packageJson()) => writeFile(file, JSON.stringify(value))
  await write()
  return { profile, file, write, store: createCommunityPlugins(profile, send) }
}

async function waitFor(predicate) {
  for (let attempt = 0; attempt < 100; attempt++) {
    if (predicate()) return
    await sleep(10)
  }
  assert.fail('Expected community plugin delivery')
}

test('community code requires both opt-ins and receives only approved fields at the approved destination', async t => {
  const deliveries = []
  const { profile, file, store } = await setup(t, async (url, body) => deliveries.push([url, JSON.parse(body)]))
  assert.deepEqual(await store.list(), { enabled: false, plugins: [] })
  await assert.rejects(store.install(file), /Turn on community plugins/)
  await store.setGlobal(true)
  await store.install(file)
  const [plugin] = (await store.list()).plugins
  assert.equal(plugin.enabled, false)
  assert.equal(store.hasSubscribers(), false)
  await store.setPlugin(plugin.id, plugin.revision, true)
  await store.emit(event)
  await waitFor(() => deliveries.length === 1)
  assert.deepEqual(deliveries, [[endpoint, {
    version: 1, kind: 'status-changed', book: { status: 'finished' }, previousStatus: 'reading',
  }]])
  await store.setGlobal(false)
  const reopened = createCommunityPlugins(profile, async () => assert.fail('Disabled plugin posted an event'))
  assert.equal((await reopened.list()).plugins[0].enabled, true)
  assert.equal(reopened.hasSubscribers(), false)
  await reopened.emit(event)
})

test('signed updates retain narrow grants and need fresh approval for expanded access', async t => {
  const { store, file, write } = await setup(t, async () => {})
  await store.setGlobal(true)
  await store.install(file)
  const [plugin] = (await store.list()).plugins
  await store.setPlugin(plugin.id, plugin.revision, true)
  await write(packageJson({ release: '1.1' }))
  await store.install(file)
  assert.equal((await store.list()).plugins[0].enabled, true)
  await write(packageJson({ release: '1.2', fields: ['status', 'title'] }))
  await store.install(file)
  assert.equal((await store.list()).plugins[0].enabled, false)
  await assert.rejects(store.setPlugin(plugin.id, plugin.revision, true), /Review the current/)
  await write({ ...packageJson(), signature: Buffer.alloc(64).toString('base64') })
  await assert.rejects(store.install(file), /signature could not be verified/)
  await write(packageJson({ endpoint: 'https://127.0.0.1/events' }))
  await assert.rejects(store.install(file), /public HTTPS endpoint/)
})

test('turning community plugins off cancels an active delivery and clears queued events', async t => {
  let signal
  let attempts = 0
  const { store, file } = await setup(t, async (_url, _body, deliverySignal) => {
    attempts++
    signal = deliverySignal
    await new Promise(resolve => signal.addEventListener('abort', resolve, { once: true }))
  })
  await store.setGlobal(true)
  await store.install(file)
  const [plugin] = (await store.list()).plugins
  await store.setPlugin(plugin.id, plugin.revision, true)
  await store.emit(event)
  await waitFor(() => Boolean(signal))
  await store.emit(event)
  const disable = store.setGlobal(false)
  assert.equal(signal.aborted, true)
  await disable
  await store.setGlobal(true)
  assert.equal(attempts, 1)
})
