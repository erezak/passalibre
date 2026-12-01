const { test } = require('node:test')
const { deepEqual, equal, match, rejects, ok, throws } = require('node:assert/strict')
const { copyFile, cp, mkdtemp, mkdir, readdir, readFile, rename, rm, symlink, writeFile } = require('node:fs/promises')
const { join } = require('node:path')
const { tmpdir } = require('node:os')
const { DatabaseSync } = require('node:sqlite')
const { Catalog } = require('../dist/desktop/library/catalog.js')
const { bookPageSize, maxBookPageOffset, maxBookQueryLength } = require('../dist/desktop/shared/contracts.js')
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
    equal(reopened.workspace().bookCount, 2)
    deepEqual(await readFile(await reopened.original(first.id)), await readFile(firstFile))
    deepEqual(await readFile(await reopened.original(second.id)), await readFile(secondFile))
    await rejects(reopened.original('../elsewhere'))
  } finally {
    reopened.close()
  }
})

test('paginates catalog results in title and ID order and reports the matching total', async t => {
  const { folder, library } = await workspace(t)
  const initial = await Catalog.open(library)
  initial.close()
  const seed = new DatabaseSync(join(library, 'catalog.sqlite'))
  const count = bookPageSize + 2
  const ids = Array.from({ length: count }, (_, index) => `00000000-0000-4000-a000-${String(index).padStart(12, '0')}`)
  try {
    const insert = seed.prepare(
      "INSERT INTO books VALUES (?, 'Mill Lane', ?, ?, '2026-11-01', NULL, NULL)",
    )
    for (let index = ids.length - 1; index >= 0; index--) {
      const author = index % 2 === 0 ? 'Élan' : 'Lark'
      insert.run(ids[index], JSON.stringify([author]), `mill lane\n${author.toLowerCase()}`)
    }
  } finally {
    seed.close()
  }

  const catalog = await Catalog.open(library)
  try {
    equal(catalog.workspace().bookCount, count)
    const first = catalog.bookPage('', 0)
    const second = catalog.bookPage('  ', bookPageSize)
    equal(first.total, count)
    equal(second.total, count)
    equal(first.books.length, bookPageSize)
    deepEqual([...first.books, ...second.books].map(book => book.id), ids)
    deepEqual(catalog.bookPage('', count), { books: [], total: count })
    deepEqual(catalog.bookPage('missing', 0), { books: [], total: 0 })
    deepEqual(catalog.bookPage('', 100_000), { books: [], total: count })

    const matching = catalog.bookPage(' e\u0301lan ', 10)
    const authorIds = ids.filter((_, index) => index % 2 === 0)
    equal(matching.total, authorIds.length)
    deepEqual(matching.books.map(book => book.id), authorIds.slice(10))
    throws(() => catalog.bookPage('x'.repeat(maxBookQueryLength + 1), 0), /Invalid search query/)
    for (const offset of [-1, 0.5, NaN, Infinity, '0', maxBookPageOffset + 1]) {
      throws(() => catalog.bookPage('', offset), /Invalid book page offset/)
    }

    const addedFile = join(folder, 'new.epub')
    await makeEpub(addedFile, { title: 'First Lane', authors: ['Élan'] })
    const { imported, failures } = await catalog.importBooks([addedFile])
    deepEqual(failures, [])
    equal(catalog.workspace().bookCount, count + 1)
    const updated = catalog.bookPage('Élan', 0)
    equal(updated.total, authorIds.length + 1)
    equal(updated.books[0].id, imported[0].id)
  } finally {
    catalog.close()
  }
})

