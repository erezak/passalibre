const { spawnSync } = require('node:child_process')
const { createHash, randomUUID } = require('node:crypto')
const { test } = require('node:test')
const { deepEqual, equal, match, rejects, ok, throws } = require('node:assert/strict')
const { copyFile, link, mkdtemp, mkdir, readdir, readFile, realpath, rename, rm, symlink, writeFile } = require('node:fs/promises')
const { basename, dirname, join } = require('node:path')
const { tmpdir } = require('node:os')
const { DatabaseSync } = require('node:sqlite')
const { Catalog, bookStoragePath } = require('../dist/desktop/library/catalog.js')
const { readEpubAtPercentage, readEpubChapter } = require('../dist/desktop/library/epub-reader.js')
const { bookFilterOptionLimit, bookPageSize, maxBookMetadataLength, maxBookPageOffset, maxBookQueryLength, parseBookFilters } = require('../dist/desktop/shared/contracts.js')
const { makeEpub, png } = require('./fixtures.cjs')

function summary({ additional, lastModified, recordId, formatSizes, trashedFormats, ...book }) {
  return book
}

async function workspace(t) {
  const folder = await mkdtemp(join(await realpath(tmpdir()), 'passalibre-test-'))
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
  const firstPath = bookStoragePath(first.id, first.title, first.authors[0])
  const secondPath = bookStoragePath(second.id, second.title)
  equal(await catalog.original(first.id), join(library, 'books', ...firstPath.split('/')))
  equal(await catalog.original(second.id), join(library, 'books', ...secondPath.split('/')))
  catalog.setTheme('passalibre.dark')
  catalog.close()
  const database = new DatabaseSync(join(library, 'catalog.sqlite'))
  try {
    equal(database.prepare('SELECT storage_path FROM books WHERE id = ?').get(first.id).storage_path, firstPath)
    database.prepare(`UPDATE books SET title = 'Edited title', authors_json = '["Edited author"]' WHERE id = ?`).run(first.id)
  } finally {
    database.close()
  }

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

test('backs up a live library and restores verified catalog data and files to a separate profile', async t => {
  const { folder, library } = await workspace(t)
  const original = join(folder, 'original.epub')
  const replacement = join(folder, 'replacement.epub')
  const pdf = join(folder, 'companion.pdf')
  await makeEpub(original, { title: 'Backup original' })
  await makeEpub(replacement, { title: 'Backup revised bytes' })
  await writeFile(pdf, '%PDF-1.4')
  const catalog = await Catalog.open(library)
  try {
    const [book] = (await catalog.importBooks([original])).imported
    await catalog.replaceBookFile(book.id, 'epub', replacement)
    await catalog.attachBookFile(book.id, pdf)
    catalog.editBook(book.id, { title: 'Catalog-only title', authors: ['A. Example'],
      additional: { series: 'Recovery', seriesIndex: 0.5 } })
    catalog.setPluginBookFields(book.id, 'hardcover', { 'match-status': 'Matched' })
    catalog.moveBookFormatsToTrash(book.id, ['pdf'])
    catalog.moveBooksToTrash([book.id])
    const metadataOnly = catalog.createBook({ title: 'Future reading', authors: [] })
    await mkdir(join(library, 'extensions'))
    await writeFile(join(library, 'extensions', 'command.json'), '{}')
    const state = { 'passalibre.workspace-tabs.v1': '{"tabs":[]}' }
    const backup = await catalog.createLibraryBackup(folder, state)
    catalog.createBook({ title: 'After backup', authors: [] })
    const restored = await catalog.restoreLibraryBackup(backup, folder)

    deepEqual(JSON.parse(await readFile(join(restored, 'workspace-state.json'), 'utf8')), state)
    equal(await readFile(join(restored, 'library', 'extensions', 'command.json'), 'utf8'), '{}')
    const recovered = await Catalog.open(join(restored, 'library'))
    try {
      deepEqual(recovered.bookPage('', 0).books.map(({ id }) => id), [metadataOnly.id])
      deepEqual(recovered.trashPage(0).books.map(({ id }) => id), [book.id])
      recovered.restoreBooks([book.id])
      equal(recovered.bookDetails(book.id).title, 'Catalog-only title')
      deepEqual(recovered.getPluginBookFields(book.id, 'hardcover'), { 'match-status': 'Matched' })
      deepEqual(recovered.bookDetails(book.id).additional, { series: 'Recovery', seriesIndex: 0.5 })
      deepEqual(await readFile(await recovered.original(book.id, 'epub')), await readFile(replacement))
      recovered.restoreBookFormats(book.id, ['pdf'])
      deepEqual(await readFile(await recovered.original(book.id, 'pdf')), await readFile(pdf))
      equal((await readdir(dirname(await recovered.original(book.id, 'epub')))).length, 2)
    } finally {
      recovered.close()
    }
    equal(catalog.workspace().bookCount, 2)
    deepEqual(catalog.trashPage(0).books.map(({ id }) => id), [book.id])

    const manifestPath = join(backup, 'manifest.json')
    const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
    const epub = manifest.files.find(({ path }) => path.startsWith('library/books/') && path.endsWith('.epub'))
    const bytes = await readFile(join(backup, epub.path))
    const altered = Buffer.from(bytes)
    altered[0] ^= 1
    await writeFile(join(backup, epub.path), altered)
    await rejects(catalog.restoreLibraryBackup(backup, folder), /checksum/i)
    await writeFile(join(backup, epub.path), bytes)
    await writeFile(manifestPath, JSON.stringify({ ...manifest, files: [...manifest.files, { ...epub, path: '../escape' }] }))
    await rejects(catalog.restoreLibraryBackup(backup, folder), /invalid file path/i)
    await writeFile(manifestPath, JSON.stringify(manifest))
    if (process.platform !== 'win32') {
      await rm(join(backup, epub.path))
      await symlink(replacement, join(backup, epub.path))
      await rejects(catalog.restoreLibraryBackup(backup, folder), /regular files/i)
    }
    equal((await readdir(folder)).some(path => path.startsWith('.passalibre-incomplete-')), false)
    await rejects(catalog.createLibraryBackup(library, state), /outside/i)
  } finally {
    catalog.close()
  }
})

test('paginates catalog results by title and date added and reports the matching total', async t => {
  const { folder, library } = await workspace(t)
  const initial = await Catalog.open(library)
  initial.close()
  const seed = new DatabaseSync(join(library, 'catalog.sqlite'))
  const count = bookPageSize + 2
  const ids = Array.from({ length: count }, (_, index) => `00000000-0000-4000-a000-${String(index).padStart(12, '0')}`)
  try {
    seed.exec('DROP INDEX books_imported_at')
    const insert = seed.prepare(
      'INSERT INTO books (id, title, authors_json, search_text, imported_at, cover, cover_mime, storage_path) VALUES (?, ?, ?, ?, ?, NULL, NULL, ?)',
    )
    for (let index = ids.length - 1; index >= 0; index--) {
      const author = index % 2 === 0 ? 'Élan' : 'Lark'
      const title = index === count - 1 ? 'Wren Lane' : index % 2 === 0 ? 'Mill Lane' : 'mill lane'
      const importedAt = index % 2 === 0 ? '2026-11-02' : '2026-11-01'
      insert.run(ids[index], title, JSON.stringify([author]), `${title.toLowerCase()}\n${author.toLowerCase()}`, importedAt, bookStoragePath(ids[index], title, author))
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
    const byDate = [...ids.filter((_, index) => index % 2 !== 0), ...authorIds]
    for (const [sort, ordered] of [
      ['title-asc', ids],
      ['title-desc', [...ids].reverse()],
      ['added-asc', byDate],
      ['added-desc', [...byDate].reverse()],
    ]) {
      const firstPage = catalog.bookPage('', 0, sort)
      const lastPage = catalog.bookPage('', bookPageSize, sort)
      equal(firstPage.total, count)
      equal(lastPage.total, count)
      deepEqual(firstPage.books.map(book => book.id), ordered.slice(0, bookPageSize))
      deepEqual(lastPage.books.map(book => book.id), ordered.slice(bookPageSize))
      const filtered = catalog.bookPage('Élan', 10, sort)
      equal(filtered.total, authorIds.length)
      deepEqual(filtered.books.map(book => book.id), ordered.filter(id => authorIds.includes(id)).slice(10))
    }
    deepEqual(catalog.books('').map(book => book.id), ids)
    throws(() => catalog.bookPage('', 0, 'title; DROP TABLE books'), /sort/i)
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

test('groups normalized series across pages and counts only books matching the search and filters', async t => {
  const { library } = await workspace(t)
  const catalog = await Catalog.open(library)
  try {
    const numbered = Array.from({ length: bookPageSize }, (_, index) => catalog.createBook({
      title: `Series volume ${bookPageSize - index}`,
      authors: ['Ada Grove'],
      additional: { series: index % 2 === 0 ? 'Arc' : 'ＡRC', seriesIndex: index + 1 },
    }))
    const interlude = catalog.createBook({
      title: 'Series interlude', authors: ['Ada Grove'], additional: { series: 'Arc', seriesIndex: 1.5 },
    })
    const firstUnnumbered = catalog.createBook({
      title: 'Series extras', authors: ['Ada Grove'], additional: { series: 'Arc' },
    })
    const lastUnnumbered = catalog.createBook({
      title: 'Series guide', authors: ['Other Author'], additional: { series: 'Arc' },
    })
    const nextSeries = catalog.createBook({
      title: 'Second collection', authors: ['Ada Grove'], additional: { series: 'Bough' },
    })
    const standalone = catalog.createBook({
      title: 'A standalone', authors: ['Ada Grove'], additional: { seriesIndex: -1 },
    })

    const firstPage = catalog.bookPage('', 0, 'series')
    const secondPage = catalog.bookPage('', bookPageSize, 'series')
    const expected = [numbered[0], interlude, ...numbered.slice(1),
      firstUnnumbered, lastUnnumbered, nextSeries, standalone]
    equal(firstPage.total, expected.length)
    equal(secondPage.total, expected.length)
    deepEqual(firstPage.groups, [
      { name: 'Arc', count: bookPageSize + 3 }, { name: 'Bough', count: 1 }, { name: null, count: 1 },
    ])
    equal(secondPage.groups, undefined)
    deepEqual([...firstPage.books, ...secondPage.books].map(book => book.id), expected.map(book => book.id))

    const filters = { author: 'ada grove', series: 'Ａrc' }
    const filtered = catalog.bookPage('series', 0, 'series', filters)
    equal(filtered.total, bookPageSize + 2)
    deepEqual(filtered.groups, [{ name: 'Arc', count: bookPageSize + 2 }])
    deepEqual(catalog.bookPage('series', bookPageSize, 'series', filters).books.map(book => book.id), [
      numbered.at(-1).id, firstUnnumbered.id,
    ])
    deepEqual(catalog.bookPage('missing', 0, 'series'), { books: [], total: 0, groups: [] })
  } finally {
    catalog.close()
  }
})

test('groups filtered pages by read status, primary author, and identifier presence', async t => {
  const { library } = await workspace(t)
  const catalog = await Catalog.open(library)
  try {
    const reading = catalog.createBook({ title: 'Atlas C', authors: ['Ada', 'Zoe'],
      additional: { identifiers: [{ type: 'Hardcover', value: '1' }, { type: 'hardcover', value: '2' }] } })
    const finished = catalog.createBook({ title: 'Atlas A', authors: ['Ａda'] })
    const unknown = catalog.createBook({ title: 'Atlas B', authors: [] })
    const wanted = catalog.createBook({ title: 'Atlas D', authors: ['Zoe'] })
    catalog.createBook({ title: 'Excluded', authors: ['Zoe'] })
    catalog.setReadingStatus(reading.id, 'reading')
    catalog.setReadingStatus(finished.id, 'finished')
    catalog.setReadingStatus(wanted.id, 'want-to-read')

    const status = catalog.bookPage('Atlas', 0, 'title-asc', {}, 'reading-status')
    deepEqual(status.groups.map(group => group.name), ['Reading', 'Want to read', 'Finished', 'No read status'])
    deepEqual(status.books.map(book => book.id), [reading.id, wanted.id, finished.id, unknown.id])
    catalog.setReadingStatus(reading.id, null)
    equal(catalog.bookPage('Atlas', 0, 'title-asc', {}, 'reading-status').groups.at(-1).count, 2)

    const authors = catalog.bookPage('Atlas', 0, 'title-asc', {}, 'author')
    deepEqual(authors.groups, [{ name: 'Ada', count: 2 }, { name: 'Zoe', count: 1 }, { name: 'Unknown author', count: 1 }])
    deepEqual(authors.books.map(book => book.id), [finished.id, reading.id, wanted.id, unknown.id])

    const identifiers = catalog.bookPage('Atlas', 0, 'title-asc', {}, { identifier: 'hardcover' })
    deepEqual(identifiers.groups, [{ name: 'With ID', count: 1 }, { name: 'Without ID', count: 3 }])
    deepEqual(identifiers.books.map(book => book.id), [reading.id, finished.id, unknown.id, wanted.id])
    catalog.setPluginBookFields(reading.id, 'hardcover', { 'match-status': 'Matched' })
    catalog.setPluginBookFields(finished.id, 'hardcover', { 'match-status': 'Not found' })
    catalog.setPluginBookFields(unknown.id, 'booklane', { 'match-status': 'Other namespace' })
    const customGroups = catalog.bookPage('Atlas', 0, 'title-asc', {}, { pluginId: 'hardcover', field: 'match-status' })
    deepEqual(customGroups.groups, [
      { name: 'Matched', count: 1 }, { name: 'Not found', count: 1 }, { name: 'Unassigned', count: 2 },
    ])
    deepEqual(customGroups.books.map(book => book.id), [reading.id, finished.id, unknown.id, wanted.id])
    deepEqual(catalog.getPluginBookFields(unknown.id, 'hardcover'), {})
    catalog.setPluginBookFields(unknown.id, 'hardcover', { 'match-status': 'Duplicate match', 'duplicate-book-id': reading.id })
    deepEqual(catalog.bookDetails(unknown.id).hardcoverDuplicate.otherBook, {
      id: reading.id, title: reading.title, authors: reading.authors, recordId: reading.recordId,
    })
    catalog.moveBooksToTrash([reading.id])
    deepEqual(catalog.bookDetails(unknown.id).hardcoverDuplicate, {})


  } finally {
    catalog.close()
  }
})

test('loads the full active series and saves numeric changes atomically against its previous order', async t => {
  const { library } = await workspace(t)
  const catalog = await Catalog.open(library)
  try {
    const first = catalog.createBook({
      title: 'Prequel', authors: ['Ada Grove'],
      additional: { series: 'Café', seriesIndex: 0.5, publisher: 'Press', tags: ['Fiction'] },
    })
    const second = catalog.createBook({
      title: 'Sequel', authors: ['Élan'], additional: { series: 'CAFE\u0301' },
    })
    const trashed = catalog.createBook({
      title: 'Discarded', authors: [], additional: { series: 'Café', seriesIndex: 3 },
    })
    catalog.moveBooksToTrash([trashed.id])
    const unrelated = catalog.createBook({
      title: 'Other series', authors: [], additional: { series: 'Café Stories', seriesIndex: 1 },
    })
    deepEqual(catalog.seriesOrder('  CAFÉ '), [
      { id: first.id, title: 'Prequel', authors: ['Ada Grove'], index: 0.5 },
      { id: second.id, title: 'Sequel', authors: ['Élan'] },
    ])
    const change = [
      { id: first.id, previousIndex: 0.5 },
      { id: second.id, index: 2.5 },
    ]
    throws(() => catalog.saveSeriesOrder('Café', [change[0]]), /series changed/i)
    throws(() => catalog.saveSeriesOrder('Café', [change[0], { id: unrelated.id, index: 1 }]), /series changed/i)
    throws(() => catalog.saveSeriesOrder('Café', [change[0], change[0]]), /duplicate/i)
    throws(() => catalog.saveSeriesOrder('Café', [change[0], { ...change[1], index: Infinity }]), /valid series index/i)
    equal(catalog.bookDetails(first.id).additional.seriesIndex, 0.5)
    equal(catalog.bookDetails(second.id).additional.seriesIndex, undefined)

    equal(catalog.saveSeriesOrder('café', change), 2)
    deepEqual(catalog.bookDetails(first.id).additional, { series: 'Café', publisher: 'Press', tags: ['Fiction'] })
    equal(catalog.bookDetails(second.id).additional.seriesIndex, 2.5)
    deepEqual(catalog.bookPage('', 0, 'series').books.slice(0, 2).map(({ id }) => id), [second.id, first.id])
    throws(() => catalog.saveSeriesOrder('Café', change), /series changed/i)
    equal(catalog.bookDetails(second.id).additional.seriesIndex, 2.5)

    const unchanged = catalog.seriesOrder('café').map(({ id, index }) => ({ id, previousIndex: index, index }))
    equal(catalog.saveSeriesOrder('café', unchanged), 0)
    catalog.restoreBooks([trashed.id])
    throws(() => catalog.saveSeriesOrder('café', unchanged), /series changed/i)
    equal(catalog.bookDetails(trashed.id).additional.seriesIndex, 3)
  } finally {
    catalog.close()
  }
})

test('tracks reading state and opens while keeping Continue limited to active readable books', async t => {
  const { folder, library } = await workspace(t)
  const file = join(folder, 'reader.epub')
  await makeEpub(file)
  const catalog = await Catalog.open(library)
  let ids
  try {
    const titles = ['New reader', 'Legacy first', 'Legacy second', 'Finished', 'Trashed book', 'Trashed format', 'Metadata only']
    ids = titles.map(title => catalog.createBook({ title, authors: [] }).id)
    const [recent, first, second, finished, trashedBook, trashedFormat, metadataOnly] = ids
    for (const id of ids.slice(0, -1)) await catalog.attachBookFile(id, file)
    catalog.moveBooksToTrash([trashedBook])
    catalog.moveBookFormatsToTrash(trashedFormat, ['epub'])
    equal(catalog.setReadingStatus(recent, 'want-to-read').readingStatus, 'want-to-read')
    catalog.setReadingStatus(finished, 'finished')
    catalog.setReadingStatus(metadataOnly, 'want-to-read')
    throws(() => catalog.setReadingStatus(trashedBook, 'reading'), /no longer in the library/i)
    throws(() => catalog.setReadingStatus(recent, 'unknown'), /invalid reading status/i)

    const legacy = [second, first, second, finished, trashedBook, trashedFormat, metadataOnly]
    deepEqual(catalog.readingShelf('continue', 0, legacy).books.map(({ id }) => id), [second, first])
    for (const id of [recent, finished, trashedBook, trashedFormat, metadataOnly]) catalog.recordReadingOpen(id)
    equal(catalog.bookDetails(recent).readingStatus, 'reading')
    ok(Number.isFinite(Date.parse(catalog.bookDetails(recent).lastReadAt)))
    equal(catalog.bookDetails(finished).readingStatus, 'finished')
    ok(Number.isFinite(Date.parse(catalog.bookDetails(finished).lastReadAt)))
    equal(catalog.trashPage(0).books[0].lastReadAt, undefined)
    equal(catalog.bookDetails(trashedFormat).lastReadAt, undefined)
    equal(catalog.bookDetails(metadataOnly).lastReadAt, undefined)

    const continuing = catalog.readingShelf('continue', 0, legacy)
    equal(continuing.total, 3)
    deepEqual(continuing.books.map(({ id }) => id), [recent, second, first])
    deepEqual(catalog.readingShelf('reading', 0, legacy).books.map(({ id }) => id), [recent])
    deepEqual(catalog.readingShelf('want-to-read', 0).books.map(({ id }) => id), [metadataOnly])
    deepEqual(catalog.readingShelf('finished', 0).books.map(({ id }) => id), [finished])
    equal(catalog.setReadingStatus(recent, null).readingStatus, undefined)
    deepEqual(catalog.readingShelf('continue', 0, [recent, first]).books.map(({ id }) => id), [first])
    catalog.setReadingStatus(first, null)
    deepEqual(catalog.readingShelf('continue', 0, legacy).books.map(({ id }) => id), [second])
    throws(() => catalog.readingShelf('continue', 0, ['../invalid']), /invalid recent reading book id/i)
    throws(() => catalog.readingShelf('continue', 0, Array(501).fill(first)), /invalid recent reading list/i)
    throws(() => catalog.readingShelf('unknown', 0), /invalid reading shelf/i)
  } finally {
    catalog.close()
  }
  const reopened = await Catalog.open(library)
  try {
    const [recent,,, finished] = ids
    equal(reopened.bookDetails(recent).readingStatus, undefined)
    ok(Number.isFinite(Date.parse(reopened.bookDetails(recent).lastReadAt)))
    equal(reopened.bookDetails(finished).readingStatus, 'finished')
  } finally {
    reopened.close()
  }
})

test('paginates explicit reading shelves by title and excludes trashed books', async t => {
  const { library } = await workspace(t)
  const catalog = await Catalog.open(library)
  try {
    for (let number = bookPageSize + 1; number >= 0; number--) {
      const title = `Volume ${String(number).padStart(3, '0')}`
      const book = catalog.createBook({ title, authors: [] })
      catalog.setReadingStatus(book.id, 'want-to-read')
      if (number === 0) catalog.moveBooksToTrash([book.id])
    }
    const first = catalog.readingShelf('want-to-read', 0)
    const subsequent = catalog.readingShelf('want-to-read', bookPageSize)
    equal(first.total, bookPageSize + 1)
    equal(first.books.length, bookPageSize)
    equal(first.books[0].title, 'Volume 001')
    deepEqual(subsequent.books.map(({ title }) => title), [`Volume ${bookPageSize + 1}`])
    equal(subsequent.total, first.total)
  } finally {
    catalog.close()
  }
})

test('validates structured book filters and omits blank values', () => {
  deepEqual(parseBookFilters(), {})
  deepEqual(parseBookFilters({ author: ' Élan ', series: '   ', tag: 'Fiction' }), {
    author: 'Élan', tag: 'Fiction',
  })
  for (const value of [null, '', [], new Date(), { genre: 'Fiction' }, { tag: 0 }, { series: null },
    { author: 'x'.repeat(maxBookMetadataLength + 1) }]) {
    throws(() => parseBookFilters(value), /filter/i)
  }
})

test('filters active books by exact normalized metadata before counting and paging', async t => {
  const { library } = await workspace(t)
  const catalog = await Catalog.open(library)
  try {
    const metadata = {
      authors: ['Ada Grove', 'Élan'], additional: { series: 'Ｗren', tags: ['Fiction', "Editor's Pick"] },
    }
    const first = catalog.createBook({ title: 'Almanac', ...metadata })
    const second = catalog.createBook({ title: 'Field Guide', ...metadata })
    catalog.createBook({ title: 'Journal', authors: ['Élan Grove'], additional: metadata.additional })
    catalog.createBook({ title: 'Notebook', ...metadata, additional: { series: 'Wren Lane', tags: ['Fiction'] } })
    catalog.createBook({ title: 'Sketchbook', ...metadata, additional: { series: 'Wren', tags: ['Historical Fiction'] } })
    catalog.createBook({ title: 'Yearbook', authors: ['Wren'], additional: { tags: ['Élan'] } })

    const filters = { author: ' e\u0301LAN ', series: 'wren', tag: 'Ｆiction' }
    const page = catalog.bookPage('', 0, 'title-desc', filters)
    deepEqual(page.books.map(({ id }) => id), [second.id, first.id])
    equal(page.total, 2)
    deepEqual(catalog.bookPage('', 1, undefined, filters), { books: [summary(second)], total: 2 })
    deepEqual(catalog.bookPage('', 2, undefined, filters), { books: [], total: 2 })
    deepEqual(catalog.bookPage('field', 0, undefined, filters), { books: [summary(second)], total: 1 })
    deepEqual(catalog.bookPage('notebook', 0, undefined, filters), { books: [], total: 0 })
    equal(catalog.bookPage('', 0, undefined, { author: 'élan' }).total, 4)
    equal(catalog.bookPage('', 0, undefined, { tag: 'élan' }).total, 1)
    equal(catalog.bookPage('', 0, undefined, { tag: "editor's pick" }).total, 3)
    equal(catalog.bookPage('', 0, undefined, { author: '  ' }).total, 6)
    throws(() => catalog.bookPage('', 0, undefined, { publisher: 'Wren' }), /filter/i)

    equal(catalog.bookPage('', 0, undefined, filters).total, 2)
    catalog.moveBooksToTrash([first.id])
    equal(catalog.bookPage('', 0, undefined, filters).total, 1)
    catalog.restoreBooks([first.id])
    equal(catalog.bookPage('', 0, undefined, filters).total, 2)
    catalog.editBook(first.id, { title: first.title, authors: first.authors, additional: { series: 'Other' } })
    deepEqual(catalog.bookPage('', 0, undefined, filters), { books: [summary(second)], total: 1 })
  } finally {
    catalog.close()
  }
})

test('suggests normalized filter values with distinct counts across active books', async t => {
  const { library } = await workspace(t)
  const catalog = await Catalog.open(library)
  try {
    const first = catalog.createBook({
      title: 'Almanac', authors: ['Élan', 'élan'], additional: { series: 'Wren', tags: ['Fiction', 'Ｆiction'] },
    })
    catalog.createBook({
      title: 'Notebook', authors: ['élan', 'Naomi Élan'], additional: { series: 'Ｗren', tags: ['fiction', 'Historical Fiction'] },
    })
    const missing = catalog.createBook({ title: 'Missing metadata', authors: [] })
    const malformed = catalog.createBook({ title: 'Malformed metadata', authors: [] })
    const database = new DatabaseSync(join(library, 'catalog.sqlite'))
    try {
      database.prepare('UPDATE books SET authors_json = ?, metadata_json = ? WHERE id = ?')
        .run('{', '{"series":12,"tags":[null,{"value":"Fiction"},"\u00a0"]}', malformed.id)
      database.prepare('UPDATE books SET authors_json = ?, metadata_json = ? WHERE id = ?')
        .run('"Narrator"', '{"tags":"Fiction"}', missing.id)
    } finally {
      database.close()
    }

    catalog.bookPage('almanac', 0, undefined, { tag: 'fiction' })
    deepEqual(catalog.bookFilterOptions('author', ' e\u0301LAN '), [
      { value: 'Naomi Élan', count: 1 }, { value: 'Élan', count: 2 },
    ])
    deepEqual(catalog.bookFilterOptions('series', 'ＲＥＮ'), [{ value: 'Wren', count: 2 }])
    deepEqual(catalog.bookFilterOptions('tag', ''), [
      { value: 'Fiction', count: 2 }, { value: 'Historical Fiction', count: 1 },
    ])
    deepEqual(catalog.bookFilterOptions('tag', '%'), [])
    deepEqual(catalog.bookFilterOptions('author', ''), catalog.bookFilterOptions('author', 'élan'))

    catalog.moveBooksToTrash([first.id])
    deepEqual(catalog.bookFilterOptions('tag', 'fiction'), [
      { value: 'fiction', count: 1 }, { value: 'Historical Fiction', count: 1 },
    ])
    catalog.restoreBooks([first.id])
    deepEqual(catalog.bookFilterOptions('tag', 'fiction')[0], { value: 'Fiction', count: 2 })
  } finally {
    catalog.close()
  }
})

test('caps and validates filter option requests', async t => {
  const { library } = await workspace(t)
  const catalog = await Catalog.open(library)
  try {
    const values = Array.from({ length: bookFilterOptionLimit + 2 }, (_, index) => `Tag ${String(index).padStart(2, '0')}`)
    catalog.createBook({ title: 'Tagged book', authors: [], additional: { tags: [...values].reverse() } })
    equal(bookFilterOptionLimit, 20)
    deepEqual(catalog.bookFilterOptions('tag', ''), values.slice(0, 20).map(value => ({ value, count: 1 })))
    throws(() => catalog.bookFilterOptions('series); DROP TABLE books;', ''), /filter/i)
    throws(() => catalog.bookFilterOptions('__proto__', ''), /filter/i)
    throws(() => catalog.bookFilterOptions('tag', null), /filter search/i)
    throws(() => catalog.bookFilterOptions('tag', 'x'.repeat(maxBookMetadataLength + 1)), /filter search/i)
  } finally {
    catalog.close()
  }
})

test('edits catalog metadata and search results while preserving the managed EPUB and fingerprint', async t => {
  const { folder, library } = await workspace(t)
  const source = join(folder, 'book.epub')
  await makeEpub(source, { title: 'Old Title', authors: ['Old Author'] })
  const catalog = await Catalog.open(library)
  let saved
  try {
    const { imported: [book], failures } = await catalog.importBooks([source])
    deepEqual(failures, [])
    const path = await catalog.original(book.id)
    const database = new DatabaseSync(join(library, 'catalog.sqlite'), { readOnly: true })
    try {
      const fingerprint = database.prepare("SELECT byte_length, sha256 FROM book_formats WHERE format = 'epub' AND book_id = ?")
      const identity = fingerprint.get(book.id)
      ok(identity)
      deepEqual(catalog.bookPage('old author', 0), { books: [summary(book)], total: 1 })
      equal(catalog.workspace().bookCount, 1)

      const metadata = { title: 'Renamed Book', authors: ['Naomi Élan', 'Ada Grove'] }
      saved = catalog.editBook(book.id, metadata)
      deepEqual(summary(saved), { ...book, ...metadata })
      deepEqual(catalog.bookPage('old author', 0), { books: [], total: 0 })
      deepEqual(catalog.bookPage('e\u0301lan', 0, 'added-desc'), { books: [summary(saved)], total: 1 })
      deepEqual(catalog.books('renamed'), [summary(saved)])
      deepEqual(catalog.bookDetails(book.id), saved)
      equal(catalog.workspace().bookCount, 1)
      equal(await catalog.original(book.id), path)
      equal(catalog.cover(book.id).mime, 'image/png')
      deepEqual(Buffer.from(catalog.cover(book.id).bytes), png)
      deepEqual(await readFile(path), await readFile(source))
      deepEqual(fingerprint.get(book.id), identity)
      deepEqual(await catalog.importBooks([source]), { imported: [], existing: [summary(saved)], failures: [] })
      throws(() => catalog.editBook(randomUUID(), metadata), /no longer in the library/)
    } finally {
      database.close()
    }
  } finally {
    catalog.close()
  }

  const reopened = await Catalog.open(library)
  try {
    deepEqual(reopened.bookDetails(saved.id), saved)
  } finally {
    reopened.close()
  }
})

test('bulk metadata sets or clears fields and adds and removes tags across active books', async t => {
  const { folder, library } = await workspace(t)
  const epub = join(folder, 'book.epub')
  await makeEpub(epub)
  const catalog = await Catalog.open(library)
  try {
    const { imported: [book] } = await catalog.importBooks([epub])
    const original = await catalog.original(book.id)
    const first = catalog.editBook(book.id, {
      title: 'One', authors: ['Ada'], importedAt: '2026-10-01',
      additional: { publisher: 'Old Press', series: 'Old Series', seriesIndex: 4, tags: ['Read', 'Café'], pages: 123 },
    })
    const second = catalog.createBook({
      title: 'Two', authors: [],
      additional: { publisher: 'Old Press', tags: ['Fiction', 'rEAd'], rating: 4 },
    })
    const other = catalog.createBook({ title: 'Three', authors: [], additional: { publisher: 'Old Press' } })
    equal(catalog.bookPage('old press', 0).total, 3)

    equal(catalog.editBooks([first.id, second.id, first.id], {
      publisher: ' New Press ', series: 'New Series',
      addTags: ['Fiction', 'Next'], removeTags: ['READ', 'Cafe\u0301'],
    }), 2)
    const updatedFirst = catalog.bookDetails(first.id)
    deepEqual(updatedFirst.additional, {
      publisher: 'New Press', series: 'New Series', seriesIndex: 4, tags: ['Fiction', 'Next'], pages: 123,
    })
    const updatedSecond = catalog.bookDetails(second.id)
    deepEqual(updatedSecond.additional, {
      publisher: 'New Press', series: 'New Series', tags: ['Fiction', 'Next'], rating: 4,
    })
    deepEqual(catalog.bookDetails(other.id), other)
    equal(updatedFirst.recordId, first.recordId)
    equal(updatedFirst.importedAt, first.importedAt)
    equal(updatedFirst.lastModified, updatedSecond.lastModified)
    equal(await catalog.original(first.id), original)
    deepEqual(await readFile(original), await readFile(epub))
    equal(catalog.bookPage('old press', 0).total, 1)
    equal(catalog.bookPage('new press', 0).total, 2)
    equal(catalog.bookPage('next', 0).total, 2)

    equal(catalog.editBooks([first.id, second.id], { publisher: 'New Press', addTags: ['fiction'] }), 0)
    deepEqual(catalog.bookDetails(first.id), updatedFirst)
    deepEqual(catalog.bookDetails(second.id), updatedSecond)
    equal(catalog.editBooks([first.id, second.id], { publisher: null, series: null, removeTags: ['Fiction', 'Next'] }), 2)
    deepEqual(catalog.bookDetails(first.id).additional, { pages: 123 })
    deepEqual(catalog.bookDetails(second.id).additional, { rating: 4 })
    equal(catalog.bookPage('next', 0).total, 0)
  } finally {
    catalog.close()
  }
})

test('bulk metadata validates its selection and rolls back all books on failure', async t => {
  const { library } = await workspace(t)
  const catalog = await Catalog.open(library)
  try {
    const first = catalog.createBook({ title: 'First', authors: [] })
    const trashed = catalog.createBook({ title: 'Trashed', authors: [] })
    catalog.moveBooksToTrash([trashed.id])
    const full = catalog.createBook({
      title: 'Full', authors: [], additional: { tags: Array.from({ length: 50 }, (_, index) => `Tag ${index}`) },
    })
    throws(() => catalog.editBooks([], { publisher: 'Press' }), /Select 1 to/)
    throws(() => catalog.editBooks(Array(501).fill(first.id), { publisher: 'Press' }), /Select 1 to/)
    throws(() => catalog.editBooks([first.id, '../unsafe'], { publisher: 'Press' }), /Invalid book ID/)
    throws(() => catalog.editBooks([first.id], {}), /Select metadata/)
    throws(() => catalog.editBooks([first.id], { publisher: '  ' }), /Enter a publisher/)
    throws(() => catalog.editBooks([first.id], { series: 123 }), /Series/)
    throws(() => catalog.editBooks([first.id], { addTags: ['valid', 123] }), /tags/)
    throws(() => catalog.editBooks([first.id, trashed.id], { publisher: 'Press' }), /no longer in the library/)
    throws(() => catalog.editBooks([first.id, full.id], { publisher: 'Press', addTags: ['Extra'] }), /up to 50 tags/)
    deepEqual(catalog.bookDetails(first.id), first)
    deepEqual(catalog.bookDetails(full.id), full)
    equal(catalog.bookPage('extra', 0).total, 0)
    catalog.restoreBooks([trashed.id])
    deepEqual(catalog.bookDetails(trashed.id), trashed)
  } finally {
    catalog.close()
  }
})

test('imports, edits and clears standard fields without changing managed books or record IDs', async t => {
  const { folder, library } = await workspace(t)
  const source = join(folder, 'edition.epub')
  await makeEpub(source, { title: 'Zebra Tales', metadata: `
    <dc:language>pt-BR</dc:language><dc:language>invalid!</dc:language>
    <dc:publisher>Walnut Press</dc:publisher><dc:date>2020-02-29</dc:date>
    <dc:subject>Folklore, Adventure</dc:subject>
    <dc:description>&lt;p&gt;An &lt;em&gt;illustrated&lt;/em&gt; edition.&lt;/p&gt;</dc:description>
    <dc:identifier>9780140328721</dc:identifier><dc:rights>CC-BY-4.0</dc:rights>
    <dc:type>Book</dc:type><meta name="calibre:book_producer" content="Booklane"/>
    <meta name="calibre:title_sort" content="A Zebra Tale"/><meta name="calibre:author_sort" content="Grove, Ada"/>
    <meta name="calibre:rating" content="7.0"/><meta name="calibre:pages" content="225"/>
    <meta property="belongs-to-collection" id="series">Woodland</meta>
    <meta property="collection-type" refines="#series">series</meta>
    <meta property="group-position" refines="#series">2.5</meta>` })
  const catalog = await Catalog.open(library)
  let saved
  try {
    const result = await catalog.importBooks([source])
    deepEqual(result.failures, [])
    const [book] = result.imported
    const details = catalog.bookDetails(book.id)
    ok(!Object.hasOwn(book, 'additional'))
    deepEqual(details.additional, {
      titleSort: 'A Zebra Tale', authorSort: 'Grove, Ada', publisher: 'Walnut Press',
      series: 'Woodland', seriesIndex: 2.5, tags: ['Folklore', 'Adventure'], languages: ['en', 'pt-BR'],
      publicationDate: '2020-02-29', rating: 3.5, comments: '<p>An <em>illustrated</em> edition.</p>',
      commentsFormat: 'html', pages: 225, rights: 'CC-BY-4.0', publicationType: 'Book', bookProducer: 'Booklane',
      identifiers: [
        { type: 'uuid', value: '6738bf84-49aa-425e-90b0-e0b7d0be510f' },
        { type: 'isbn', value: '9780140328721' },
      ],
    })
    const otherSource = join(folder, 'beryl.epub')
    await makeEpub(otherSource, { title: 'Beryl', metadata: '<dc:description>A <b>bold</b> &amp; brave book.</dc:description>' })
    const { imported: [other] } = await catalog.importBooks([otherSource])
    equal(catalog.bookDetails(other.id).additional.comments, 'A <b>bold</b> &amp; brave book.')
    deepEqual(catalog.bookPage('', 0).books.map(({ id }) => id), [book.id, other.id])
    deepEqual(catalog.bookPage('walnut press', 0).books, [book])
    deepEqual(catalog.bookPage('ISBN:9780140328721', 0).books, [book])
    const passthrough = catalog.editBook(book.id, { title: book.title, authors: book.authors })
    deepEqual(passthrough.additional, details.additional)

    saved = catalog.editBook(book.id, {
      title: book.title, authors: ['Naomi Élan'], importedAt: '2019-03-01',
      additional: {
        publicationDate: '1999-10', rating: 0,
        identifiers: [{ type: 'ISBN', value: '9780140328721' }, { type: 'doi', value: '10.1000/example' }],
      },
    })
    equal(saved.recordId, details.recordId)
    equal(saved.importedAt, '2019-03-01T00:00:00.000Z')
    ok(saved.lastModified >= details.lastModified)
    deepEqual(saved.additional, {
      publicationDate: '1999-10', rating: 0,
      identifiers: [{ type: 'isbn', value: '9780140328721' }, { type: 'doi', value: '10.1000/example' }],
    })
    deepEqual(catalog.bookPage('', 0).books.map(({ id }) => id), [other.id, book.id])
    deepEqual(catalog.bookPage('', 0, 'added-asc').books.map(({ id }) => id), [book.id, other.id])
    deepEqual(catalog.bookPage('walnut press', 0).books, [])
    deepEqual(catalog.bookPage('10.1000/example', 0).books, [summary(saved)])
    throws(() => catalog.editBook(book.id, { ...saved, additional: { publicationDate: '2019-02-29' } }), /publication date/)
    throws(() => catalog.editBook(book.id, { ...saved, additional: { rating: 6 } }), /between 0 and 5/)
    throws(() => catalog.editBook(book.id, { ...saved, additional: { identifiers: [{ type: '', value: '1' }] } }), /type:value/)
    deepEqual(await readFile(await catalog.original(book.id)), await readFile(source))
  } finally {
    catalog.close()
  }
  const reopened = await Catalog.open(library)
  try {
    deepEqual(reopened.bookDetails(saved.id), saved)
  } finally {
    reopened.close()
  }
})

test('replaces and removes the catalog cover without changing the embedded cover', async t => {
  const { folder, library } = await workspace(t)
  const source = join(folder, 'book.epub')
  const coverFile = join(folder, 'cover.gif')
  const gif = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64')
  await makeEpub(source)
  await writeFile(coverFile, gif)
  const catalog = await Catalog.open(library)
  try {
    const { imported: [book] } = await catalog.importBooks([source])
    await rejects(catalog.setBookCover(book.id, source), /Select a PNG/)
    equal(catalog.cover(book.id, 0).mime, 'image/png')
    const updated = await catalog.setBookCover(book.id, coverFile)
    equal(updated.coverRevision, 1)
    equal(catalog.cover(book.id, 0), undefined)
    equal(catalog.cover(book.id, updated.coverRevision).mime, 'image/gif')
    deepEqual(Buffer.from(catalog.cover(book.id).bytes), gif)
    throws(() => catalog.applyDownloadedCover(book.id, png, 0), /cover changed/)
    throws(() => catalog.applyDownloadedCover(book.id, Buffer.from('not a cover'), 1), /Select a PNG/)
    deepEqual(Buffer.from(catalog.cover(book.id).bytes), gif)
    const downloaded = catalog.applyDownloadedCover(book.id, png, 1)
    equal(downloaded.coverRevision, 2)
    deepEqual(Buffer.from(catalog.cover(book.id).bytes), png)
    const removed = await catalog.setBookCover(book.id, null)
    equal(removed.coverRevision, 3)
    equal(removed.hasCover, false)
    equal(catalog.cover(book.id), undefined)
    deepEqual(await readFile(await catalog.original(book.id)), await readFile(source))
    deepEqual(await catalog.importBooks([source]), { imported: [], existing: [summary(removed)], failures: [] })
  } finally {
    catalog.close()
  }
})

test('conversion carries a source snapshot and attaches a PDF only to an unchanged EPUB with a free PDF slot', async t => {
  const { folder, library } = await workspace(t)
  const epub = join(folder, 'book.epub')
  const replacement = join(folder, 'replacement.epub')
  const pdf = join(folder, 'converted.pdf')
  await makeEpub(epub)
  await makeEpub(replacement, { title: 'A replacement' })
  await writeFile(pdf, '%PDF-1.7\n%%EOF')
  const catalog = await Catalog.open(library)
  try {
    const { imported: [book] } = await catalog.importBooks([epub])
    const original = await catalog.preparePdfConversion(book.id)
    equal(original.title, 'The Evergreen Door')
    deepEqual(original.sections, [{ title: 'Chapter', blocks: ['The library door opened.'] }])
    equal((await catalog.readEpubChapter(book.id, 0)).sourceKey, original.sourceKey)
    await catalog.replaceBookFile(book.id, 'epub', replacement)
    throws(() => catalog.attachConvertedPdf(book.id, pdf, original.sourceKey), /source EPUB changed/)
    const current = await catalog.preparePdfConversion(book.id)
    const updated = await catalog.attachConvertedPdf(book.id, pdf, current.sourceKey)
    deepEqual(updated.formats, ['epub', 'pdf'])
    deepEqual(await readFile(await catalog.original(book.id, 'epub')), await readFile(replacement))
    await rejects(catalog.preparePdfConversion(book.id), /already has a PDF/)
    catalog.moveBookFormatsToTrash(book.id, ['pdf'])
    await rejects(catalog.preparePdfConversion(book.id), /Restore the PDF/)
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
    deepEqual((await readdir(join(library, 'books', 'Ada Grove'))).sort(), [`Mill Lane [${first.id}]`, `Mill Lane [${other.id}]`].sort())
    deepEqual(await readFile(await catalog.original(first.id)), originalBytes[0])
    deepEqual(await readFile(await catalog.original(other.id)), originalBytes[2])
    deepEqual(await Promise.all([source, duplicate, edition].map(path => readFile(path))), originalBytes)
  } finally {
    catalog.close()
  }
})

test('reviews manual import matches before attaching, replacing, or keeping an EPUB', async t => {
  const { folder, library } = await workspace(t)
  const batch = join(folder, 'batch')
  await mkdir(batch)
  const first = join(folder, 'first.epub')
  const incoming = join(batch, 'incoming.epub')
  const spare = join(folder, 'spare.epub')
  const updated = join(folder, 'updated.epub')
  for (const [file, text] of [[first, 'first'], [incoming, 'incoming'], [spare, 'spare'], [updated, 'updated']]) {
    await makeEpub(file, {
      title: 'Mill Lane', authors: ['Ada Grove', 'Lea Ash'], extra: { 'EPUB/edition.txt': text },
    })
  }
  const catalog = await Catalog.open(library)
  try {
    const { imported: [original] } = await catalog.importBooks([first])
    const entry = catalog.createBook({
      title: 'MILL  LANE', authors: ['Lea Ash', 'Ada Grove'], additional: { publisher: 'My Press' },
    })
    const unrelated = catalog.createBook({ title: 'Mill Lane', authors: ['Bay Thorn'] })
    const { existing, imported, duplicates: [proposal] } = await catalog.importBooks([first, incoming], true)
    deepEqual(existing.map(book => book.id), [original.id])
    deepEqual(imported, [])
    deepEqual(proposal.candidates.map(({ id, action }) => [id, action]), [[original.id, 'replace'], [entry.id, 'attach']])
    await rejects(catalog.resolveImportDuplicate(proposal.token, 'attach', unrelated.id), /Choose a matching/)
    const applying = catalog.resolveImportDuplicate(proposal.token, 'attach', entry.id)
    await rejects(catalog.resolveImportDuplicate(proposal.token, 'skip'), /already being applied/)
    const attached = await applying
    equal(attached.added, false)
    equal(attached.book.id, entry.id)
    equal(attached.book.additional.publisher, 'My Press')
    const priorPath = await catalog.original(entry.id)
    deepEqual(await readFile(priorPath), await readFile(incoming))

    catalog.moveBookFormatsToTrash(original.id, ['epub'])
    const { duplicates: [replacement] } = await catalog.importBooks([updated], true)
    deepEqual(replacement.candidates.map(({ id, action }) => [id, action]), [[original.id, 'trashed'], [entry.id, 'replace']])
    const replaced = await catalog.resolveImportDuplicate(replacement.token, 'replace', entry.id)
    equal(replaced.added, false)
    equal(replaced.book.additional.publisher, 'My Press')
    equal(replaced.book.title, entry.title)
    deepEqual(await readFile(priorPath), await readFile(incoming))
    deepEqual(await readFile(await catalog.original(entry.id)), await readFile(updated))

    const { duplicates: [stale] } = await catalog.importBooks([spare], true)
    await catalog.replaceBookFile(entry.id, 'epub', updated)
    await rejects(catalog.resolveImportDuplicate(stale.token, 'replace', entry.id), /destination EPUB changed/)
    await copyFile(first, spare)
    await rejects(catalog.resolveImportDuplicate(stale.token, 'keep'), /incoming EPUB changed/)
    equal(await catalog.resolveImportDuplicate(stale.token, 'skip'), null)

    const { duplicates: [folderProposal] } = await catalog.importFolder(batch, true, true)
    equal(folderProposal.name, 'incoming.epub')
    equal((await catalog.resolveImportDuplicate(folderProposal.token, 'keep')).added, true)
    equal(catalog.workspace().bookCount, 4)

    await makeEpub(spare, { title: 'Mill Lane', authors: ['Ada Grove', 'Lea Ash'], extra: { 'EPUB/edition.txt': 'discard' } })
    const { duplicates: [discarded] } = await catalog.importBooks([spare], true)
    catalog.discardImportDuplicates()
    await rejects(catalog.resolveImportDuplicate(discarded.token, 'keep'), /review has expired/)
  } finally {
    catalog.close()
  }
})

for (const version of [1, 2]) {
  test(`rejects v${version} libraries without changing the catalog or managed books`, async t => {
    const { library } = await workspace(t)
    const id = randomUUID()
    const original = join(library, 'books', `${id}.epub`)
    await mkdir(dirname(original), { recursive: true })
    await writeFile(original, 'old edition')
    const path = join(library, 'catalog.sqlite')
    const database = new DatabaseSync(path)
    try {
      database.exec(`
        PRAGMA user_version = ${version};
        CREATE TABLE books (id TEXT PRIMARY KEY);
      `)
      database.prepare('INSERT INTO books VALUES (?)').run(id)
      if (version === 2) database.exec('CREATE TABLE book_fingerprints (book_id TEXT PRIMARY KEY)')
    } finally {
      database.close()
    }
    const before = await readFile(path)
    await rejects(Catalog.open(library), /This library uses an older storage layout\. Back it up and create a new library\./)
    deepEqual(await readFile(path), before)
    equal(await readFile(original, 'utf8'), 'old edition')
    deepEqual((await readdir(library)).sort(), ['books', 'catalog.sqlite'])
  })
}

test('migrates v3 EPUB records and their fingerprints in place', async t => {
  const { library, folder } = await workspace(t)
  const source = join(folder, 'book.epub')
  await makeEpub(source, { title: 'Original Title', authors: ['First Author'] })
  const bytes = await readFile(source)
  const id = randomUUID()
  const marker = bookStoragePath(id, 'Original Title', 'First Author')
  const original = join(library, 'books', ...marker.split('/'))
  await mkdir(dirname(original), { recursive: true })
  await writeFile(original, bytes)
  const database = new DatabaseSync(join(library, 'catalog.sqlite'))
  try {
    database.exec(`
      CREATE TABLE books (
        id TEXT PRIMARY KEY, title TEXT NOT NULL, authors_json TEXT NOT NULL, search_text TEXT NOT NULL,
        imported_at TEXT NOT NULL, cover BLOB, cover_mime TEXT, storage_path TEXT NOT NULL UNIQUE
      ) STRICT;
      CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
      CREATE TABLE pending_books (id TEXT PRIMARY KEY, process_id INTEGER NOT NULL, storage_path TEXT NOT NULL) STRICT;
      CREATE TABLE book_fingerprints (
        book_id TEXT PRIMARY KEY REFERENCES books(id) ON DELETE CASCADE, byte_length INTEGER NOT NULL, sha256 TEXT NOT NULL
      ) STRICT;
      PRAGMA user_version = 3;
    `)
    database.prepare('INSERT INTO books VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(id, 'Edited Title', '["Edited Author"]', 'edited title', '2026-12-01', png, 'image/png', marker)
    database.prepare('INSERT INTO book_fingerprints VALUES (?, ?, ?)')
      .run(id, bytes.length, createHash('sha256').update(bytes).digest('hex'))
  } finally {
    database.close()
  }
  const catalog = await Catalog.open(library)
  try {
    const book = catalog.bookDetails(id)
    deepEqual(summary(book), {
      id, title: 'Edited Title', authors: ['Edited Author'], importedAt: '2026-12-01', hasCover: true, formats: ['epub'],
    })
    equal(book.recordId, 1)
    equal(book.lastModified, book.importedAt)
    deepEqual(book.additional, {})
    deepEqual(book.formatSizes, { epub: bytes.length })
    equal(await catalog.original(id), original)
    deepEqual(await readFile(original), bytes)
    deepEqual(await catalog.importBooks([source]), { imported: [], existing: [summary(book)], failures: [] })
    equal(Buffer.compare(Buffer.from(catalog.cover(id).bytes), png), 0)
  } finally {
    catalog.close()
  }
  const migrated = new DatabaseSync(join(library, 'catalog.sqlite'), { readOnly: true })
  try {
    equal(migrated.prepare('PRAGMA user_version').get().user_version, 11)
  } finally {
    migrated.close()
  }
})

test('upgrades v4 records with a PDF and keeps numeric IDs across database maintenance', async t => {
  const { library, folder } = await workspace(t)
  const pdf = join(folder, 'source.pdf')
  const bytes = Buffer.from('%PDF-1.7\n%%EOF\n')
  await writeFile(pdf, bytes)
  const initial = await Catalog.open(library)
  const book = initial.createBook({ title: 'V4 entry', authors: ['Ada Grove'] })
  await initial.attachBookFile(book.id, pdf)
  initial.setTheme('passalibre.dark')
  const expectedPath = await initial.original(book.id, 'pdf')
  initial.close()

  const fixture = new DatabaseSync(join(library, 'catalog.sqlite'))
  try {
    fixture.exec(`
      DROP INDEX books_title;
      DROP INDEX books_imported_at;
      DROP INDEX books_trash;
      DROP INDEX books_reading_status;
      DROP INDEX books_recent_reading;
      ALTER TABLE books DROP COLUMN reading_status;
      ALTER TABLE books DROP COLUMN last_read_at;
      ALTER TABLE books DROP COLUMN trashed_at;
      DROP INDEX book_formats_content;
      ALTER TABLE book_formats DROP COLUMN trashed_at;
      CREATE INDEX book_formats_content ON book_formats(format, byte_length, sha256);
      ALTER TABLE book_formats DROP COLUMN file_revision;
      ALTER TABLE pending_book_files DROP COLUMN replacement;
      ALTER TABLE pending_books DROP COLUMN format;
      DROP TRIGGER books_assign_record_id;
      DROP TABLE book_record_ids;
      ALTER TABLE books DROP COLUMN metadata_json;
      ALTER TABLE books DROP COLUMN last_modified;
      ALTER TABLE books DROP COLUMN cover_revision;
      CREATE INDEX books_title ON books(title COLLATE NOCASE, id);
      DROP TABLE book_plugin_fields;
      PRAGMA user_version = 4;
    `)
  } finally {
    fixture.close()
  }

  const migrated = await Catalog.open(library)
  let saved
  try {
    const details = migrated.bookDetails(book.id)
    equal(details.recordId, 1)
    equal(details.lastModified, details.importedAt)
    deepEqual(details.formatSizes, { pdf: bytes.length })
    equal(migrated.workspace().themeId, 'passalibre.dark')
    equal(await migrated.original(book.id, 'pdf'), expectedPath)
    deepEqual(await readFile(expectedPath), bytes)
    saved = migrated.editBook(book.id, { title: 'Upgraded entry', authors: [] })
    equal(saved.recordId, details.recordId)
    equal(migrated.createBook({ title: 'New entry', authors: [] }).recordId, 2)
  } finally {
    migrated.close()
  }

  const maintenance = new DatabaseSync(join(library, 'catalog.sqlite'))
  try {
    maintenance.exec('VACUUM')
  } finally {
    maintenance.close()
  }
  const reopened = await Catalog.open(library)
  try {
    deepEqual(reopened.bookDetails(book.id), saved)
  } finally {
    reopened.close()
  }
})

test('persists metadata-only records and attaches EPUB and PDF in the same stable folder', async t => {
  const { library, folder } = await workspace(t)
  const epub = join(folder, 'edition.epub')
  const pdf = join(folder, 'edition.PDF')
  const pdfBytes = Buffer.from('%PDF-1.7\n%%EOF\n')
  await makeEpub(epub, { title: 'File Metadata' })
  await writeFile(pdf, pdfBytes)
  const epubBytes = await readFile(epub)
  const first = await Catalog.open(library)
  let book
  try {
    equal(first.workspace().bookCount, 0)
    deepEqual(first.bookPage('shelf', 0).books, [])
    book = first.createBook({ title: ' Shelf Title ', authors: [' Ada Grove '] })
    deepEqual(book.formats, [])
    deepEqual(first.bookPage('shelf', 0).books, [summary(book)])
    equal(first.workspace().bookCount, 1)
    await rejects(first.original(book.id), /does not have/)
  } finally {
    first.close()
  }

  const catalog = await Catalog.open(library)
  try {
    deepEqual(catalog.bookDetails(book.id), book)
    const renamed = catalog.editBook(book.id, { title: 'Renamed Shelf', authors: ['Another Author'] })
    const withPdf = await catalog.attachBookFile(book.id, pdf)
    deepEqual(summary(withPdf), { ...summary(renamed), formats: ['pdf'] })
    deepEqual(withPdf.formatSizes, { pdf: pdfBytes.length })
    const pdfPath = await catalog.original(book.id)
    equal(pdfPath, join(library, 'books', 'Ada Grove', `Shelf Title [${book.id}]`, 'book.pdf'))
    deepEqual(await readFile(pdfPath), pdfBytes)
    await rejects(catalog.original(book.id, 'epub'), /does not have/)
    await rejects(catalog.original(book.id, '../pdf'), /Unsupported/)
    await rejects(catalog.attachBookFile(book.id, pdf), /already has a PDF/)
    const both = await catalog.attachBookFile(book.id, epub)
    deepEqual(summary(both), { ...summary(renamed), formats: ['epub', 'pdf'], hasCover: true, coverRevision: 1 })
    deepEqual(both.formatSizes, { epub: epubBytes.length, pdf: pdfBytes.length })
    const epubPath = await catalog.original(book.id)
    equal(epubPath, join(dirname(pdfPath), 'book.epub'))
    equal(await catalog.original(book.id, 'pdf'), pdfPath)
    deepEqual(await readFile(epubPath), epubBytes)
    deepEqual(await readFile(epub), epubBytes)
    deepEqual(await readFile(pdf), pdfBytes)
    deepEqual(await catalog.importBooks([epub]), { imported: [], existing: [summary(both)], failures: [] })
    if (process.platform !== 'win32') {
      await rm(pdfPath)
      await symlink(pdf, pdfPath, 'file')
      await rejects(catalog.original(book.id, 'pdf'), /unavailable/)
    }
  } finally {
    catalog.close()
  }
})

test('rejects invalid attachments and preserves unrelated files at managed destinations', async t => {
  const { library, folder } = await workspace(t)
  const invalidPdf = join(folder, 'invalid.pdf')
  const invalidEpub = join(folder, 'invalid.epub')
  const validPdf = join(folder, 'valid.pdf')
  const unsupported = join(folder, 'valid.exe')
  await Promise.all([
    writeFile(invalidPdf, 'invalid'),
    writeFile(invalidEpub, 'not a zip file'),
    writeFile(validPdf, '%PDF-1.7\n%%EOF'),
    writeFile(unsupported, '%PDF-1.7\n%%EOF'),
  ])
  const catalog = await Catalog.open(library)
  try {
    const book = catalog.createBook({ title: 'Book', authors: [] })
    await rejects(catalog.attachBookFile(book.id, invalidPdf), /valid PDF header/)
    await rejects(catalog.attachBookFile(book.id, invalidEpub))
    await rejects(catalog.attachBookFile(book.id, unsupported), /Select an EPUB or PDF/)
    const blocked = join(library, 'books', 'Unknown Author', `Book [${book.id}]`, 'book.pdf')
    await mkdir(dirname(blocked), { recursive: true })
    await writeFile(blocked, 'unrelated PDF')
    await rejects(catalog.attachBookFile(book.id, validPdf), /already contains/)
    equal(await readFile(blocked, 'utf8'), 'unrelated PDF')
    deepEqual(catalog.bookDetails(book.id), book)
    deepEqual(await readdir(join(library, 'books')), ['Unknown Author'])
    await rm(blocked)

    const results = await Promise.allSettled(Array.from({ length: 2 }, () => catalog.attachBookFile(book.id, validPdf)))
    equal(results.filter(result => result.status === 'fulfilled').length, 1)
    const rejected = results.find(result => result.status === 'rejected')
    match(rejected.reason.message, /already has a PDF/)
    deepEqual(catalog.bookDetails(book.id).formats, ['pdf'])
  } finally {
    catalog.close()
  }
})

test('upgrades a v5 attachment journal and removes only unindexed attachment links', async t => {
  const { library, folder } = await workspace(t)
  const pdf = join(folder, 'edition.pdf')
  await writeFile(pdf, '%PDF-1.7\n%%EOF')
  const first = await Catalog.open(library)
  const interrupted = first.createBook({ title: 'Interrupted', authors: ['Author'] })
  const unrelated = first.createBook({ title: 'Unrelated', authors: ['Author'] })
  const indexed = first.createBook({ title: 'Indexed', authors: ['Author'] })
  await first.attachBookFile(indexed.id, pdf)
  first.close()
  const books = join(library, 'books')
  const stopped = spawnSync(process.execPath, ['-e', ''])
  equal(stopped.status, 0)
  const database = new DatabaseSync(join(library, 'catalog.sqlite'))
  const paths = new Map()
  try {
    database.exec(`
      DROP INDEX books_title;
      DROP INDEX books_imported_at;
      DROP INDEX books_trash;
      DROP INDEX books_reading_status;
      DROP INDEX books_recent_reading;
      ALTER TABLE books DROP COLUMN reading_status;
      ALTER TABLE books DROP COLUMN last_read_at;
      ALTER TABLE books DROP COLUMN trashed_at;
      DROP INDEX book_formats_content;
      ALTER TABLE book_formats DROP COLUMN trashed_at;
      CREATE INDEX book_formats_content ON book_formats(format, byte_length, sha256);
      ALTER TABLE book_formats DROP COLUMN file_revision;
      ALTER TABLE pending_book_files DROP COLUMN replacement;
      ALTER TABLE pending_books DROP COLUMN format;
      DROP TABLE book_plugin_fields;
      PRAGMA user_version = 5;
    `)
    const insert = database.prepare('INSERT INTO pending_book_files (stage_id, process_id, book_id, format, storage_path) VALUES (?, ?, ?, ?, ?)')
    for (const book of [interrupted, unrelated, indexed]) {
      const stageId = randomUUID()
      const marker = bookStoragePath(book.id, book.title, book.authors[0])
      const staged = join(books, `${stageId}.${stopped.pid}.pending`)
      const final = join(books, ...marker.split('/').slice(0, -1), 'book.pdf')
      paths.set(book.id, { final, staged })
      await mkdir(dirname(final), { recursive: true })
      if (book === indexed) {
        await link(final, staged)
      } else {
        await writeFile(staged, 'unindexed bytes')
        if (book === interrupted) await link(staged, final)
        else await writeFile(final, 'unrelated bytes')
      }
      insert.run(stageId, stopped.pid, book.id, 'pdf', marker)
    }
  } finally {
    database.close()
  }
  const catalog = await Catalog.open(library)
  try {
    for (const { staged } of paths.values()) await rejects(readFile(staged), { code: 'ENOENT' })
    await rejects(readFile(paths.get(interrupted.id).final), { code: 'ENOENT' })
    equal(await readFile(paths.get(unrelated.id).final, 'utf8'), 'unrelated bytes')
    deepEqual(await readFile(await catalog.original(indexed.id)), await readFile(pdf))
    deepEqual((await catalog.attachBookFile(interrupted.id, pdf)).formats, ['pdf'])
  } finally {
    catalog.close()
  }
})

test('replaces EPUB and PDF independently while retaining prior files and catalog metadata', async t => {
  const { library, folder } = await workspace(t)
  const oldEpub = join(folder, 'first.epub')
  const newEpub = join(folder, 'second.EPUB')
  const oldPdf = join(folder, 'first.pdf')
  const newPdf = join(folder, 'second.pdf')
  const broken = join(folder, 'broken.epub')
  await makeEpub(oldEpub, { title: 'First edition' })
  await makeEpub(newEpub, { title: 'Second edition', authors: ['Another Writer'] })
  await writeFile(oldPdf, '%PDF-1.4\n%%EOF')
  await writeFile(newPdf, '%PDF-1.7\nA replacement file\n%%EOF')
  await writeFile(broken, 'Not an EPUB')
  const catalog = await Catalog.open(library)
  let saved
  try {
    const { imported: [book] } = await catalog.importBooks([oldEpub])
    await rejects(catalog.replaceBookFile(book.id, 'pdf', newPdf), /does not have a PDF/)
    await catalog.attachBookFile(book.id, oldPdf)
    const before = catalog.editBook(book.id, { title: 'My edition', authors: ['Ada Grove'], additional: { series: 'Shelf' } })
    const oldPaths = { epub: await catalog.original(book.id), pdf: await catalog.original(book.id, 'pdf') }
    await rejects(catalog.replaceBookFile(book.id, 'epub', newPdf), /replacement EPUB/)
    await rejects(catalog.replaceBookFile(book.id, 'epub', broken))
    deepEqual(catalog.bookDetails(book.id), before)
    equal(await catalog.original(book.id), oldPaths.epub)

    const afterEpub = await catalog.replaceBookFile(book.id, 'epub', newEpub)
    const epubPath = await catalog.original(book.id)
    equal(dirname(epubPath), dirname(oldPaths.epub))
    match(basename(epubPath), /^book\.[a-f0-9-]{36}\.epub$/)
    equal(await catalog.original(book.id, 'pdf'), oldPaths.pdf)
    deepEqual(await readFile(epubPath), await readFile(newEpub))
    equal(afterEpub.formatSizes.epub, (await readFile(newEpub)).length)
    saved = await catalog.replaceBookFile(book.id, 'pdf', newPdf)
    const pdfPath = await catalog.original(book.id, 'pdf')
    equal(dirname(pdfPath), dirname(oldPaths.pdf))
    deepEqual(await readFile(pdfPath), await readFile(newPdf))
    deepEqual(await readFile(oldPaths.epub), await readFile(oldEpub))
    deepEqual(await readFile(oldPaths.pdf), await readFile(oldPdf))
    deepEqual(Buffer.from(catalog.cover(book.id).bytes), png)
    deepEqual(saved, { ...before, lastModified: saved.lastModified, formatSizes: {
      epub: (await readFile(newEpub)).length, pdf: (await readFile(newPdf)).length,
    } })
    ok(saved.lastModified >= before.lastModified)
    deepEqual((await catalog.importBooks([newEpub])).existing, [summary(saved)])
    const reimport = await catalog.importBooks([oldEpub])
    equal(reimport.imported.length, 1)
    ok(reimport.imported[0].id !== book.id)
  } finally {
    catalog.close()
  }
  const reopened = await Catalog.open(library)
  try {
    deepEqual(reopened.bookDetails(saved.id), saved)
    deepEqual(await readFile(await reopened.original(saved.id)), await readFile(newEpub))
    deepEqual(await readFile(await reopened.original(saved.id, 'pdf')), await readFile(newPdf))
  } finally {
    reopened.close()
  }
})

test('rejects a concurrent replacement of the same active revision', async t => {
  const { library, folder } = await workspace(t)
  const initial = join(folder, 'initial.pdf')
  const first = join(folder, 'first.pdf')
  const second = join(folder, 'second.pdf')
  await Promise.all([initial, first, second].map(path => writeFile(path, `%PDF-1.4\n${basename(path)}\n%%EOF`)))
  const catalog = await Catalog.open(library)
  const other = await Catalog.open(library)
  try {
    const book = catalog.createBook({ title: 'PDF', authors: [] })
    await catalog.attachBookFile(book.id, initial)
    const original = await catalog.original(book.id, 'pdf')
    const results = await Promise.allSettled([
      catalog.replaceBookFile(book.id, 'pdf', first), other.replaceBookFile(book.id, 'pdf', second),
    ])
    equal(results.filter(result => result.status === 'fulfilled').length, 1)
    match(results.find(result => result.status === 'rejected').reason.message, /file has changed/)
    const active = await other.original(book.id, 'pdf')
    const winner = results[0].status === 'fulfilled' ? first : second
    deepEqual(await readFile(active), await readFile(winner))
    deepEqual(await readFile(original), await readFile(initial))
    deepEqual((await readdir(dirname(original))).sort(), [basename(original), basename(active)].sort())
    deepEqual(await readdir(join(library, 'books')), ['Unknown Author'])
  } finally {
    other.close()
    catalog.close()
  }
})

test('deduplication retries when an EPUB is replaced during file verification', async t => {
  const { library, folder } = await workspace(t)
  const first = join(folder, 'first.epub')
  const second = join(folder, 'second.epub')
  await makeEpub(first, { title: 'First edition' })
  await makeEpub(second, { title: 'Second edition' })
  const catalog = await Catalog.open(library)
  const other = await Catalog.open(library)
  try {
    const { imported: [book] } = await catalog.importBooks([first])
    const readOriginal = catalog.original.bind(catalog)
    catalog.original = async (id, format) => {
      const previous = await readOriginal(id, format)
      await other.replaceBookFile(id, 'epub', second)
      return previous
    }
    const result = await catalog.importBooks([first])
    deepEqual(result.existing, [])
    deepEqual(result.failures, [])
    equal(result.imported.length, 1)
    ok(result.imported[0].id !== book.id)
  } finally {
    other.close()
    catalog.close()
  }
})

test('recovers interrupted replacement links and preserves the active revision and unrelated bytes', async t => {
  const { library, folder } = await workspace(t)
  const pdf = join(folder, 'edition.pdf')
  const next = join(folder, 'next.pdf')
  await writeFile(pdf, '%PDF-1.4\nOriginal\n%%EOF')
  await writeFile(next, '%PDF-1.5\nNext\n%%EOF')
  const initial = await Catalog.open(library)
  const book = initial.createBook({ title: 'On the shelf', authors: ['Author'] })
  await initial.attachBookFile(book.id, pdf)
  const original = await initial.original(book.id, 'pdf')
  await initial.replaceBookFile(book.id, 'pdf', next)
  const active = await initial.original(book.id, 'pdf')
  initial.close()
  const stopped = spawnSync(process.execPath, ['-e', ''])
  equal(stopped.status, 0)
  const books = join(library, 'books')
  const storagePath = bookStoragePath(book.id, book.title, book.authors[0])
  const database = new DatabaseSync(join(library, 'catalog.sqlite'))
  const abandoned = new Map()
  try {
    const journal = database.prepare(`
      INSERT INTO pending_book_files (stage_id, process_id, book_id, format, storage_path, replacement)
      VALUES (?, ?, ?, 'pdf', ?, 1)
    `)
    for (const state of ['staged', 'linked', 'unrelated', 'active']) {
      const revision = state === 'active' ? basename(active).split('.')[1] : randomUUID()
      const staged = join(books, `${revision}.${stopped.pid}.pending`)
      const candidate = join(dirname(active), `book.${revision}.pdf`)
      abandoned.set(state, { staged, candidate })
      if (state === 'active') await link(active, staged)
      else await writeFile(staged, 'Pending bytes')
      if (state === 'linked') await link(staged, candidate)
      if (state === 'unrelated') await writeFile(candidate, 'Unrelated bytes')
      journal.run(revision, stopped.pid, book.id, storagePath)
    }
  } finally {
    database.close()
  }
  const reopened = await Catalog.open(library)
  try {
    for (const { staged } of abandoned.values()) await rejects(readFile(staged), { code: 'ENOENT' })
    for (const state of ['staged', 'linked']) await rejects(readFile(abandoned.get(state).candidate), { code: 'ENOENT' })
    equal(await readFile(abandoned.get('unrelated').candidate, 'utf8'), 'Unrelated bytes')
    deepEqual(await readFile(original), await readFile(pdf))
    equal(await reopened.original(book.id, 'pdf'), active)
    deepEqual(await readFile(active), await readFile(next))
  } finally {
    reopened.close()
  }
})

test('trashes and restores complete records without changing files, formats, covers, or metadata', async t => {
  const { library, folder } = await workspace(t)
  const epub = join(folder, 'edition.epub')
  const revised = join(folder, 'revised.epub')
  const pdf = join(folder, 'edition.pdf')
  await makeEpub(epub)
  await makeEpub(revised, { title: 'Revised ebook' })
  await writeFile(pdf, '%PDF-1.7\nAttachment\n%%EOF')
  const catalog = await Catalog.open(library)
  let book, empty, oldPath, activePath, pdfPath
  try {
    const { imported: [initial] } = await catalog.importBooks([epub])
    oldPath = await catalog.original(initial.id)
    await catalog.attachBookFile(initial.id, pdf)
    await catalog.replaceBookFile(initial.id, 'epub', revised)
    activePath = await catalog.original(initial.id)
    pdfPath = await catalog.original(initial.id, 'pdf')
    book = catalog.editBook(initial.id, { title: 'Book on my shelf', authors: ['Ada Grove'], additional: { tags: ['Shelf'] } })
    empty = catalog.createBook({ title: 'A placeholder', authors: [] })
    equal(catalog.workspace().bookCount, 2)
    equal(catalog.bookPage('shelf', 0).total, 1)
    throws(() => catalog.moveBooksToTrash([book.id, '../unsafe']), /Invalid book ID/)
    ok(catalog.bookDetails(book.id))
    deepEqual(catalog.moveBooksToTrash([book.id, empty.id, book.id]), { changed: 2, bookCount: 0 })
    deepEqual(catalog.moveBooksToTrash([book.id]), { changed: 0, bookCount: 0 })
    deepEqual(catalog.bookPage('shelf', 0), { total: 0, books: [] })
    deepEqual(catalog.books(''), [])
    equal(catalog.bookDetails(book.id), null)
    equal(catalog.trashPage(0).total, 2)
    deepEqual(catalog.trashPage(0).books.map(({ id }) => id), [book.id, empty.id].sort())
    await rejects(catalog.original(book.id), /no longer in the library/)
    await rejects(catalog.replaceBookFile(book.id, 'epub', epub), /no longer in the library/)
    await rejects(catalog.attachBookFile(empty.id, pdf), /no longer in the library/)
    await rejects(catalog.setBookCover(book.id, null), /no longer in the library/)
    throws(() => catalog.editBook(book.id, { title: 'Unexpected edit', authors: [] }), /no longer in the library/)
    deepEqual(Buffer.from(catalog.cover(book.id).bytes), png)
    deepEqual(await readFile(oldPath), await readFile(epub))
    deepEqual(await readFile(activePath), await readFile(revised))
    deepEqual(await readFile(pdfPath), await readFile(pdf))
  } finally {
    catalog.close()
  }

  const reopened = await Catalog.open(library)
  try {
    equal(reopened.workspace().bookCount, 0)
    deepEqual(reopened.restoreBooks([empty.id, book.id]), { changed: 2, bookCount: 2 })
    deepEqual(reopened.restoreBooks([book.id]), { changed: 0, bookCount: 2 })
    deepEqual(reopened.bookDetails(book.id), book)
    deepEqual(reopened.bookDetails(empty.id), empty)
    deepEqual(reopened.bookPage('shelf', 0), { total: 1, books: [summary(book)] })
    deepEqual(reopened.trashPage(0), { total: 0, books: [] })
    equal(await reopened.original(book.id), activePath)
    equal(await reopened.original(book.id, 'pdf'), pdfPath)
  } finally {
    reopened.close()
  }
})

test('trashes and restores format subsets atomically across restarts while preserving revisions and bytes', async t => {
  const { library, folder } = await workspace(t)
  const epub = join(folder, 'original.epub')
  const revised = join(folder, 'revised.epub')
  const pdf = join(folder, 'edition.pdf')
  const pdfBytes = Buffer.from('%PDF-1.7\nAttachment\n%%EOF')
  await makeEpub(epub)
  await makeEpub(revised, { title: 'Revised ebook' })
  await writeFile(pdf, pdfBytes)
  const catalog = await Catalog.open(library)
  let book, empty, activePath, pdfPath
  try {
    const { imported: [initial] } = await catalog.importBooks([epub])
    empty = catalog.createBook({ title: 'A placeholder', authors: [] })
    await catalog.attachBookFile(initial.id, pdf)
    book = await catalog.replaceBookFile(initial.id, 'epub', revised)
    activePath = await catalog.original(book.id, 'epub')
    pdfPath = await catalog.original(book.id, 'pdf')
    throws(() => catalog.moveBookFormatsToTrash(empty.id, ['pdf']), /no active PDF/)
    throws(() => catalog.moveBookFormatsToTrash(book.id, []))
    const partial = catalog.moveBookFormatsToTrash(book.id, ['epub'])
    deepEqual(partial.formats, ['pdf'])
    deepEqual(partial.trashedFormats, ['epub'])
    deepEqual(partial.formatSizes, { pdf: pdfBytes.length })
    deepEqual(catalog.bookPage('', 0).books.find(row => row.id === book.id), summary(partial))
    equal(await catalog.original(book.id), pdfPath)
    await rejects(catalog.original(book.id, 'epub'), /does not have/)
    await rejects(catalog.attachBookFile(book.id, epub), /Restore the EPUB file/)
    await rejects(catalog.replaceBookFile(book.id, 'epub', epub), /Restore the EPUB file/)
    throws(() => catalog.moveBookFormatsToTrash(book.id, ['pdf', 'epub']), /no active EPUB/)
    throws(() => catalog.restoreBookFormats(book.id, ['epub', 'pdf']), /no PDF file in Trash/)
    deepEqual(catalog.bookDetails(book.id), partial)
    catalog.moveBooksToTrash([book.id])
    throws(() => catalog.restoreBookFormats(book.id, ['epub']), /no longer in the library/)
    throws(() => catalog.moveBookFormatsToTrash(book.id, ['pdf']), /no longer in the library/)
    catalog.restoreBooks([book.id])
    deepEqual(catalog.bookDetails(book.id), partial)
    const trashBoth = catalog.moveBookFormatsToTrash(book.id, ['pdf'])
    deepEqual(trashBoth.formats, [])
    deepEqual(trashBoth.trashedFormats, ['epub', 'pdf'])
    deepEqual(trashBoth.formatSizes, {})
    equal(catalog.workspace().bookCount, 2)
    await rejects(catalog.original(book.id), /does not have/)
    deepEqual(await readFile(activePath), await readFile(revised))
    deepEqual(await readFile(pdfPath), pdfBytes)
  } finally {
    catalog.close()
  }

  const reopened = await Catalog.open(library)
  try {
    deepEqual(reopened.bookDetails(book.id).trashedFormats, ['epub', 'pdf'])
    equal(reopened.bookDetails(empty.id).trashedFormats, undefined)
    deepEqual(await readFile(activePath), await readFile(revised))
    deepEqual(await readFile(pdfPath), pdfBytes)
    const restored = reopened.restoreBookFormats(book.id, ['pdf', 'epub'])
    deepEqual({ ...restored, lastModified: book.lastModified }, book)
    equal(await reopened.original(book.id), activePath)
    equal(await reopened.original(book.id, 'pdf'), pdfPath)
    equal(reopened.trashPage(0).total, 0)
  } finally {
    reopened.close()
  }
})

test('deduplication ignores EPUBs in format trash, including a format moved while its bytes are checked', async t => {
  const { library, folder } = await workspace(t)
  const epub = join(folder, 'edition.epub')
  await makeEpub(epub)
  const catalog = await Catalog.open(library)
  try {
    const { imported: [first] } = await catalog.importBooks([epub])
    const readOriginal = catalog.original.bind(catalog)
    catalog.original = async (id, format) => {
      const path = await readOriginal(id, format)
      catalog.moveBookFormatsToTrash(id, ['epub'])
      return path
    }
    const duringTrash = await catalog.importBooks([epub])
    deepEqual(duringTrash.existing, [])
    deepEqual(duringTrash.failures, [])
    const [second] = duringTrash.imported
    ok(first.id !== second.id)
    catalog.original = readOriginal
    catalog.moveBookFormatsToTrash(second.id, ['epub'])
    const bothTrashed = await catalog.importBooks([epub])
    deepEqual(bothTrashed.existing, [])
    deepEqual(bothTrashed.failures, [])
    equal(bothTrashed.imported.length, 1)
    catalog.restoreBookFormats(first.id, ['epub'])
    deepEqual(await readFile(await catalog.original(first.id)), await readFile(epub))
  } finally {
    catalog.close()
  }
})

test('paginates trash and restores a page while preserving existing active records', async t => {
  const { library } = await workspace(t)
  const catalog = await Catalog.open(library)
  try {
    const books = Array.from({ length: bookPageSize + 1 }, (_, index) =>
      catalog.createBook({ title: `Shelf ${index}`, authors: [] }))
    const ids = books.map(({ id }) => id).sort()
    const active = catalog.createBook({ title: 'Still on shelf', authors: [] })
    deepEqual(catalog.moveBooksToTrash(ids), { changed: ids.length, bookCount: 1 })
    deepEqual(catalog.trashPage(0).books.map(({ id }) => id), ids.slice(0, bookPageSize))
    deepEqual(catalog.trashPage(bookPageSize), { total: ids.length, books: [summary(books.find(book => book.id === ids.at(-1)))] })
    throws(() => catalog.trashPage(-1), /Invalid book page offset/)
    deepEqual(catalog.restoreBooks(ids.slice(0, bookPageSize)), { changed: bookPageSize, bookCount: bookPageSize + 1 })
    equal(catalog.trashPage(0).total, 1)
    ok(catalog.bookDetails(active.id))
  } finally {
    catalog.close()
  }
})

test('reimport during trash creates an active entry and later restore preserves both IDs', async t => {
  const { library, folder } = await workspace(t)
  const path = join(folder, 'book.epub')
  await makeEpub(path)
  const catalog = await Catalog.open(library)
  try {
    const { imported: [first] } = await catalog.importBooks([path])
    const readOriginal = catalog.original.bind(catalog)
    catalog.original = async (id, format) => {
      const original = await readOriginal(id, format)
      catalog.moveBooksToTrash([id])
      return original
    }
    const result = await catalog.importBooks([path])
    deepEqual(result.existing, [])
    deepEqual(result.failures, [])
    equal(result.imported.length, 1)
    const second = result.imported[0]
    ok(first.id !== second.id)
    deepEqual(catalog.restoreBooks([first.id]), { changed: 1, bookCount: 2 })
    deepEqual(catalog.books('').map(({ id }) => id).sort(), [first.id, second.id].sort())
  } finally {
    catalog.close()
  }
})

test('uses portable metadata labels without changing catalog display metadata', async t => {
  const { folder, library } = await workspace(t)
  const source = join(folder, 'book.epub')
  const title = 'Café / \\ : ? * &quot; &lt; &gt; | ... '
  await makeEpub(source, { title, authors: ['NUL.txt', 'Second Author'] })
  const catalog = await Catalog.open(library)
  try {
    const { imported: [book], failures } = await catalog.importBooks([source])
    deepEqual(failures, [])
    equal(book.title, 'Café / \\ : ? * " < > | ...')
    deepEqual(book.authors, ['NUL.txt', 'Second Author'])
    equal((await catalog.original(book.id)).normalize('NFC'), join(library, 'books', '_NUL.txt', `Café _ _ _ _ _ _ _ _ _ [${book.id}]`, 'book.epub'))
    const [authorLabel, titleLabel, filename] = bookStoragePath(book.id, '🍃'.repeat(100), 'é'.repeat(100)).split('/')
    equal(authorLabel, 'é'.repeat(32))
    equal(titleLabel, `${'🍃'.repeat(16)} [${book.id}]`)
    equal(filename, 'book.epub')
    equal(bookStoragePath(book.id, '..', '.'), `Unknown Author/Untitled [${book.id}]/book.epub`)
    equal(bookStoragePath(book.id, 'LPT²', 'a\u0000b'), `a_b/_LPT² [${book.id}]/book.epub`)
  } finally {
    catalog.close()
  }
})

test('rejects symlinked storage folders and unsafe stored paths', async t => {
  const { folder, library } = await workspace(t)
  const source = join(folder, 'book.epub')
  const elsewhere = join(folder, 'elsewhere')
  const author = join(library, 'books', 'Symlink Author')
  await makeEpub(source, { title: 'Book', authors: ['Symlink Author'] })
  await mkdir(elsewhere)
  const catalog = await Catalog.open(library)
  try {
    await symlink(elsewhere, author, 'junction')
    const blocked = await catalog.importBooks([source])
    equal(blocked.failures.length, 1)
    deepEqual(await readdir(elsewhere), [])
    await rm(author)
    const { imported: [book] } = await catalog.importBooks([source])
    const original = await catalog.original(book.id)
    await rename(author, join(elsewhere, 'saved'))
    await symlink(join(elsewhere, 'saved'), author, 'junction')
    await rejects(catalog.original(book.id))
    await rm(author)
    await rename(join(elsewhere, 'saved'), author)
    equal(await catalog.original(book.id), original)
    const database = new DatabaseSync(join(library, 'catalog.sqlite'))
    try {
      database.prepare('UPDATE books SET storage_path = ? WHERE id = ?').run(`../Book [${book.id}]/book.epub`, book.id)
    } finally {
      database.close()
    }
    await rejects(catalog.original(book.id), /Invalid managed EPUB path/)
  } finally {
    catalog.close()
  }
})

test('preserves book folders that predate a fresh catalog', async t => {
  const { library } = await workspace(t)
  const original = join(library, 'books', ...bookStoragePath(randomUUID(), 'Existing Book', 'Author').split('/'))
  await mkdir(dirname(original), { recursive: true })
  await writeFile(original, 'existing original')
  const catalog = await Catalog.open(library)
  try {
    equal(await readFile(original, 'utf8'), 'existing original')
    equal(catalog.workspace().bookCount, 0)
  } finally {
    catalog.close()
  }
})

test('coalesces concurrent exact imports into one managed book', async t => {
  const { folder, library } = await workspace(t)
  const source = join(folder, 'book.epub')
  await makeEpub(source)
  const catalog = await Catalog.open(library)
  const secondCatalog = await Catalog.open(library)
  try {
    const results = await Promise.all([catalog, secondCatalog, catalog, secondCatalog].map(instance => instance.importBooks([source])))
    const imported = results.flatMap(result => result.imported)
    equal(imported.length, 1)
    deepEqual(results.flatMap(result => result.existing), Array(3).fill(imported[0]))
    deepEqual(results.flatMap(result => result.failures), [])
    const book = imported[0]
    const [author, title] = bookStoragePath(book.id, book.title, book.authors[0]).split('/')
    deepEqual(await readdir(join(library, 'books')), [author])
    deepEqual(await readdir(join(library, 'books', author)), [title])
  } finally {
    secondCatalog.close()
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
    const author = result.imported[0].authors[0] ?? 'Unknown Author'
    equal((await readdir(join(library, 'books', author))).length, 4)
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
  await rejects(readdir(extensions), { code: 'ENOENT' })
  await mkdir(extensions)
  const books = join(library, 'books')
  const pending = '02345678-1234-4abc-a123-123456789abc.pending'
  const livePending = `02345678-1234-4abc-a123-123456789abc.${process.pid}.pending`
  const abandonedId = randomUUID()
  const abandonedPath = bookStoragePath(abandonedId, 'Left Behind', 'Author')
  const orphan = join(books, ...abandonedPath.split('/')).replace(/\.epub$/, '.pdf')
  const interruptedId = randomUUID()
  const interruptedPath = bookStoragePath(interruptedId, 'Interrupted', 'Author')
  const interrupted = join(books, ...interruptedPath.split('/'))
  const note = join(dirname(interrupted), 'notes.txt')
  const emptyId = randomUUID()
  const emptyPath = bookStoragePath(emptyId, 'Empty', 'Author')
  const empty = dirname(join(books, ...emptyPath.split('/')))
  const untracked = join(books, ...bookStoragePath(randomUUID(), 'Untracked', 'Author').split('/'))
  const stopped = spawnSync(process.execPath, ['-e', ''])
  equal(stopped.status, 0)
  const newPending = `${abandonedId}.${stopped.pid}.pending`
  const database = new DatabaseSync(join(library, 'catalog.sqlite'))
  try {
    const insert = database.prepare('INSERT INTO pending_books (id, process_id, storage_path) VALUES (?, ?, ?)')
    database.prepare("INSERT INTO pending_books (id, process_id, storage_path, format) VALUES (?, ?, ?, 'pdf')")
      .run(abandonedId, stopped.pid, abandonedPath)
    insert.run(interruptedId, stopped.pid, interruptedPath)
    insert.run(emptyId, stopped.pid, emptyPath)
  } finally {
    database.close()
  }
  await mkdir(dirname(untracked), { recursive: true })
  await Promise.all([mkdir(dirname(orphan), { recursive: true }), mkdir(dirname(interrupted), { recursive: true }), mkdir(empty, { recursive: true })])
  await Promise.all([
    writeFile(join(extensions, 'theme.json'), JSON.stringify({
      id: 'tests.paper', name: 'Test Paper', apiVersion: 1, kind: 'theme', appearance: 'light', accent: '#9a4e25',
    })),
    copyFile(join(__dirname, '../examples/plugins/clear-search.json'), join(extensions, 'command.json')),
    writeFile(join(extensions, 'broken.json'), '{'),
    writeFile(join(extensions, 'incompatible.json'), JSON.stringify({ apiVersion: 2 })),
    writeFile(join(books, pending), 'partial copy'),
    writeFile(join(books, livePending), 'another import'),
    writeFile(join(books, newPending), 'another interrupted import'),
    writeFile(untracked, 'untracked original'),
    writeFile(orphan, 'uncommitted copy'),
    writeFile(interrupted, 'uncommitted copy'),
    writeFile(note, 'unrelated note'),
    writeFile(join(books, 'user-file.epub'), 'not managed'),
  ])
  const catalog = await Catalog.open(library)
  try {
    const state = catalog.workspace()
    ok(state.themes.some(theme => theme.id === 'tests.paper'))
    deepEqual(state.commands.map(command => command.id), ['examples.clear-search'])
    equal(state.extensionErrors.length, 2)
    deepEqual((await readdir(books)).sort(), [pending, livePending, 'Author', 'user-file.epub'].sort())
    deepEqual((await readdir(join(books, 'Author'))).sort(), [basename(dirname(interrupted)), basename(dirname(untracked))].sort())
    equal(await readFile(untracked, 'utf8'), 'untracked original')
    deepEqual(await readdir(dirname(interrupted)), ['notes.txt'])
    equal(await readFile(note, 'utf8'), 'unrelated note')
    catalog.setTheme('tests.paper')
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
  await mkdir(extensions)
  const example = {
    id: 'tests.shelf', name: 'Test Shelf', apiVersion: 1,
    contributions: [
      { id: 'theme', name: 'Test Shelf', kind: 'theme', appearance: 'dark', accent: '#e3b780',
        colors: { bg: '#211c19' }, stylesheet: 'shelf.css', assets: ['paper.png'] },
      { id: 'search', name: 'Focus library search', kind: 'command', action: 'focus-search' },
    ],
  }
  const assets = join(extensions, example.id)
  await mkdir(assets)
  const invalid = {
    ...example, id: 'examples.invalid-palette',
    contributions: [
      example.contributions[1],
      { ...example.contributions[0], colors: { bg: 'url(https://example.invalid/background)' } },
    ],
  }
  await Promise.all([
    writeFile(join(extensions, 'shelf.json'), JSON.stringify(example)),
    writeFile(join(assets, 'shelf.css'), '.sidebar { background-image: url("paper.png"); }'),
    writeFile(join(assets, 'paper.png'), png),
    writeFile(join(extensions, 'duplicate.json'), JSON.stringify({
      ...example, id: 'examples.duplicate',
      contributions: [example.contributions[1], example.contributions[1]],
    })),
    writeFile(join(extensions, 'invalid.json'), JSON.stringify(invalid)),
  ])
  const catalog = await Catalog.open(library)
  try {
    const state = catalog.workspace()
    const theme = state.themes.find(theme => theme.id === 'tests.shelf.theme')
    equal(theme.colors.bg, '#211c19')
    equal(theme.hasStylesheet, true)
    const style = await catalog.themeResource(theme.id)
    equal(style.mime, 'text/css; charset=utf-8')
    const rules = Buffer.from(style.bytes).toString()
    match(rules, /\[data-theme-id="tests\.shelf\.theme"\] \.sidebar/)
    ok(rules.includes('passalibre-theme://theme/tests.shelf.theme/assets/paper.png'))
    const paper = await catalog.themeResource(theme.id, 'paper.png')
    equal(paper.mime, 'image/png')
    deepEqual(Buffer.from(paper.bytes), png)
    equal(await catalog.themeResource(theme.id, '../paper.png'), null)
    equal(await catalog.themeResource('passalibre.light'), null)
    deepEqual(state.commands.map(command => command.id), ['tests.shelf.search'])
    equal(state.extensionErrors.length, 2)
    match(state.extensionErrors[0], /Duplicate extension ID/)
    match(state.extensionErrors[1], /Invalid theme color token/)
    catalog.setTheme(theme.id)
  } finally {
    catalog.close()
  }

  const reopened = await Catalog.open(library)
  try {
    equal(reopened.workspace().themeId, 'tests.shelf.theme')
  } finally {
    reopened.close()
  }
})

test('registers manually copied themes and reports duplicates when an official theme is enabled', async t => {
  const { library } = await workspace(t)
  const extensions = join(library, 'extensions')
  const lampSource = join(__dirname, '../resources/official-plugins/lamp-lit-library')
  const copperSource = join(__dirname, '../resources/official-plugins/copper-paper')
  const lampAssets = join(extensions, 'examples.lamp-lit')
  await mkdir(lampAssets, { recursive: true })
  const [manifest, css, image] = await Promise.all([
    readFile(join(lampSource, 'manifest.json'), 'utf8'),
    readFile(join(lampSource, 'lamp-lit.css'), 'utf8'),
    readFile(join(lampSource, 'paper.png')),
  ])
  const manualCss = css.replace('#aa825b', '#123456')
  await Promise.all([
    copyFile(join(copperSource, 'manifest.json'), join(extensions, 'copper-theme.json')),
    writeFile(join(extensions, 'lamp-lit-library.json'), manifest),
    writeFile(join(lampAssets, 'lamp-lit.css'), manualCss),
    writeFile(join(lampAssets, 'paper.png'), image),
  ])

  const catalog = await Catalog.open(library)
  const lampId = 'examples.lamp-lit.theme'
  try {
    ok(catalog.workspace().themes.some(theme => theme.id === lampId))
    ok(catalog.workspace().themes.some(theme => theme.id === 'examples.copper'))
    deepEqual(catalog.workspace().commands.map(command => command.id), ['examples.lamp-lit.search'])
    equal(catalog.workspace().extensionErrors.length, 0)
    match(Buffer.from((await catalog.themeResource(lampId)).bytes).toString(), /#123456/)
    deepEqual(Buffer.from((await catalog.themeResource(lampId, 'paper.png')).bytes), image)
    const official = {
      manifestId: 'examples.lamp-lit',
      files: { 'manifest.json': manifest, 'lamp-lit.css': css, 'paper.png': image.toString('base64') },
    }
    await catalog.setOfficialThemes([official])
    equal(catalog.workspace().themes.filter(theme => theme.id === lampId).length, 1)
    deepEqual(catalog.workspace().extensionErrors, ['lamp-lit-library.json: Duplicate extension ID.'])
    const lamp = catalog.workspace().themes.find(theme => theme.id === lampId)
    equal(lamp.colors.bg, '#211c19')
    equal(lamp.hasStylesheet, true)
    catalog.setTheme(lampId)
    equal(catalog.workspace().themeId, lampId)
    const style = await catalog.themeResource(lampId)
    ok(Buffer.from(style.bytes).toString().includes('passalibre-theme://theme/examples.lamp-lit.theme/assets/paper.png'))
    match(Buffer.from(style.bytes).toString(), /#aa825b/)
    const paper = await catalog.themeResource(lampId, 'paper.png')
    equal(paper.mime, 'image/png')
    deepEqual(Buffer.from(paper.bytes), image)
    equal(await catalog.themeResource(lampId, '../paper.png'), null)
    await catalog.setOfficialThemes([])
    equal(catalog.workspace().themeId, lampId)
    equal(catalog.workspace().extensionErrors.length, 0)
    match(Buffer.from((await catalog.themeResource(lampId)).bytes).toString(), /#123456/)
    equal(await readFile(join(extensions, 'lamp-lit-library.json'), 'utf8'), manifest)
    await rm(join(extensions, 'lamp-lit-library.json'))
    await catalog.setOfficialThemes([official])
    equal(catalog.workspace().themeId, lampId)
    equal(catalog.workspace().extensionErrors.length, 0)
    await catalog.setOfficialThemes([])
    equal(catalog.workspace().themeId, 'passalibre.light')
    equal(catalog.workspace().themes.some(theme => theme.id === lampId), false)
    equal(await catalog.themeResource(lampId), null)
  } finally {
    catalog.close()
  }
})

test('imports a complete synthetic EPUB, searches its author and preserves its bytes', async t => {
  const { library } = await workspace(t)
  const source = join(__dirname, '../examples/books/the-evergreen-door.epub')
  const catalog = await Catalog.open(library)
  try {
    const { imported, failures } = await catalog.importBooks([source])
    deepEqual(failures, [])
    equal(imported.length, 1)
    const [book] = imported
    equal(book.title, 'The Evergreen Door')
    deepEqual(book.authors, ['Ada Grove'])
    equal(book.hasCover, true)
    deepEqual(catalog.bookPage('grove', 0), { books: [summary(book)], total: 1 })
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
  await mkdir(extensions)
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

test('reads EPUB chapter text in spine order without loading external resources or exposing script and title text inline', async t => {
  const { folder } = await workspace(t)
  const file = join(folder, 'reader.epub')
  await makeEpub(file, { extra: {
    'EPUB/book.opf': `<package xmlns="http://www.idpf.org/2007/opf">
      <manifest>
        <item id="second" href="second.xhtml" media-type="application/xhtml+xml"/>
        <item id="first" href="chapters/with%20space.xhtml" media-type="application/xhtml+xml"/>
        <item id="auxiliary" href="aux.xhtml" media-type="application/xhtml+xml"/>
        <item id="external" href="https://example.invalid/remote.xhtml" media-type="application/xhtml+xml"/>
        <item id="traversal" href="../../outside.xhtml" media-type="application/xhtml+xml"/>
      </manifest>
      <spine><itemref idref="external"/><itemref idref="first"/><itemref idref="auxiliary" linear="no"/>
        <itemref idref="traversal"/><itemref idref="second"/></spine>
    </package>`,
    'EPUB/chapters/with space.xhtml': `<?xml version="1.0"?>
      <!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.1//EN" "https://example.invalid/xhtml.dtd">
      <html xmlns="http://www.w3.org/1999/xhtml"><head><title>第一章</title><style>hidden style</style></head>
      <body><p>世<em>界</em>&nbsp;مرحبا &#x1F600;</p><script>ignored</script>
        <p>Build <a href="https://example.invalid/">words</a> together.<br/>Next line.</p>
        <svg><text>hidden SVG text</text></svg><p>縦書き</p>
      </body></html>`,
    'EPUB/second.xhtml': '<html><body><p>Deuxième chapitre.</p></body></html>',
    'EPUB/aux.xhtml': '<html><body><p>An auxiliary document.</p></body></html>',
  } })
  const { content, ...first } = await readEpubChapter(file, 0)
  ok(content.some(node => node.kind === 'element' && node.tag === 'p'))
  deepEqual(first, {
    index: 0, total: 2, title: '第一章', blocks: ['世界 مرحبا 😀', 'Build words together.', 'Next line.', '縦書き'], truncated: false,
  })
  const { content: secondContent, ...second } = await readEpubChapter(file, 1)
  ok(secondContent.some(node => node.kind === 'element' && node.tag === 'p'))
  deepEqual(second, {
    index: 1, total: 2, title: undefined, blocks: ['Deuxième chapitre.'], truncated: false,
  })
  await rejects(readEpubChapter(file, 2), /chapter is unavailable/)
  await rejects(readEpubChapter(file, -1), /Invalid EPUB chapter index/)
})

test('preserves semantic EPUB content and resolves only declared safe assets and in-book navigation', async t => {
  const { folder } = await workspace(t)
  const file = join(folder, 'rich.epub')
  await makeEpub(file, { extra: {
    'EPUB/book.opf': `<package><manifest>
      <item id="one" href="chapters/one.xhtml" media-type="application/xhtml+xml"/>
      <item id="two" href="chapters/two.xhtml" media-type="application/xhtml+xml"/>
      <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
      <item id="art" href="images/art.png" media-type="image/png"/>
      <item id="style" href="styles/book.css" media-type="text/css"/>
      <item id="invalid" href="images/fake.png" media-type="image/png"/>
    </manifest><spine><itemref idref="one"/><itemref idref="two"/></spine></package>`,
    'EPUB/chapters/one.xhtml': `<html><head>
      <link rel="stylesheet" href="../styles/book.css"/><link rel="stylesheet" href="../styles/unlisted.css"/>
      <link rel="stylesheet" href="https://example.invalid/style.css"/>
      <style>p.note { text-align: center; }</style>
      </head><body>
      <h2 id="opening" onclick="danger()">Opening</h2><p class="note" dir="rtl" style="text-align: right; position: fixed">
      <strong>Bold</strong> and <em>emphasis</em>. <a href="two.xhtml#part%20bad">Bad anchor</a>
      <a href="two.xhtml#next">Next</a><a href="#opening">Beginning</a>
      <a href="https://example.invalid/">External</a><a href="javascript:alert(1)">Script</a></p>
      <figure><img src="../images/art.png" alt="Illustration"/><figcaption>Caption</figcaption></figure>
      <img src="https://example.invalid/remote.png" alt="Remote image"/>
      <img src="../images/fake.png"/><img src="../images/unlisted.png"/>
      <script>danger()</script><iframe src="https://example.invalid/">Hidden frame</iframe>
      <ol><li>List item</li></ol><p class="note">Centered text.</p><table><tbody><tr><td>Cell</td></tr></tbody></table>
    </body></html>`,
    'EPUB/chapters/two.xhtml': '<html><body><p id="next">Next section.</p></body></html>',
    'EPUB/nav.xhtml': `<html xmlns:epub="http://www.idpf.org/2007/ops"><body><nav epub:type="toc"><ol>
      <li><a href="chapters/one.xhtml#opening">Beginning</a><ol><li><a href="chapters/two.xhtml#next">Next section</a></li></ol></li>
      <li><a href="https://example.invalid/">External</a></li>
    </ol></nav></body></html>`,
    'EPUB/styles/book.css': '@charset "UTF-8"; .note { font-weight: 700; font-style: italic; background: url(remote); } @media screen { h2 { font-style: italic; } }',
    'EPUB/styles/unlisted.css': 'h2 { font-weight: bold; }',
    'EPUB/images/art.png': png,
    'EPUB/images/fake.png': '<svg xmlns="http://www.w3.org/2000/svg"/>',
    'EPUB/images/unlisted.png': png,
  } })
  const chapter = await readEpubChapter(file, 0)
  const flatten = nodes => nodes.flatMap(node => [node, ...(node.children ? flatten(node.children) : [])])
  const nodes = flatten(chapter.content)
  const elements = nodes.filter(node => node.kind === 'element')
  deepEqual(elements.find(node => node.tag === 'h2'), {
    kind: 'element', tag: 'h2', anchor: 'opening', children: [{ kind: 'text', text: 'Opening' }],
  })
  const paragraph = elements.find(node => node.tag === 'p')
  equal(paragraph.align, 'right')
  equal(paragraph.direction, 'rtl')
  equal(paragraph.fontStyle, 'italic')
  equal(paragraph.fontWeight, 'bold')
  equal(elements.filter(node => node.tag === 'p')[1].align, 'center')
  for (const tag of ['strong', 'em', 'figure', 'figcaption', 'ol', 'li', 'table', 'td']) {
    ok(elements.some(node => node.tag === tag))
  }
  deepEqual(elements.filter(node => node.tag === 'a').map(node => node.target),
    [undefined, { index: 1, anchor: 'next' }, { index: 0, anchor: 'opening' }, undefined, undefined])
  deepEqual(nodes.filter(node => node.kind === 'image'), [
    { kind: 'image', src: `data:image/png;base64,${png.toString('base64')}`, alt: 'Illustration', width: 2, height: 3 },
  ])
  const serialized = JSON.stringify(chapter.content)
  for (const forbidden of ['danger()', 'https://', 'javascript:', 'position:', 'Hidden frame', 'onclick']) {
    ok(!serialized.includes(forbidden))
  }
  deepEqual(chapter.contents, [
    { label: 'Beginning', target: { index: 0, anchor: 'opening' }, depth: 0 },
    { label: 'Next section', target: { index: 1, anchor: 'next' }, depth: 1 },
  ])
  const endpoint = await readEpubAtPercentage(file, 100)
  deepEqual(endpoint.chapter, await readEpubChapter(file, 1))
  equal(endpoint.chapter.content[0].anchor, 'next')

  const epub2 = join(folder, 'legacy-contents.epub')
  await makeEpub(epub2, { version: 2 })
  deepEqual((await readEpubChapter(epub2, 0)).contents, [{ label: 'Chapter', target: { index: 0 }, depth: 0 }])
})

test('jumps by readable text length and keeps section boundaries and EPUB revisions aligned', async t => {
  const { folder, library } = await workspace(t)
  const file = join(folder, 'weighted.epub')
  const sections = ['A'.repeat(10), '', 'B'.repeat(90), '']
  const extras = Object.fromEntries(sections.map((text, index) => [
    `EPUB/section${index}.xhtml`,
    `<html><head><title>Section ${index}</title></head><body><p>${text}</p><script>${'hide'.repeat(60)}</script></body></html>`,
  ]))
  await makeEpub(file, { extra: {
    ...extras,
    'EPUB/book.opf': `<package><metadata><title>Weighted novel</title></metadata><manifest>
      ${sections.map((_, i) => `<item id="s${i}" href="section${i}.xhtml" media-type="application/xhtml+xml"/>`).join('')}
      </manifest><spine>${sections.map((_, i) => `<itemref idref="s${i}"/>`).join('')}</spine></package>`,
  } })
  const catalog = await Catalog.open(library)
  try {
    const { imported: [book] } = await catalog.importBooks([file])
    const { sourceKey } = await catalog.readEpubChapter(book.id, 0)
    for (const [percent, expectedIndex, expectedFraction] of [
      [0, 0, 0], [5, 0, 0.5], [10, 2, 0], [55, 2, 0.5], [100, 3, 1],
    ]) {
      const { chapter, fraction } = await catalog.readEpubAtPercentage(book.id, percent, sourceKey)
      equal(chapter.index, expectedIndex)
      equal(chapter.total, 4)
      equal(chapter.sourceKey, sourceKey)
      equal(fraction, expectedFraction)
    }
    for (const value of [-1, 101, Infinity, NaN, '50']) {
      await rejects(readEpubAtPercentage(file, value), /percentage from 0 to 100/)
    }
    const replacement = join(folder, 'replacement.epub')
    await makeEpub(replacement)
    await catalog.replaceBookFile(book.id, 'epub', replacement)
    await rejects(catalog.readEpubAtPercentage(book.id, 55, sourceKey), /source EPUB changed/)
    const single = await readEpubAtPercentage(replacement, 25)
    equal(single.chapter.index, 0)
    equal(single.fraction, 0.25)
  } finally {
    catalog.close()
  }
})

test('keeps section navigation and endpoints available when a percentage scan cannot measure the book', async t => {
  const { folder } = await workspace(t)
  const file = join(folder, 'no-text.epub')
  const packageDoc = count => `<package><manifest>
      <item id="chapter" href="chapter.xhtml" media-type="application/xhtml+xml"/>
    </manifest><spine>${'<itemref idref="chapter"/>'.repeat(count)}</spine></package>`
  await makeEpub(file, { extra: {
    'EPUB/book.opf': packageDoc(1),
    'EPUB/chapter.xhtml': '<html><body><img src="cover.png" alt="Cover"/></body></html>',
  } })
  await rejects(readEpubAtPercentage(file, 50), /no text to measure/)
  equal((await readEpubChapter(file, 0)).blocks.length, 0)
  equal((await readEpubAtPercentage(file, 100)).fraction, 1)

  const large = join(folder, 'many-sections.epub')
  await makeEpub(large, { extra: { 'EPUB/book.opf': packageDoc(501) } })
  await rejects(readEpubAtPercentage(large, 50), /percentage navigation limit/)
  equal((await readEpubAtPercentage(large, 100)).chapter.index, 500)
})

test('reads bounded publication-wide accessibility declarations from EPUB 3 and EPUB 2', async t => {
  const { folder } = await workspace(t)
  const epub3 = join(folder, 'accessible.epub')
  await makeEpub(epub3, {
    metadata: `<meta property="schema:accessMode">textual</meta>
      <meta property="schema:accessMode">visual</meta>
      <meta property="schema:accessMode">visual</meta>
      <meta property="schema:accessModeSufficient">textual,visual</meta>
      <meta property="schema:accessModeSufficient">textual</meta>
      <meta property="schema:accessibilityFeature">alternativeText</meta>
      <meta property="schema:accessibilityFeature" refines="#cover">captions</meta>
      <meta property="schema:accessibilityHazard">none</meta>
      <meta property="schema:accessibilitySummary">Includes &lt;img&gt; descriptions.</meta>
      <meta property="dcterms:conformsTo">EPUB Accessibility 1.1 - WCAG 2.2 Level AA</meta>
      <link rel="a11y:certifierReport" href="https://example.invalid/report"/>`,
  })
  deepEqual((await readEpubChapter(epub3, 0)).accessibility, {
    accessmode: ['textual', 'visual'],
    accessmodesufficient: ['textual,visual', 'textual'],
    accessibilityfeature: ['alternativeText'],
    accessibilityhazard: ['none'],
    accessibilitysummary: ['Includes <img> descriptions.'],
    conformsto: ['EPUB Accessibility 1.1 - WCAG 2.2 Level AA'],
  })
  const epub2 = join(folder, 'legacy-accessible.epub')
  await makeEpub(epub2, {
    version: 2,
    metadata: `<meta name="schema:accessibilityHazard" content="unknown"/>
      <meta name="schema:accessibilitySummary" content="  "/>
      <meta name="dcterms:conformsTo" content="http://www.idpf.org/epub/a11y/accessibility-20170105.html#wcag-aa"/>`,
  })
  deepEqual((await readEpubChapter(epub2, 0)).accessibility, {
    accessibilityhazard: ['unknown'],
    conformsto: ['http://www.idpf.org/epub/a11y/accessibility-20170105.html#wcag-aa'],
  })
})

test('limits chapter input and output and rejects entity declarations', async t => {
  const { folder } = await workspace(t)
  const file = join(folder, 'bounded-reader.epub')
  const book = text => makeEpub(file, { extra: { 'EPUB/chapter.xhtml': text } })
  await book('<!DOCTYPE html [<!ENTITY example "fixture text">]><html><body>&example;</body></html>')
  await rejects(readEpubChapter(file, 0), /supported XHTML/)
  await book(`<html><body><p>${'a'.repeat(1024 * 1024)}</p></body></html>`)
  await rejects(readEpubChapter(file, 0), /oversized EPUB entry/)
  await book(`<html><body><p>a${'📚'.repeat(60_001)}</p><p>End</p></body></html>`)
  const chapter = await readEpubChapter(file, 0)
  equal(chapter.truncated, true)
  equal(chapter.blocks.length, 1)
  equal(chapter.blocks[0].length, 119_999)
  ok(chapter.blocks[0].endsWith('📚'))
})

test('OneDrive imports directly into managed author and title subfolders and reuses exact copies', async t => {
  const folder = await mkdtemp(join(await realpath(tmpdir()), 'passalibre-onedrive-local-'))
  t.after(() => rm(folder, { force: true, recursive: true }))
  const path = join(folder, 'incoming.epub')
  await makeEpub(path, { title: 'Embedded title', authors: ['Embedded author'] })
  const library = join(folder, 'library')
  const catalog = await Catalog.open(library)
  try {
    const metadata = { title: 'Calibre title', authors: ['Calibre author'], additional: { series: 'Shelf', seriesIndex: 2 } }
    const initial = await catalog.importManagedBook(path, metadata)
    equal(initial.imported, true)
    equal(await catalog.original(initial.id, 'epub'),
      join(library, 'books', 'Calibre author', `Calibre title [${initial.id}]`, 'book.epub'))
    equal(catalog.bookDetails(initial.id).additional.seriesIndex, 2)
    deepEqual(await catalog.importManagedBook(path, metadata), { id: initial.id, imported: false })
    const pdf = join(folder, 'incoming.pdf')
    await writeFile(pdf, '%PDF-1.7\n')
    deepEqual(await catalog.importManagedBook(pdf, metadata, initial.id), { id: initial.id, imported: true })
    deepEqual(catalog.bookDetails(initial.id).formats, ['epub', 'pdf'])
    equal(dirname(await catalog.original(initial.id, 'pdf')), dirname(await catalog.original(initial.id, 'epub')))
  } finally {
    catalog.close()
  }
})

test('OneDrive managed import reads EPUBs with minor type marker variations and preserves source bytes', async t => {
  const { folder, library } = await workspace(t)
  const catalog = await Catalog.open(library)
  try {
    for (const [index, marker] of ['application/epub+zip\r\n', '\ufeffapplication/epub+zip', ' application/epub+zip\t'].entries()) {
      const source = join(folder, `legacy-${index}.epub`)
      await makeEpub(source, { extra: { mimetype: marker } })
      const result = await catalog.importManagedBook(source, undefined)
      equal(result.imported, true)
      const original = await catalog.original(result.id, 'epub')
      deepEqual(await readFile(original), await readFile(source))
      match(JSON.stringify(await readEpubChapter(original, 0)), /The library door opened/)
    }
    const invalid = join(folder, 'wrong.epub')
    await makeEpub(invalid, { extra: { mimetype: 'application/zip' } })
    await rejects(catalog.importManagedBook(invalid, undefined), /Invalid EPUB media type/)
    await makeEpub(invalid, { extra: { mimetype: 'application/epub+zip\n', 'META-INF/container.xml': '<bad/>' } })
    await rejects(catalog.importManagedBook(invalid, undefined), /EPUB package document is missing/)
  } finally {
    catalog.close()
  }
})

test('merges missing formats and metadata while preserving the complete duplicate in Trash', async t => {
  const { folder, library } = await workspace(t)
  const keeperPdf = join(folder, 'keeper.pdf')
  const duplicatePdf = join(folder, 'duplicate.pdf')
  const epub = join(folder, 'copy.epub')
  await writeFile(keeperPdf, '%PDF-1.7\nKeeper')
  await writeFile(duplicatePdf, '%PDF-1.7\nDuplicate')
  await makeEpub(epub)
  const catalog = await Catalog.open(library)
  try {
    const a = { type: 'isbn', value: '0000000001' }
    const b = { type: 'isbn', value: '0000000002' }
    const keep = catalog.createBook({ title: 'Keep this', authors: [], additional: { series: 'Kept series', identifiers: [a] } })
    const duplicate = catalog.createBook({ title: 'Some duplicate', authors: ['Ada Grove'],
      additional: { publisher: 'Publisher', series: 'Other series', seriesIndex: 3, identifiers: [a, b] } })
    await catalog.attachBookFile(keep.id, keeperPdf)
    await catalog.attachBookFile(duplicate.id, duplicatePdf)
    await catalog.attachBookFile(duplicate.id, epub)
    catalog.setReadingStatus(duplicate.id, 'finished')

    deepEqual(await catalog.mergeBooks(keep.id, duplicate.id), { changed: 1, bookCount: 1 })
    const merged = catalog.bookDetails(keep.id)
    equal(merged.title, 'Keep this')
    deepEqual(merged.authors, ['Ada Grove'])
    equal(merged.additional.publisher, 'Publisher')
    equal(merged.additional.series, 'Kept series')
    equal(merged.additional.seriesIndex, undefined)
    deepEqual(merged.additional.identifiers, [a, b])
    equal(merged.readingStatus, 'finished')
    deepEqual(merged.formats, ['epub', 'pdf'])
    equal(await readFile(await catalog.original(keep.id, 'pdf'), 'utf8'), '%PDF-1.7\nKeeper')
    deepEqual(await readFile(await catalog.original(keep.id, 'epub')), await readFile(epub))
    equal(catalog.bookDetails(duplicate.id), null)
    deepEqual(catalog.trashPage(0).books[0].formats, ['epub', 'pdf'])
    catalog.restoreBooks([duplicate.id])
    equal(await readFile(await catalog.original(duplicate.id, 'pdf'), 'utf8'), '%PDF-1.7\nDuplicate')
    deepEqual(await readFile(await catalog.original(duplicate.id, 'epub')), await readFile(epub))
  } finally {
    catalog.close()
  }
})

test('rolls back all merge changes when the second managed file cannot be placed', async t => {
  const { folder, library } = await workspace(t)
  const epub = join(folder, 'book.epub')
  const pdf = join(folder, 'book.pdf')
  await makeEpub(epub)
  await writeFile(pdf, '%PDF-1.7\n%%EOF')
  const catalog = await Catalog.open(library)
  try {
    const keep = catalog.createBook({ title: 'Keep', authors: [], additional: {
      identifiers: [{ type: 'hardcover', value: '111' }],
    } })
    const duplicate = catalog.createBook({ title: 'Duplicate', authors: [], additional: {
      identifiers: [{ type: 'hardcover', value: '222' }],
    } })
    await catalog.attachBookFile(duplicate.id, epub)
    await catalog.attachBookFile(duplicate.id, pdf)
    catalog.setReadingStatus(keep.id, null)
    catalog.setReadingStatus(duplicate.id, 'finished')
    const bookFolder = join(library, 'books', dirname(bookStoragePath(keep.id, keep.title)))
    await mkdir(bookFolder, { recursive: true })
    const occupied = join(bookFolder, 'book.pdf')
    await writeFile(occupied, 'existing unindexed bytes')

    await rejects(catalog.mergeBooks(keep.id, duplicate.id), /PDF path already contains a file/)
    deepEqual(catalog.bookDetails(keep.id).formats, [])
    deepEqual(catalog.bookDetails(duplicate.id).formats, ['epub', 'pdf'])
    deepEqual(await readdir(bookFolder), ['book.pdf'])
    equal(await readFile(occupied, 'utf8'), 'existing unindexed bytes')

    await rm(occupied)
    await catalog.mergeBooks(keep.id, duplicate.id)
    const merged = catalog.bookDetails(keep.id)
    deepEqual(merged.formats, ['epub', 'pdf'])
    equal(merged.readingStatus, undefined)
    deepEqual(merged.additional.identifiers, [{ type: 'hardcover', value: '111' }])
  } finally {
    catalog.close()
  }
})
