const { test } = require('node:test')
const { deepEqual, equal, match, rejects, ok } = require('node:assert/strict')
const { copyFile, mkdtemp, mkdir, readdir, readFile, rename, rm, writeFile } = require('node:fs/promises')
const { join } = require('node:path')
const { tmpdir } = require('node:os')
const { Catalog } = require('../dist/desktop/library/catalog.js')
const { makeEpub, png } = require('./fixtures.cjs')

async function workspace(t) {
  const folder = await mkdtemp(join(tmpdir(), 'passalibre-test-'))
  t.after(() => rm(folder, { force: true, recursive: true }))
  return { folder, library: join(folder, 'library') }
}

test('imports EPUB 2 and 3, searches metadata and reopens byte-identical books after moving the library', async t => {
  const { folder, library } = await workspace(t)
  const firstFile = join(folder, 'first.epub')
  const secondFile = join(folder, 'second.EPUB')
  await makeEpub(firstFile, { title: 'The Evergreen Door &amp; Beyond', authors: ['Ada Grove', 'Naomi Élan'] })
  await makeEpub(secondFile, { title: 'Another Shelf', authors: [], version: 2 })
  const catalog = await Catalog.open(library)
  const result = await catalog.importBooks([firstFile, secondFile])
  equal(result.failures.length, 0)
  const [first, second] = result.imported
  equal(first.title, 'The Evergreen Door & Beyond')
  deepEqual(first.authors, ['Ada Grove', 'Naomi Élan'])
  deepEqual(catalog.books('e\u0301lan').map(book => book.id), [first.id])
  deepEqual(catalog.books('another').map(book => book.id), [second.id])
  equal(catalog.books('%').length, 0)
  deepEqual(Buffer.from(catalog.cover(first.id).bytes), png)
  equal(catalog.cover(second.id).mime, 'image/png')
  catalog.setTheme('passalibre.dark')
  catalog.close()

  const moved = join(folder, 'moved-library')
  await rename(library, moved)
  const reopened = await Catalog.open(moved)
  try {
    equal(reopened.workspace().themeId, 'passalibre.dark')
    equal(reopened.books('').length, 2)
    deepEqual(await readFile(await reopened.original(first.id)), await readFile(firstFile))
    deepEqual(await readFile(await reopened.original(second.id)), await readFile(secondFile))
    await rejects(reopened.original('../elsewhere'))
  } finally {
    reopened.close()
  }
})

test('rejects malformed, traversing and DRM-protected EPUBs while importing safe files from the same batch', async t => {
  const { folder, library } = await workspace(t)
  const file = name => join(folder, name + '.epub')
  const drm = '<encryption><EncryptedData><EncryptionMethod Algorithm="https://example.invalid/drm"/></EncryptedData></encryption>'
  const obfuscation = '<encryption><EncryptedData><EncryptionMethod Algorithm="http://www.idpf.org/2008/embedding"/></EncryptedData></encryption>'
  await Promise.all([
    writeFile(file('invalid'), 'not a zip file'),
    makeEpub(file('dtd'), { prefix: '<!DOCTYPE package [<!ENTITY custom "unsafe">]>' }),
    makeEpub(file('traversal'), { extra: { '../outside.txt': 'not allowed' } }),
    makeEpub(file('drm'), { extra: { 'META-INF/encryption.xml': drm } }),
    makeEpub(file('obfuscated-font'), { extra: { 'META-INF/encryption.xml': obfuscation } }),
    makeEpub(file('invalid-cover'), { coverHref: 'https://example.invalid/image.png' }),
    makeEpub(file('oversized-cover'), { extra: { 'EPUB/cover art.png': Buffer.alloc(8 * 1024 * 1024 + 1) } }),
    makeEpub(file('valid')),
  ])
  const catalog = await Catalog.open(library)
  try {
    const names = ['invalid', 'dtd', 'traversal', 'drm', 'obfuscated-font', 'invalid-cover', 'oversized-cover', 'valid']
    const result = await catalog.importBooks(names.map(file))
    deepEqual(result.failures.map(item => item.name), names.slice(0, 4).map(name => name + '.epub'))
    match(result.failures[1].reason, /XML declaration/)
    match(result.failures[3].reason, /DRM-protected/)
    deepEqual(result.imported.map(book => book.hasCover), [true, false, false, true])
    equal((await readdir(join(library, 'books'))).length, 4)
  } finally {
    catalog.close()
  }
})

test('reconciles interrupted copies and loads external themes and commands beside invalid manifests', async t => {
  const { library } = await workspace(t)
  const existing = await Catalog.open(library)
  existing.close()
  const extensions = join(library, 'extensions')
  const books = join(library, 'books')
  const pending = '02345678-1234-4abc-a123-123456789abc.pending'
  const orphan = '02345678-1234-4abc-a123-123456789abc.epub'
  await Promise.all([
    copyFile(join(__dirname, '../examples/plugins/copper-theme.json'), join(extensions, 'theme.json')),
    copyFile(join(__dirname, '../examples/plugins/clear-search.json'), join(extensions, 'command.json')),
    writeFile(join(extensions, 'broken.json'), '{'),
    writeFile(join(extensions, 'incompatible.json'), JSON.stringify({ apiVersion: 2 })),
    writeFile(join(books, pending), 'partial copy'),
    writeFile(join(books, orphan), 'uncommitted copy'),
    writeFile(join(books, 'user-file.epub'), 'not managed'),
  ])
  const catalog = await Catalog.open(library)
  try {
    const state = catalog.workspace()
    ok(state.themes.some(theme => theme.id === 'examples.copper'))
    deepEqual(state.commands.map(command => command.id), ['examples.clear-search'])
    equal(state.extensionErrors.length, 2)
    deepEqual(await readdir(books), ['user-file.epub'])
    catalog.setTheme('examples.copper')
  } finally {
    catalog.close()
  }
  await rm(join(extensions, 'theme.json'))
  const reopened = await Catalog.open(library)
  try {
    equal(reopened.workspace().themeId, 'passalibre.light')
  } finally {
    reopened.close()
  }
})