test('skips renamed exact copies but imports different EPUBs with the same title and author', async t => {
  const { folder, library } = await workspace(t)
  const source = join(folder, 'book.epub')
  const duplicate = join(folder, 'renamed.EPUB')
  const edition = join(folder, 'edition.epub')
  await makeEpub(source, { title: 'Mill Lane', authors: ['Ada Grove'], extra: { 'EPUB/edition.txt': 'first' } })
  await copyFile(source, duplicate)
  await makeEpub(edition, { title: 'Mill Lane', authors: ['Ada Grove'], extra: { 'EPUB/edition.txt': 'other' } })
  const originalBytes = await Promise.all([source, duplicate, edition].map(path => readFile(path)))
  equal(originalBytes[0].length, originalBytes[2].length)
  const catalog = await Catalog.open(library)
  try {
    const result = await catalog.importBooks([source, duplicate, edition, source])
    const [first, other] = result.imported
    deepEqual(result.failures, [])
    deepEqual(result.existing, [first, first])
    equal(other.title, first.title)
    deepEqual(other.authors, first.authors)
    equal(catalog.workspace().bookCount, 2)
    deepEqual((await readdir(join(library, 'books'))).sort(), [`${first.id}.epub`, `${other.id}.epub`].sort())
    deepEqual(await readFile(await catalog.original(first.id)), originalBytes[0])
    deepEqual(await readFile(await catalog.original(other.id)), originalBytes[2])
    deepEqual(await Promise.all([source, duplicate, edition].map(path => readFile(path))), originalBytes)
  } finally {
    catalog.close()
  }
})

test('migrates v1 catalogs without scanning EPUB contents at startup and keeps legacy copies', async t => {
  const { folder, library } = await workspace(t)
  const source = join(folder, 'book.epub')
  const renamed = join(folder, 'renamed.epub')
  const olderId = '00000000-0000-4000-a000-000000000001'
  await makeEpub(source, { title: 'Mill Lane' })
  await copyFile(source, renamed)
  const initial = await Catalog.open(library)
  const { imported: [newer] } = await initial.importBooks([source])
  initial.setTheme('passalibre.dark')
  initial.close()
  await copyFile(source, join(library, 'books', `${olderId}.epub`))
  const database = new DatabaseSync(join(library, 'catalog.sqlite'))
  try {
    database.exec('DROP TABLE book_fingerprints; PRAGMA user_version = 1')
    database.prepare(`
      INSERT INTO books VALUES (?, 'Earlier catalog title', '["Earlier author"]',
        'earlier catalog title', '2026-01-01T00:00:00.000Z', NULL, NULL)
    `).run(olderId)
  } finally {
    database.close()
  }

  const reopened = await Catalog.open(library)
  try {
    const migrated = new DatabaseSync(join(library, 'catalog.sqlite'), { readOnly: true })
    try {
      equal(migrated.prepare('PRAGMA user_version').get().user_version, 2)
      equal(migrated.prepare('SELECT count(*) AS count FROM book_fingerprints WHERE byte_length IS NULL AND sha256 IS NULL').get().count, 2)
    } finally {
      migrated.close()
    }
    const older = reopened.bookDetails(olderId)
    equal(older.title, 'Earlier catalog title')
    deepEqual(await reopened.importBooks([renamed]), { imported: [], existing: [older], failures: [] })
    equal(reopened.workspace().themeId, 'passalibre.dark')
    equal(reopened.workspace().bookCount, 2)
    deepEqual(await readFile(await reopened.original(olderId)), await readFile(source))
    deepEqual(await readFile(await reopened.original(newer.id)), await readFile(source))
  } finally {
    reopened.close()
  }
})

test('coalesces concurrent exact imports into one managed book', async t => {
  const { folder, library } = await workspace(t)
  const source = join(folder, 'book.epub')
  await makeEpub(source)
  const catalog = await Catalog.open(library)
  try {
    const results = await Promise.all(Array.from({ length: 4 }, () => catalog.importBooks([source])))
    const imported = results.flatMap(result => result.imported)
    equal(imported.length, 1)
    deepEqual(results.flatMap(result => result.existing), Array(3).fill(imported[0]))
    deepEqual(results.flatMap(result => result.failures), [])
    deepEqual(await readdir(join(library, 'books')), [`${imported[0].id}.epub`])
  } finally {
    catalog.close()
  }
})

