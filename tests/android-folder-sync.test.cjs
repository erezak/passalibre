const { deepEqual, equal, rejects } = require('node:assert/strict')
const { mkdir, mkdtemp, readFile, rm, symlink, writeFile } = require('node:fs/promises')
const { tmpdir } = require('node:os')
const { dirname, join } = require('node:path')
const { test } = require('node:test')
const { isPortablePath, planFolderSync } = require('../dist/desktop/desktop/plugins/folder-sync.js')
const { createAndroidFolderSync } = require('../dist/desktop/desktop/plugins/android-folder-sync.js')

test('folder sync plans both directions and preserves differing or ambiguous copies', () => {
  const book = (path, digest) => ({ path, digest })
  const desktop = [
    book('Fiction/Desk.epub', 'left'), book('Same.pdf', 'same'), book('Changed.epub', 'left'),
    book('Case.epub', 'case'), book('case.epub', 'case'),
  ]
  const android = [book('Pocket.epub', 'right'), book('same.PDF', 'same'), book('Changed.epub', 'right')]
  deepEqual(planFolderSync(desktop, android).preview, {
    toAndroid: ['Fiction/Desk.epub'], toDesktop: ['Pocket.epub'],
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
  const desktop = pathFor('desktop')
  const device = pathFor('android')
  const remote = pathFor('android', "Books/Reader's shelf")
  const executable = pathFor('adb')
  async function put(path, text) {
    await mkdir(dirname(path), { recursive: true })
    await writeFile(path, text)
  }
  await mkdir(profile)
  await put(join(desktop, "Non-fiction/Reader's book.epub"), 'desktop ebook')
  await put(join(remote, 'Folder/Pocket.PDF'), 'android pdf')
  await put(join(desktop, 'Conflict.epub'), 'desktop version')
  await put(join(remote, 'Conflict.epub'), 'android version')
  await symlink(profile, join(desktop, 'link'))
  await put(join(profile, 'Private.epub'), 'private')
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
  const sync = createAndroidFolderSync([profile])
  await sync.selectTool(executable)
  await rejects(sync.selectFolder(folder), /outside the Passalibre library/)
  await rejects(sync.selectFolder(join(desktop, 'link')), /outside the Passalibre library/)
  await sync.selectFolder(desktop)
  deepEqual(await sync.devices(), [{ serial: 'USB1', label: 'Test Phone' }])
  await rejects(sync.preview('USB1', '../DCIM'), /shared storage/)
  await rejects(sync.preview('USB1', 'Android/data'), /shared storage/)
  await rejects(sync.preview('OTHER', 'Books'), /selected USB device/)
  const makePreview = () => sync.preview('USB1', "Books/Reader's shelf")
  const first = await makePreview()
  deepEqual(first.toAndroid, ["Non-fiction/Reader's book.epub"])
  deepEqual(first.toDesktop, ['Folder/Pocket.PDF'])
  deepEqual(first.conflicts, ['Conflict.epub'])
  deepEqual(await sync.apply(first.token), { copied: 2, failures: [] })
  await rejects(sync.apply(first.token), /new sync preview/)
  equal(await readFile(join(remote, "Non-fiction/Reader's book.epub"), 'utf8'), 'desktop ebook')
  equal(await readFile(join(desktop, 'Folder/Pocket.PDF'), 'utf8'), 'android pdf')
  equal(await readFile(join(remote, 'Conflict.epub'), 'utf8'), 'android version')
  equal((await makePreview()).unchanged, 2)

  await put(join(desktop, 'Edited.epub'), 'first')
  await put(join(remote, 'Arrived.epub'), 'android')
  const stale = await makePreview()
  await put(join(desktop, 'Edited.epub'), 'later')
  await put(join(desktop, 'Arrived.epub'), 'desktop')
  const result = await sync.apply(stale.token)
  equal(result.copied, 0)
  deepEqual(result.failures.map(failure => failure.path), ['Arrived.epub', 'Edited.epub'])
  equal(await readFile(join(desktop, 'Arrived.epub'), 'utf8'), 'desktop')
  const disconnected = await makePreview()
  await put(join(device, 'reconnected'), '')
  await rejects(sync.apply(disconnected.token), /USB connection changed/)

  const managedEpub = join(profile, 'Managed.epub')
  const managedPdf = join(profile, 'Managed.pdf')
  await put(managedEpub, 'catalog ebook')
  await put(managedPdf, 'catalog pdf')
  const formats = ['epub', 'pdf']
  const catalog = { async call(method, id, format) {
    if (method === 'bookDetails') return id === 'one'
      ? { recordId: 1, title: 'Managed', formats }
      : { recordId: 2, title: 'Record only', formats: [] }
    if (method === 'original') return format === 'epub' ? managedEpub : managedPdf
    throw new Error('Unexpected library method: ' + method)
  } }
  const send = createAndroidFolderSync([profile], catalog)
  await send.selectTool(executable)
  const targetPdf = join(remote, 'Managed [1].pdf')
  await put(targetPdf, 'different PDF')
  const firstSend = await send.preview('USB1', "Books/Reader's shelf", ['one', 'two'])
  deepEqual(firstSend.toAndroid, ['Managed [1].epub'])
  deepEqual(firstSend.toDesktop, [])
  deepEqual(firstSend.conflicts, ['Managed [1].pdf'])
  deepEqual(firstSend.unavailable, ['Record only'])
  formats.splice(0, 1)
  equal((await send.apply(firstSend.token)).failures[0].path, 'Managed [1].epub')
  formats.unshift('epub')
  const revised = await send.preview('USB1', "Books/Reader's shelf", ['one'])
  deepEqual(await send.apply(revised.token), { copied: 1, failures: [] })
  equal(await readFile(join(remote, 'Managed [1].epub'), 'utf8'), 'catalog ebook')
  equal(await readFile(targetPdf, 'utf8'), 'different PDF')
  equal((await send.preview('USB1', "Books/Reader's shelf", ['one'])).unchanged, 1)

})
