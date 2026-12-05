const assert = require('node:assert/strict')
const { mkdtemp, readFile, rm, writeFile } = require('node:fs/promises')
const { tmpdir } = require('node:os')
const { join } = require('node:path')
const { test } = require('node:test')
const { createOfficialPluginStore } = require('../dist/desktop/desktop/official-plugin-store.js')
const { officialPluginRelease, officialPluginModules } = require('../dist/desktop/desktop/official-plugin-catalog.js')
const { officialPlugins, officialThemeManifests } = require('../dist/desktop/shared/official-plugins.js')

const packageFile = id => join(__dirname, '..', 'release', 'plugins', `${id}.passalibre-plugin.json`)

async function profileFor(t) {
  const profile = await mkdtemp(join(tmpdir(), 'passalibre-official-plugins-'))
  t.after(() => rm(profile, { force: true, recursive: true }))
  return profile
}

test('official packages install on demand, verify before loading and persist explicit state', async t => {
  const profile = await profileFor(t)
  const payload = await readFile(packageFile('hardcover'))
  const downloads = []
  const store = createOfficialPluginStore(profile, async url => {
    downloads.push(url)
    return new Response(payload)
  })

  assert.deepEqual(await store.list(), officialPlugins.map(({ id }) => ({ id, installed: false, enabled: false })))
  await assert.rejects(store.load('hardcover', 'hardcover.js'))
  assert.deepEqual(downloads, [])

  assert.deepEqual(await store.install('hardcover'), {
    id: 'hardcover', installed: true, enabled: true, version: officialPluginRelease('hardcover'),
  })
  assert.deepEqual(downloads, [
    `https://github.com/erezak/passalibre/releases/download/${officialPluginRelease('hardcover')}/hardcover.passalibre-plugin.json`,
  ])
  assert.equal(typeof (await store.load('hardcover', 'hardcover.js')).createHardcoverPlugin, 'function')
  await assert.rejects(store.load('hardcover', '../main.js'), /Unknown official plugin module/)

  await store.setEnabled('hardcover', false)
  const reopened = createOfficialPluginStore(profile)
  await assert.rejects(reopened.load('hardcover', 'hardcover.js'), /Enable/)
  assert.equal((await reopened.list())[0].enabled, false)
  assert.equal((await reopened.installFile(packageFile('hardcover'))).enabled, false)
  await reopened.setEnabled('hardcover', true)

  const installation = join(profile, 'official-plugins', 'hardcover.plugin')
  const installedBytes = await readFile(installation)
  installedBytes[installedBytes.length - 1] ^= 1
  await writeFile(installation, installedBytes)
  assert.equal((await reopened.list())[0].installed, false)
  await assert.rejects(reopened.load('hardcover', 'hardcover.js'), /does not match/)

  await reopened.remove('hardcover')
  assert.deepEqual((await reopened.list())[0], { id: 'hardcover', installed: false, enabled: false })
})

test('official package imports reject unknown bytes and load every approved module', async t => {
  const profile = await profileFor(t)
  const store = createOfficialPluginStore(profile)
  const bad = join(profile, 'bad.passalibre-plugin.json')
  await writeFile(bad, '{"id":"hardcover"}')
  await assert.rejects(store.installFile(bad), /does not match/)

  for (const [id, files] of Object.entries(officialPluginModules)) {
    assert.equal((await store.installFile(packageFile(id))).id, id)
    for (const file of files) assert.ok(Object.keys(await store.load(id, file)).length > 0, file)
  }
})

test('official plugin downloads reject altered and oversized payloads before replacing an installation', async t => {
  const profile = await profileFor(t)
  const original = await readFile(packageFile('hardcover'))
  const altered = Buffer.from(original)
  altered[altered.length - 1] ^= 1
  let download = altered
  const store = createOfficialPluginStore(profile, async () => new Response(download))

  await store.installFile(packageFile('hardcover'))
  await store.setEnabled('hardcover', false)
  await assert.rejects(store.install('hardcover'), /does not match/)
  download = Buffer.concat([original, Buffer.from('x')])
  await assert.rejects(store.install('hardcover'), /exceeded its expected size/)
  assert.deepEqual((await store.list())[0], {
    id: 'hardcover', installed: true, enabled: false, version: officialPluginRelease('hardcover'),
  })
})

test('official theme downloads install declarative files and respect lifecycle state', async t => {
  const profile = await profileFor(t)
  for (const [id, manifestId] of Object.entries(officialThemeManifests)) {
    const bytes = await readFile(packageFile(id))
    const store = createOfficialPluginStore(profile, async url => {
      assert.ok(url.endsWith(`/${officialPluginRelease(id)}/${id}.passalibre-plugin.json`))
      return new Response(bytes)
    })
    await store.install(id)
    const reopened = createOfficialPluginStore(profile)
    const theme = await reopened.loadTheme(id)
    assert.equal(theme.manifestId, manifestId)
    assert.equal(JSON.parse(theme.files['manifest.json']).id, manifestId)
    await assert.rejects(reopened.load(id, 'manifest.json'), /do not contain executable modules/)
    await reopened.setEnabled(id, false)
    await assert.rejects(reopened.loadTheme(id), /Enable/)
    await reopened.setEnabled(id, true)
    assert.deepEqual(await reopened.loadTheme(id), theme)
    await reopened.remove(id)
    await assert.rejects(reopened.loadTheme(id), { code: 'ENOENT' })
  }
})