test('reimports when the managed copy is unavailable or no longer matches its fingerprint', async t => {
  const { folder, library } = await workspace(t)
  const source = join(folder, 'book.epub')
  await makeEpub(source)
  const catalog = await Catalog.open(library)
  try {
    const { imported: [first] } = await catalog.importBooks([source])
    const firstPath = await catalog.original(first.id)
    const replacement = Buffer.alloc((await readFile(source)).length)
    await writeFile(firstPath, replacement)
    const second = await catalog.importBooks([source])
    deepEqual(second.existing, [])
    deepEqual(second.failures, [])
    equal(second.imported.length, 1)
    deepEqual(await readFile(firstPath), replacement)
    await rm(await catalog.original(second.imported[0].id))
    const third = await catalog.importBooks([source])
    deepEqual(third.existing, [])
    deepEqual(third.failures, [])
    equal(third.imported.length, 1)
  } finally {
    catalog.close()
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

test('imports a folder at the selected depth and reports invalid EPUBs relative to it', async t => {
  const { folder, library } = await workspace(t)
  const nested = join(folder, 'nested')
  const topFile = join(folder, 'top.EPUB')
  const nestedFile = join(nested, 'nested.epub')
  await mkdir(nested)
  await Promise.all([
    makeEpub(topFile, { title: 'Top Shelf' }),
    makeEpub(nestedFile, { title: 'Nested Shelf' }),
    writeFile(join(nested, 'invalid.epub'), 'not a zip file'),
    writeFile(join(folder, 'notes.txt'), 'leave this alone'),
  ])
  const catalog = await Catalog.open(library)
  try {
    const top = await catalog.importFolder(folder, false)
    deepEqual(top.imported.map(book => book.title), ['Top Shelf'])
    deepEqual(top.failures, [])

    const all = await catalog.importFolder(folder, true)
    deepEqual(all.imported.map(book => book.title), ['Nested Shelf'])
    deepEqual(all.existing, top.imported)
    deepEqual(all.failures.map(item => item.name), ['nested/invalid.epub'])
    deepEqual(await catalog.importFolder(join(library, 'books'), true), { imported: [], existing: [], failures: [] })
    equal(catalog.workspace().bookCount, 2)
    for (const book of [...all.imported, ...all.existing]) {
      const source = book.title === 'Nested Shelf' ? nestedFile : topFile
      deepEqual(await readFile(await catalog.original(book.id)), await readFile(source))
    }
    equal((await catalog.importFolder(join(folder, 'missing'), true)).failures[0].name, '.')
  } finally {
    catalog.close()
  }
})

test('skips symbolic links during folder import', async t => {
  const { folder, library } = await workspace(t)
  const source = join(folder, 'source')
  const elsewhere = join(folder, 'elsewhere')
  await Promise.all([mkdir(source), mkdir(elsewhere)])
  const book = join(elsewhere, 'outside.epub')
  await makeEpub(book)
  await symlink(elsewhere, join(source, 'linked-folder'), 'junction')
  if (process.platform !== 'win32') await symlink(book, join(source, 'linked.epub'), 'file')

  const catalog = await Catalog.open(library)
  try {
    const empty = { imported: [], existing: [], failures: [] }
    deepEqual(await catalog.importFolder(source, true), empty)
    deepEqual(await catalog.importFolder(join(source, 'linked-folder'), true), empty)
    await catalog.importBooks([book])
    const libraryAlias = join(folder, 'linked-library')
    await symlink(library, libraryAlias, 'junction')
    deepEqual(await catalog.importFolder(join(libraryAlias, 'books'), true), empty)
    equal(catalog.workspace().bookCount, 1)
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

test('registers declarative multi-contribution plugins and rejects an invalid palette atomically', async t => {
  const { library } = await workspace(t)
  const initial = await Catalog.open(library)
  initial.close()
  const extensions = join(library, 'extensions')
  const examplePath = join(__dirname, '../examples/plugins/lamp-lit-library.json')
  const example = JSON.parse(await readFile(examplePath, 'utf8'))
  const invalid = {
    ...example, id: 'examples.invalid-palette',
    contributions: [
      example.contributions[1],
      { ...example.contributions[0], colors: { bg: 'url(https://example.invalid/background)' } },
    ],
  }
  await Promise.all([
    copyFile(examplePath, join(extensions, 'lamp.json')),
    cp(join(__dirname, '../examples/plugins/examples.lamp-lit'), join(extensions, 'examples.lamp-lit'), { recursive: true }),
    writeFile(join(extensions, 'duplicate.json'), JSON.stringify({
      ...example, id: 'examples.duplicate',
      contributions: [example.contributions[1], example.contributions[1]],
    })),
    writeFile(join(extensions, 'invalid.json'), JSON.stringify(invalid)),
  ])
  const catalog = await Catalog.open(library)
  try {
    const state = catalog.workspace()
    const theme = state.themes.find(theme => theme.id === 'examples.lamp-lit.theme')
    equal(theme.colors.bg, '#211c19')
    equal(theme.hasStylesheet, true)
    const style = await catalog.themeResource(theme.id)
    equal(style.mime, 'text/css; charset=utf-8')
    const rules = Buffer.from(style.bytes).toString()
    match(rules, /\[data-theme-id="examples\.lamp-lit\.theme"\] \.sidebar/)
    ok(rules.includes('passalibre-theme://theme/examples.lamp-lit.theme/assets/paper.png'))
    const paper = await catalog.themeResource(theme.id, 'paper.png')
    equal(paper.mime, 'image/png')
    deepEqual(Buffer.from(paper.bytes), await readFile(join(extensions, 'examples.lamp-lit/paper.png')))
    equal(await catalog.themeResource(theme.id, '../paper.png'), null)
    equal(await catalog.themeResource('passalibre.light'), null)
    deepEqual(state.commands.map(command => command.id), ['examples.lamp-lit.search'])
    equal(state.extensionErrors.length, 2)
    match(state.extensionErrors[0], /Duplicate extension ID/)
    match(state.extensionErrors[1], /Invalid theme color token/)
    catalog.setTheme(theme.id)
  } finally {
    catalog.close()
  }

  const reopened = await Catalog.open(library)
  try {
    equal(reopened.workspace().themeId, 'examples.lamp-lit.theme')
  } finally {
    reopened.close()
  }
})

test('imports a complete public-domain EPUB, searches its author and preserves its bytes', async t => {
  const { library } = await workspace(t)
  const source = join(__dirname, '../examples/books/the-yellow-wallpaper.epub')
  const catalog = await Catalog.open(library)
  try {
    const { imported, failures } = await catalog.importBooks([source])
    deepEqual(failures, [])
    equal(imported.length, 1)
    const [book] = imported
    equal(book.title, 'The Yellow Wallpaper')
    deepEqual(book.authors, ['Charlotte Perkins Gilman'])
    equal(book.hasCover, false)
    deepEqual(catalog.bookPage('gilman', 0), { books: [book], total: 1 })
    deepEqual(await readFile(await catalog.original(book.id)), await readFile(source))
  } finally {
    catalog.close()
  }
})


test('theme stylesheets reject forbidden rules, files and undeclared images', async t => {
  const { library } = await workspace(t)
  const initial = await Catalog.open(library)
  initial.close()
  const extensions = join(library, 'extensions')
  const tex = [
    ['remote', '.workspace { background-image: url("https://example.invalid/image.png"); }'],
    ['unknown', '.workspace { background-image: url("not-declared.png"); }'],
    ['global', '.workspace, body { background-color: black; }'],
    ['layout', '.workspace { position: fixed; }'],
    ['at-rule', '@import "extra.css";'],
    ['comment', '/* unterminated'],
  ]
  for (const [name, css] of tex) {
    const id = `examples.${name}`
    await mkdir(join(extensions, id))
    await writeFile(join(extensions, id, 'test.css'), css)
    await writeFile(join(extensions, `${name}.json`), JSON.stringify({
      id, name, apiVersion: 1, kind: 'theme', appearance: 'light', accent: '#123456', stylesheet: 'test.css',
    }))
  }
  await writeFile(join(extensions, 'escape.json'), JSON.stringify({
    id: 'examples.escape', name: 'Escape', apiVersion: 1, kind: 'theme',
    appearance: 'light', accent: '#123456', stylesheet: '../test.css',
  }))

  const catalog = await Catalog.open(library)
  try {
    const state = catalog.workspace()
    equal(state.extensionErrors.length, tex.length + 1)
    deepEqual(state.themes.map(theme => theme.id), ['passalibre.light', 'passalibre.dark'])
  } finally {
    catalog.close()
  }
})
