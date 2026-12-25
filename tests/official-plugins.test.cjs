const assert = require('node:assert/strict')
const { mkdir, mkdtemp, readFile, rm, writeFile } = require('node:fs/promises')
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
    groupBy: { label: 'Hardcover match', field: 'match-status' },
    view: { actionLabel: 'Hardcover sync…', description: 'Review background reading sync and choose between matching books.' },
  })
  assert.deepEqual(downloads, [
    `https://github.com/erezak/passalibre/releases/download/${officialPluginRelease('hardcover')}/hardcover.passalibre-plugin.json`,
  ])
  assert.equal(typeof (await store.load('hardcover', 'hardcover.js')).createHardcoverPlugin, 'function')
  await assert.rejects(store.load('hardcover', '../main.js'), /Unknown official plugin module/)

  assert.equal((await store.setEnabled('hardcover', false)).groupBy, undefined)
  const reopened = createOfficialPluginStore(profile)
  await assert.rejects(reopened.load('hardcover', 'hardcover.js'), /Enable/)
  assert.equal((await reopened.list())[0].enabled, false)
  assert.equal((await reopened.installFile(packageFile('hardcover'))).enabled, false)
  const grouping = { label: 'Hardcover match', field: 'match-status' }
  assert.equal((await reopened.status('hardcover')).groupBy, undefined)
  assert.deepEqual((await reopened.setEnabled('hardcover', true)).groupBy, grouping)
  assert.deepEqual((await reopened.status('hardcover')).groupBy, grouping)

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
    view: { actionLabel: 'Hardcover sync…', description: 'Review background reading sync and choose between matching books.' },
  })
})

test('Booklane installs the matching package from the official repository', async t => {
  const profile = await profileFor(t)
  const bytes = await readFile(packageFile('booklane'))
  let response = new Response(null, { status: 404 })
  const store = createOfficialPluginStore(profile, async (url, options) => {
    assert.equal(url, `https://github.com/erezak/passalibre/releases/download/${officialPluginRelease('booklane')}/booklane.passalibre-plugin.json`)
    assert.equal(options.cache, 'no-store')
    return response
  })

  await assert.rejects(store.install('booklane'), /official repository.*HTTP 404/)
  assert.equal((await store.status('booklane')).installed, false)
  response = new Response(bytes)
  assert.equal((await store.install('booklane')).enabled, true)
  assert.match((await store.readRenderer('booklane', officialPluginRelease('booklane'))).toString(), /createPluginView/)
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

test('the published older Lamp-lit package is updateable but never loaded or accepted for install', async t => {
  const profile = await profileFor(t)
  const id = 'lamp-lit-library'
  const oldFile = join(__dirname, 'fixtures', 'lamp-lit-library-preview-5.passalibre-plugin.json')
  const oldPackage = await readFile(oldFile)
  const newPackage = await readFile(packageFile(id))
  const root = join(profile, 'official-plugins')
  const file = join(root, id + '.plugin')
  const legacyFolder = join(profile, 'library', 'extensions')
  const manualFile = join(legacyFolder, 'lamp-lit-library.json')
  await mkdir(root)
  await mkdir(legacyFolder, { recursive: true })
  await writeFile(manualFile, 'manual copy')
  let response = oldPackage
  let downloads = 0
  const store = createOfficialPluginStore(profile, async () => {
    downloads++
    return new Response(response)
  })
  const status = async () => (await store.list()).find(plugin => plugin.id === id)

  for (const flag of [0, 1]) {
    const installed = Buffer.concat([Buffer.from([flag]), oldPackage])
    await writeFile(file, installed)
    assert.deepEqual(await status(), {
      id, installed: true, enabled: flag === 1, version: 'v0.1.0-preview.5', updateAvailable: true,
    })
    await assert.rejects(store.loadTheme(id), /does not match/)
    await assert.rejects(store.installFile(oldFile), /does not match/)
    response = oldPackage
    await assert.rejects(store.install(id), /does not match/)
    assert.deepEqual(await readFile(file), installed)

    response = newPackage
    assert.deepEqual(await store.install(id), {
      id, installed: true, enabled: flag === 1, version: officialPluginRelease(id),
    })
    assert.deepEqual(await readFile(file), Buffer.concat([Buffer.from([flag]), newPackage]))
    if (flag) assert.equal((await store.loadTheme(id)).manifestId, officialThemeManifests[id])
    else await assert.rejects(store.loadTheme(id), /Enable/)
    assert.equal(await readFile(manualFile, 'utf8'), 'manual copy')
  }
  assert.equal(downloads, 4)
  const altered = Buffer.concat([Buffer.from([0]), oldPackage])
  altered[altered.length - 1] ^= 1
  await writeFile(file, altered)
  assert.deepEqual(await status(), { id, installed: false, enabled: false })
})

test('OneDrive loads only from its installed and verified official package', async t => {
  const profile = await profileFor(t)
  const store = createOfficialPluginStore(profile)
  await assert.rejects(store.load('onedrive', 'onedrive-plugin.js'))
  await store.installFile(packageFile('onedrive'))
  const { createOneDrivePlugin } = await store.load('onedrive', 'onedrive-plugin.js')
  const plugin = createOneDrivePlugin({
    profile, clientId: '1931b802-8635-41de-887f-cc6638229884', client: {},
    fetcher: async () => { throw new Error('Unexpected network request') },
    openExternal: async () => {}, resolveRedirect: async () => '',
    encryption: { async encrypt(text) { return Buffer.from(text) }, async decrypt(bytes) { return String(bytes) } },
  })
  assert.equal(await plugin.isConnected(), false)
  assert.deepEqual(await plugin.status(), { current: null, history: [] })
  await store.setEnabled('onedrive', false)
  await assert.rejects(store.load('onedrive', 'onedrive-plugin.js'), /Enable/)
})

test('OneDrive workspace assets are served from enabled verified packages only', async t => {
  const { serveRenderer } = require('../dist/desktop/desktop/renderer-protocol.js')
  const profile = await profileFor(t)
  const store = createOfficialPluginStore(profile)
  const serve = serveRenderer(profile, (id, version) => store.readRenderer(id, version))
  const url = 'passalibre-app://app/official-plugins/onedrive/onedrive-v5/ui.js'
  const read = async path => serve(new Request(path))
  assert.equal((await read(url)).status, 404)
  const installed = await store.installFile(packageFile('onedrive'))
  assert.equal(installed.view.actionLabel, 'OneDrive library…')
  const response = await read(url)
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('content-type'), 'text/javascript')
  assert.match(await response.text(), /createPluginView/)
  assert.equal((await read(url.replace('v5', 'v4'))).status, 404)
  await assert.rejects(store.load('onedrive', 'ui.js'), /cannot run in the desktop process/)
  await store.setEnabled('onedrive', false)
  assert.equal((await read(url)).status, 404)
})
