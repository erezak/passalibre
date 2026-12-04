const { deepEqual, equal, ok, rejects } = require('node:assert/strict')
const { copyFile, mkdir, mkdtemp, readFile, rm, symlink, writeFile } = require('node:fs/promises')
const { tmpdir } = require('node:os')
const { dirname, join } = require('node:path')
const { test } = require('node:test')
const { isPortablePath, planFolderSync } = require('../dist/desktop/desktop/plugins/folder-sync.js')
const { makeEpub } = require('./fixtures.cjs')
const { Catalog } = require('../dist/desktop/library/catalog.js')
const { createAndroidFolderSync } = require('../dist/desktop/desktop/plugins/android-folder-sync.js')

test('folder sync plans both directions and preserves differing or ambiguous copies', () => {
  const book = (path, digest) => ({ path, digest })
  const library = [
    book('Fiction/Desk.epub', 'left'), book('Same.pdf', 'same'), book('Changed.epub', 'left'),
    book('Case.epub', 'case'), book('case.epub', 'case'),
  ]
  const android = [book('Pocket.epub', 'right'), book('Nested/same.PDF', 'same'), book('Changed.epub', 'right')]
  deepEqual(planFolderSync(library, android, true).preview, {
    toAndroid: ['Fiction/Desk.epub'], toLibrary: ['Pocket.epub'],
    conflicts: ['Case.epub / case.epub', 'Changed.epub'], unchanged: 1,
  })
  for (const path of ['../book.epub', '/book.epub', 'Folder/NUL.epub', 'Folder./good.pdf', 'a\\b.epub', 'Book.pdf:other']) {
    equal(isPortablePath(path), false, path)
  }
  equal(isPortablePath("Non-fiction/Reader's notes 📚.epub"), true)
})

test('USB folder sync stages real files and binds changes to the preview', { skip: process.platform !== 'linux' }, async t => {
  const folder = await mkdtemp(join(tmpdir(), 'passalibre-fake-usb-'))
  t.after(() => rm(folder, { recursive: true, force: true }))
  const pathFor = (...parts) => join(folder, ...parts)
  const profile = pathFor('profile')
  const device = pathFor('android')
  const remote = pathFor('android', "Books/Reader's shelf")
  const executable = pathFor('adb')
  async function put(path, text) {
    await mkdir(dirname(path), { recursive: true })
    await writeFile(path, text)
  }
  const store = await Catalog.open(profile)
  t.after(() => store.close())
  const catalog = { call(method, ...args) { return store[method](...args) } }
  const managedEpub = pathFor('Managed.epub')
  const managedPdf = pathFor('Managed.pdf')
  await makeEpub(managedEpub, { title: "Reader's book" })
  await put(managedPdf, '%PDF-1.4\nDesktop version')
  const [book] = (await store.importBooks([managedEpub])).imported
  await store.attachBookFile(book.id, managedPdf)
  const empty = store.createBook({ title: 'Record only', authors: [] })
  const targetEpub = join(remote, "Reader's book [1].epub")
  const targetPdf = join(remote, "Reader's book [1].pdf")
  const androidEpub = join(remote, 'Folder/Pocket.epub')
  await put(targetPdf, '%PDF-1.4\nDifferent device version')
  await put(join(remote, "Folder/Reader's notes.PDF"), '%PDF-1.4\nAndroid notes')
  await makeEpub(androidEpub, { title: 'Pocket metadata' })
  await copyFile(androidEpub, join(remote, 'Folder/Second copy.epub'))
  await symlink(managedEpub, join(remote, 'Link.epub'))
  await writeFile(executable, `#!/usr/bin/env node
const { copyFileSync, existsSync } = require('node:fs')
const { spawnSync } = require('node:child_process')
const args = process.argv.slice(2)
const root = ${JSON.stringify(device)}
const path = text => text.replaceAll('/storage/emulated/0', root).replaceAll('/system/bin/sh', '/bin/sh')
if (args[0] === 'devices') {
  const id = existsSync(root + '/reconnected') ? 8 : 7
  console.log('List of devices attached\\nUSB1 device model:Test_Phone transport_id:' + id)
} else if (args[0] === '-d') {
  console.log('USB1')
} else if (args[2] === 'shell') {
  const result = spawnSync('/bin/sh', ['-c', path(args[4])])
  process.stdout.write(result.stdout.toString().replaceAll(root, '/storage/emulated/0'))
  process.stderr.write(result.stderr)
  process.exit(result.status ?? 1)
} else if (args[2] === 'push' || args[2] === 'pull') {
  copyFileSync(path(args[3]), path(args[4]))
} else {
  process.exit(1)
}
`, { mode: 0o755 })
  const sync = createAndroidFolderSync(catalog)
  await sync.selectTool(executable)
  deepEqual(await sync.devices(), [{ serial: 'USB1', label: 'Test Phone' }])
  await rejects(sync.preview('USB1', '../DCIM'), /shared storage/)
  await rejects(sync.preview('USB1', 'Android/data'), /shared storage/)
  await rejects(sync.preview('OTHER', 'Books'), /selected USB device/)
  const makePreview = () => sync.preview('USB1', "Books/Reader's shelf")
  const first = await makePreview()
  deepEqual(first.toAndroid, ["Reader's book [1].epub"])
  deepEqual(first.toLibrary, ['Folder/Pocket.epub', "Folder/Reader's notes.PDF"])
  deepEqual(first.conflicts, ["Reader's book [1].pdf"])
  deepEqual(await sync.apply(first.token), { sent: 1, imported: 2, existing: 0, failures: [] })
  await rejects(sync.apply(first.token), /new sync preview/)
  deepEqual(await readFile(targetEpub), await readFile(managedEpub))
  equal(await readFile(targetPdf, 'utf8'), '%PDF-1.4\nDifferent device version')
  const imported = store.bookPage('', 0).books
  deepEqual(imported.find(record => record.title === "Reader's notes")?.formats, ['pdf'])
  ok(imported.some(record => record.title === 'Pocket metadata'))
  const second = await makePreview()
  deepEqual(second.toAndroid, [])
  deepEqual(second.toLibrary, [])
  equal(second.unchanged, 3)
  store.moveBooksToTrash([imported.find(record => record.title === 'Pocket metadata').id])
  deepEqual((await makePreview()).toLibrary, [])

  const changed = join(remote, 'Folder/Changed.PDF')
  await put(changed, '%PDF-1.4\nfirst')
  const stale = await makePreview()
  await put(changed, '%PDF-1.4\nlater')
  const rejected = await sync.apply(stale.token)
  equal(rejected.imported, 0)
  deepEqual(rejected.failures.map(failure => failure.path), ['Folder/Changed.PDF'])
  const disconnected = await makePreview()
  await put(join(device, 'reconnected'), '')
  await rejects(sync.apply(disconnected.token), /USB connection changed/)

  const send = () => sync.preview('USB1', "Books/Reader's shelf", [book.id, empty.id])
  await rm(targetEpub)
  const firstSend = await send()
  deepEqual(firstSend.toAndroid, ["Reader's book [1].epub"])
  deepEqual(firstSend.toLibrary, [])
  deepEqual(firstSend.unavailable, ['Record only'])
  store.moveBookFormatsToTrash(book.id, ['epub'])
  equal((await sync.apply(firstSend.token)).failures[0].path, "Reader's book [1].epub")
  store.restoreBookFormats(book.id, ['epub'])
  deepEqual(await sync.apply((await send()).token), { sent: 1, imported: 0, existing: 0, failures: [] })
})
