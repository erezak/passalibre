const { test } = require('node:test')
const { deepEqual, equal, rejects, throws } = require('node:assert/strict')
const { mkdir, mkdtemp, readFile, readdir, realpath, rm, symlink, writeFile } = require('node:fs/promises')
const { basename, join } = require('node:path')
const { tmpdir } = require('node:os')
const { LibraryClient } = require('../dist/desktop/desktop/library-client.js')
const { createMetadataNetwork } = require('../dist/desktop/desktop/network-settings.js')
const { createOpenLibraryLookup } = require('../dist/desktop/desktop/open-library.js')
const { bookExportDestination, createBookExportDirectory, saveBookCopy, saveBookSidecar, saveUpdatedEpub } = require('../dist/desktop/desktop/save-book-copy.js')
const { makeEpub } = require('./fixtures.cjs')

test('updated EPUB export leaves the destination free on archive failure and refuses to overwrite', async t => {
  const base = await mkdtemp(join(tmpdir(), 'passalibre-updated-copy-'))
  t.after(() => rm(base, { recursive: true, force: true }))
  const library = join(base, 'library')
  await mkdir(library)
  const source = join(library, 'source.epub')
  const destination = join(base, 'export.epub')
  const metadata = { title: 'Edited title', authors: ['Ada Grove'] }
  await writeFile(source, 'Invalid EPUB')
  await rejects(saveUpdatedEpub(source, metadata, undefined, destination, library), /zip|end of central/i)
  deepEqual((await readdir(base)).sort(), ['library'])
  await writeFile(destination, 'Existing ebook')
  await rejects(saveUpdatedEpub(source, metadata, undefined, destination, library), /already exists/)
  equal(await readFile(destination, 'utf8'), 'Existing ebook')
  equal(await readFile(source, 'utf8'), 'Invalid EPUB')
})

test('the desktop library client can send imports, covers and reader requests to the worker', async t => {
  const base = await mkdtemp(join(tmpdir(), 'passalibre-worker-'))
  const file = join(base, 'sample.epub')
  await makeEpub(file)
  const client = new LibraryClient(join(base, 'library'))
  t.after(async () => {
    await client.stop()
    await rm(base, { recursive: true, force: true })
  })
  const initial = await client.call('workspace')
  equal(initial.bookCount, 0)
  equal(Object.hasOwn(initial, 'books'), false)
  const { imported, failures } = await client.call('importBooks', [file])
  deepEqual(failures, [])
  const page = await client.call('bookPage', 'Ada', 0)
  const [book] = page.books
  equal(page.total, 1)
  equal(book.id, imported[0].id)
  const details = await client.call('bookDetails', book.id)
  equal(details.id, imported[0].id)
  deepEqual(details.additional.languages, ['en'])
  equal(details.formatSizes.epub, (await readFile(file)).length)
  equal(await client.call('bookDetails', '00000000-0000-4000-a000-000000000000'), null)
  await rejects(client.call('bookDetails', '../other.epub'), /Invalid book ID/)
  await rejects(client.call('bookPage', 'Ada', -1), /Invalid book page offset/)
  equal((await client.call('cover', book.id)).mime, 'image/png')
  deepEqual(await readFile(await client.call('original', book.id)), await readFile(file))
  const folder = join(base, 'source')
  const nested = join(folder, 'nested')
  await mkdir(nested, { recursive: true })
  await makeEpub(join(nested, 'book.epub'), { title: 'Nested Title' })
  deepEqual(await client.call('importFolder', folder, false), { imported: [], existing: [], failures: [] })
  const recursive = await client.call('importFolder', folder, true)
  equal(recursive.imported[0].title, 'Nested Title')
  deepEqual(recursive.failures, [])
  const again = await client.call('importFolder', folder, true)
  deepEqual(again, { imported: [], existing: recursive.imported, failures: [] })
  equal((await client.call('workspace')).bookCount, 2)
  const updated = await client.call('editBook', book.id, { title: 'A New Title', authors: ['Grove, Ada', 'Naomi Élan'] })
  deepEqual(updated.authors, ['Grove, Ada', 'Naomi Élan'])
  equal((await client.call('bookPage', 'élan', 0, 'title-desc')).books[0].title, 'A New Title')
  await rejects(client.call('editBook', book.id, { title: 'Valid title', authors: Array(1) }), /Enter up to 50 authors/)
  await rejects(client.call('bookPage', '', 0, 'unrecognized'), /Invalid book sort order/)
  const record = await client.call('createBook', { title: 'Empty book', authors: [] })
  deepEqual(record.formats, [])
  const pdf = join(base, 'source.pdf')
  await writeFile(pdf, '%PDF-1.4\n%%EOF\n')
  deepEqual((await client.call('attachBookFile', record.id, pdf)).formats, ['pdf'])
  deepEqual(await readFile(await client.call('original', record.id, 'pdf')), await readFile(pdf))
  deepEqual(await client.call('moveBooksToTrash', [record.id]), { changed: 1, bookCount: 2 })
  equal((await client.call('trashPage', 0)).books[0].id, record.id)
  equal(await client.call('bookDetails', record.id), null)
  deepEqual(await client.call('restoreBooks', [record.id]), { changed: 1, bookCount: 3 })
  deepEqual(await readFile(await client.call('original', record.id, 'pdf')), await readFile(pdf))
})

test('Open Library lookup returns exact ISBN edition data and title searches return work data', async () => {
  const isbn = '9780980200447'
  const calls = []
  let clock = 0
  const lookup = createOpenLibraryLookup(async (url, options) => {
    calls.push(url.href)
    equal(options.headers.Accept, 'application/json')
    equal(options.credentials, 'omit')
    equal(options.redirect, 'error')
    equal(options.signal.aborted, false)
    if (url.pathname === '/api/books') {
      return Response.json({
        [`ISBN:${isbn}`]: {
          title: 'Slow Reading', authors: [{ name: 'John Miedema' }, { name: 1 }],
          publishers: [{ name: 'Litwin Books' }], subjects: [{ name: 'Reading' }],
          publish_date: 'March 2009', number_of_pages: 80, identifiers: { isbn_10: ['098020044X'] },
          url: 'https://openlibrary.org/books/OL22853304M/Slow_reading',
          cover: { large: 'https://example.invalid/cover.jpg' },
        },
      })
    }
    return Response.json({ docs: [
      { key: '/works/OL13694821W', title: 'Slow Reading', author_name: ['John Miedema'], publisher: ['Another Publisher'],
        first_publish_year: 2001, subject: ['Reading'], edition_count: 24, isbn: ['9780140328721'] },
      { key: 'OL13694821W', title: 'Duplicate' },
      { key: '/books/OL23408747M', title: 'An edition' },
      { key: 'OL123W', title: 'Slow Reading Revisited' },
    ] })
  }, () => clock)

  const isbnRequest = { kind: 'isbn', isbn }
  const edition = await lookup(isbnRequest)
  deepEqual(edition, [{ title: 'Slow Reading', authors: ['John Miedema'], openLibraryId: 'OL22853304M', additional: {
    publisher: 'Litwin Books', publicationDate: '2009-03', pages: 80, tags: ['Reading'],
    identifiers: [{ type: 'isbn', value: isbn }, { type: 'isbn', value: '098020044X' }],
  } }])
  deepEqual(await lookup(isbnRequest), edition)
  const titleRequest = { kind: 'title', title: 'Slow Reading & Writing', author: 'John Miedema' }
  await rejects(lookup(titleRequest), /temporarily busy/)
  clock += 1000
  deepEqual(await lookup(titleRequest), [
    { title: 'Slow Reading', authors: ['John Miedema'], firstPublished: 2001, openLibraryId: 'OL13694821W', additional: { tags: ['Reading'] } },
    { title: 'Slow Reading Revisited', openLibraryId: 'OL123W', additional: {} },
  ])
  deepEqual(calls, [
    'https://openlibrary.org/api/books?bibkeys=ISBN%3A9780980200447&jscmd=data&format=json',
    'https://openlibrary.org/search.json?title=Slow+Reading+%26+Writing&author=John+Miedema&fields=key%2Ctitle%2Cauthor_name%2Cfirst_publish_year%2Csubject&limit=6',
  ])
})

test('Open Library loads selected descriptions, follows exact edition backlinks, and shares its request budget', async () => {
  const calls = []
  let clock = 0
  const lookup = createOpenLibraryLookup(async url => {
    calls.push([url.href, clock])
    if (url.pathname === '/search.json') return Response.json({ docs: [{ key: '/works/OL42W', title: 'The Folio' }] })
    if (url.pathname === '/books/OL12M.json') return Response.json({
      key: '/books/OL12M', works: [{ key: '/works/OL42W' }], languages: [{ key: '/languages/eng' }, { key: 'invalid' }],
    })
    if (url.pathname === '/works/OL42W.json') return Response.json({
      key: '/works/OL42W', description: { value: 'First paragraph.\r\n\r\n<script>Plain text</script>\u0000' },
    })
    return Response.json({ key: '/works/OL42W', description: 'Wrong work' })
  }, () => clock, async ms => { clock += ms })

  const [candidate] = await lookup({ kind: 'title', title: 'The Folio' })
  const summary = { comments: 'First paragraph.\n\n<script>Plain text</script>', commentsFormat: 'text' }
  deepEqual(await lookup.loadMatch('OL12M'), { ...summary, languages: ['eng'] })
  deepEqual(await lookup.loadMatch(candidate.openLibraryId), summary)
  await rejects(lookup.loadMatch('OL43W'), /invalid response/)
  await rejects(lookup.loadMatch('../../outside'), /Invalid Open Library match/)
  deepEqual(calls.map(([url, at]) => [new URL(url).origin, new URL(url).pathname, at]), [
    ['https://openlibrary.org', '/search.json', 0], ['https://openlibrary.org', '/books/OL12M.json', 1000],
    ['https://openlibrary.org', '/works/OL42W.json', 2000], ['https://openlibrary.org', '/works/OL43W.json', 3000],
  ])
  lookup.clearCache()
  deepEqual(await lookup.loadMatch(candidate.openLibraryId), summary)
  equal(calls.length, 5)
})

test('Open Library lookup rejects unexpected responses and observes a rate-limit cooldown', async () => {
  const isbn = '9780980200447'
  const request = { kind: 'isbn', isbn }
  const lookup = response => createOpenLibraryLookup(async () => response)
  deepEqual(await lookup(Response.json({}))(request), [])
  await rejects(lookup(Response.json({ 'ISBN:9780140328721': { title: 'Different edition' } }))(request), /invalid response/)
  await rejects(lookup(Response.json({
    [`ISBN:${isbn}`]: { title: 'Different edition', identifiers: { isbn_13: ['9780140328721'] } },
  }))(request), /invalid response/)
  await rejects(lookup(Response.redirect('https://example.invalid/redirect'))(request), /Could not reach Open Library/)
  await rejects(lookup(new Response('{broken', { headers: { 'content-type': 'application/json' } }))(request), /invalid response/)
  await rejects(lookup(new Response('{}', { headers: {
    'content-type': 'application/json', 'content-length': String(1024 * 1024 + 1),
  } }))(request), /invalid response/)
  await rejects(lookup(new Response(' '.repeat(1024 * 1024) + '{}', {
    headers: { 'content-type': 'application/json' },
  }))(request), /invalid response/)
  await rejects(lookup(new Response('{}'))(request), /invalid response/)
  await rejects(createOpenLibraryLookup(async () => { throw new Error('offline') })(request), /Could not reach Open Library/)

  let calls = 0
  let clock = 0
  const limited = createOpenLibraryLookup(async () => {
    if (++calls === 1) return new Response(null, { status: 429, headers: { 'retry-after': '4' } })
    return Response.json({})
  }, () => clock)
  await rejects(limited(request), /temporarily busy/)
  clock += 3999
  await rejects(limited(request), /temporarily busy/)
  equal(calls, 1)
  clock += 1
  deepEqual(await limited(request), [])
  equal(calls, 2)
})

test('saves a byte-identical book copy and rejects an existing destination without changing either file', async t => {
  const base = await mkdtemp(join(tmpdir(), 'passalibre-copy-'))
  t.after(() => rm(base, { recursive: true, force: true }))
  const library = join(base, 'library')
  const downloads = join(base, 'library downloads')
  await Promise.all([mkdir(library), mkdir(downloads)])
  const source = join(library, 'source.epub')
  const destination = join(downloads, 'My Book.epub')
  const bytes = Buffer.alloc(1024 * 1024 + 23)
  for (let index = 0; index < bytes.length; index++) bytes[index] = index % 251
  await writeFile(source, bytes)

  await saveBookCopy(source, destination, library)
  deepEqual(await readFile(destination), bytes)
  await writeFile(destination, 'User edited copy')
  await rejects(saveBookCopy(source, destination, library), /already exists/)
  equal(await readFile(destination, 'utf8'), 'User edited copy')
  deepEqual(await readFile(source), bytes)
  deepEqual(await readdir(downloads), ['My Book.epub'])
})

test('save copy rejects library destinations by direct path or alias and rejects unsafe source types', async t => {
  const base = await mkdtemp(join(tmpdir(), 'passalibre-copy-paths-'))
  t.after(() => rm(base, { recursive: true, force: true }))
  const library = join(base, 'Library')
  const nested = join(library, 'books')
  const libraryAlias = join(base, 'library-alias')
  const downloads = join(base, 'downloads')
  const downloadsAlias = join(base, 'downloads-alias')
  const source = join(nested, 'source.pdf')
  await Promise.all([mkdir(nested, { recursive: true }), mkdir(downloads)])
  await Promise.all([symlink(library, libraryAlias, 'junction'), symlink(downloads, downloadsAlias, 'junction')])
  await writeFile(source, 'Managed PDF')

  await rejects(saveBookCopy(source, join(library, 'copy.pdf'), library), /outside the Passalibre library/)
  await rejects(saveBookCopy(source, join(libraryAlias, 'books', 'copy.pdf'), library), /outside the Passalibre library/)
  if (process.platform === 'win32') {
    await rejects(saveBookCopy(source, join(base, 'LIBRARY', 'BOOKS', 'copy.pdf'), library), /outside the Passalibre library/)
  }
  const destination = join(downloadsAlias, 'copy.pdf')
  await rejects(saveBookCopy(nested, destination, library), /regular file/)
  if (process.platform !== 'win32') {
    const sourceAlias = join(nested, 'source-alias.pdf')
    await symlink(source, sourceAlias)
    await rejects(saveBookCopy(sourceAlias, destination, library), /regular file/)
    await symlink(join(downloads, 'missing.pdf'), destination)
    await rejects(saveBookCopy(source, destination, library), /already exists/)
    await rm(destination)
  }
  await saveBookCopy(source, destination, library)
  equal(await readFile(join(downloads, 'copy.pdf'), 'utf8'), 'Managed PDF')
  deepEqual(await readdir(downloads), ['copy.pdf'])
})

test('concurrent book saves publish one complete copy and clean up staged files', async t => {
  const base = await mkdtemp(join(tmpdir(), 'passalibre-copy-race-'))
  t.after(() => rm(base, { recursive: true, force: true }))
  const library = join(base, 'library')
  const downloads = join(base, 'downloads')
  await Promise.all([mkdir(library), mkdir(downloads)])
  const payloads = [Buffer.alloc(2 * 1024 * 1024, 0x39), Buffer.alloc(3 * 1024 * 1024, 0x42)]
  const sources = payloads.map((_, index) => join(library, `${index}.epub`))
  await Promise.all(sources.map((source, index) => writeFile(source, payloads[index])))
  const destination = join(downloads, 'copy.epub')

  const results = await Promise.allSettled(sources.map(source => saveBookCopy(source, destination, library)))
  const winner = results.findIndex(result => result.status === 'fulfilled')
  equal(results.filter(result => result.status === 'fulfilled').length, 1)
  const failure = results.find(result => result.status === 'rejected')
  equal(failure.reason.message, 'A file already exists at that location. Choose a new file name.')
  deepEqual(await readFile(destination), payloads[winner])
  deepEqual(await readdir(downloads), ['copy.epub'])
})

test('save copy falls back on filesystems without links and preserves a destination created during export', async t => {
  const base = await mkdtemp(join(tmpdir(), 'passalibre-copy-fallback-'))
  t.after(() => rm(base, { recursive: true, force: true }))
  const library = join(base, 'library')
  const downloads = join(base, 'downloads')
  await Promise.all([mkdir(library), mkdir(downloads)])
  const source = join(library, 'source.epub')
  const first = join(downloads, 'copy.epub')
  const conflict = join(downloads, 'conflict.epub')
  await writeFile(source, 'Managed bytes')
  const fs = require('node:fs/promises')
  t.mock.method(fs, 'link', async (_, destination) => {
    if (basename(destination) === 'conflict.epub') await writeFile(destination, 'User copy', { flag: 'wx' })
    throw Object.assign(new Error('Hard links unsupported'), { code: 'EPERM' })
  })

  await saveBookCopy(source, first, library)
  equal(await readFile(first, 'utf8'), 'Managed bytes')
  await rejects(saveBookCopy(source, conflict, library), /already exists/)
  equal(await readFile(conflict, 'utf8'), 'User copy')
  deepEqual((await readdir(downloads)).sort(), ['conflict.epub', 'copy.epub'])
})

test('prepares an external export directory and rejects unsafe names, aliases, and existing items', async t => {
  const base = await mkdtemp(join(tmpdir(), 'passalibre-export-dir-'))
  t.after(() => rm(base, { recursive: true, force: true }))
  const library = join(base, 'library')
  const exports = join(base, 'library exports')
  const libraryAlias = join(base, 'library-alias')
  const exportsAlias = join(base, 'exports-alias')
  await Promise.all([mkdir(library), mkdir(exports)])
  await Promise.all([symlink(library, libraryAlias, 'junction'), symlink(exports, exportsAlias, 'junction')])

  equal(await bookExportDestination(exportsAlias, library), await realpath(exports))
  await rejects(bookExportDestination(libraryAlias, library), /outside the Passalibre library/)
  await rejects(createBookExportDirectory(libraryAlias, 'Unsafe', library), /outside the Passalibre library/)
  for (const name of ['', '..', 'nested/book', 'nested\\book', 'Drive:Book', 'NUL', 'Trailing.']) {
    await rejects(createBookExportDirectory(exports, name, library), /safe folder name/)
  }
  const directory = await createBookExportDirectory(exportsAlias, 'Ada Grove - Élan', library)
  equal(directory, await realpath(join(exports, 'Ada Grove - Élan')))
  const userFile = join(directory, 'notes.txt')
  await writeFile(userFile, 'Private notes')
  await rejects(createBookExportDirectory(exports, 'Ada Grove - Élan', library), { code: 'EEXIST' })
  await rejects(bookExportDestination(userFile, library), /Choose an existing folder/)
  await rejects(createBookExportDirectory(directory, 'notes.txt', library), { code: 'EEXIST' })
  equal(await readFile(userFile, 'utf8'), 'Private notes')
  deepEqual((await readdir(exports)).map(name => name.normalize('NFC')), ['Ada Grove - Élan'])
})

test('saves metadata sidecar bytes through exclusive publication outside the library', async t => {
  const base = await mkdtemp(join(tmpdir(), 'passalibre-export-sidecar-'))
  t.after(() => rm(base, { recursive: true, force: true }))
  const library = join(base, 'library')
  await mkdir(library)
  const sidecar = join(base, 'Élan.opf')
  const bytes = new TextEncoder().encode('<?xml version="1.0" encoding="utf-8"?><title>Élan</title>')
  await rejects(saveBookSidecar(bytes, join(library, 'book.opf'), library), /outside the Passalibre library/)

  await saveBookSidecar(bytes, sidecar, library)
  deepEqual(await readFile(sidecar), Buffer.from(bytes))
  await rejects(saveBookSidecar(new Uint8Array([1, 2, 3]), sidecar, library), /already exists/)
  deepEqual(await readFile(sidecar), Buffer.from(bytes))
  deepEqual((await readdir(base)).map(name => name.normalize('NFC')).sort(), ['library', 'Élan.opf'])
})

test('exports selected active formats, separates same-title records, and reports collisions', async t => {
  const { exportSelectedBooks } = require('../dist/desktop/desktop/book-export.js')
  const base = await mkdtemp(join(tmpdir(), 'passalibre-batch-'))
  const library = join(base, 'library')
  const flat = join(base, 'flat')
  const folders = join(base, 'folders')
  const epub = join(base, 'edition.epub')
  const pdf = join(base, 'edition.pdf')
  await Promise.all([mkdir(flat), mkdir(folders), makeEpub(epub), writeFile(pdf, '%PDF-1.4\n%%EOF')])
  const client = new LibraryClient(library)
  t.after(async () => {
    await client.stop()
    await rm(base, { recursive: true, force: true })
  })
  const first = await client.call('createBook', { title: 'Same title', authors: [] })
  const second = await client.call('createBook', { title: 'Same title', authors: [] })
  const empty = await client.call('createBook', { title: 'Metadata only', authors: [] })
  await client.call('attachBookFile', first.id, epub)
  await client.call('attachBookFile', first.id, pdf)
  await client.call('attachBookFile', second.id, pdf)

  const existing = join(flat, 'Same title [1].epub')
  await writeFile(existing, 'Keep existing bytes')
  const report = await exportSelectedBooks(client, [first.id, second.id, empty.id], { format: 'all', layout: 'flat' }, flat, library)
  equal(report.books, 2)
  equal(report.files, 2)
  deepEqual(report.failures, [
    { name: 'Same title · EPUB', reason: 'A file already exists at that location. Choose a new file name.' },
    { name: 'Metadata only', reason: 'No active file matches the export format.' },
  ])
  equal(await readFile(existing, 'utf8'), 'Keep existing bytes')
  deepEqual(await readFile(join(flat, 'Same title [1].pdf')), await readFile(pdf))
  deepEqual(await readFile(join(flat, 'Same title [2].pdf')), await readFile(pdf))

  const preferred = await exportSelectedBooks(client, [first.id, second.id], { format: 'preferred', layout: 'folders' }, folders, library)
  deepEqual(preferred, { books: 2, files: 2, failures: [] })
  deepEqual(await readdir(join(folders, 'Same title [1]')), ['Same title [1].epub'])
  deepEqual(await readFile(join(folders, 'Same title [1]', 'Same title [1].epub')), await readFile(epub))
  deepEqual(await readdir(join(folders, 'Same title [2]')), ['Same title [2].pdf'])

  const missing = await exportSelectedBooks(client, [second.id], { format: 'epub', layout: 'flat' }, flat, library)
  equal(missing.files, 0)
  equal(missing.failures.length, 1)
  await rejects(exportSelectedBooks(client, [first.id], { format: 'all', layout: 'folders' }, library, library), /outside/)
})

test('exports catalog-only metadata and only references cover files that were saved', async t => {
  const { XMLValidator } = require('fast-xml-parser')
  const { exportSelectedBooks } = require('../dist/desktop/desktop/book-export.js')
  const { parseBookExportRequest } = require('../dist/desktop/shared/contracts.js')
  const base = await mkdtemp(join(tmpdir(), 'passalibre-sidecars-'))
  const library = join(base, 'library')
  const flat = join(base, 'flat')
  const folders = join(base, 'folders')
  const epub = join(base, 'edition.epub')
  await Promise.all([mkdir(flat), mkdir(folders), makeEpub(epub)])
  const client = new LibraryClient(library)
  t.after(async () => {
    await client.stop()
    await rm(base, { recursive: true, force: true })
  })
  const { imported: [book] } = await client.call('importBooks', [epub])
  await client.call('editBook', book.id, { title: 'Catalog & edition', authors: ['Other Author'] })
  const empty = await client.call('createBook', { title: 'Metadata only', authors: ['Ada Grove'] })
  const metadataOnly = await exportSelectedBooks(client, [empty.id], {
    format: 'all', layout: 'flat', includeMetadata: true,
  }, flat, library)
  deepEqual(metadataOnly, { books: 1, files: 1, failures: [] })
  equal(XMLValidator.validate(await readFile(join(flat, 'Metadata only [2].opf'), 'utf8')), true)
  await rejects(async () => parseBookExportRequest([book.id], { format: 'all', layout: 'flat', includeCover: 'yes' }),
    /supported export options/)

  const stem = 'Catalog & edition [1]'
  const coverPath = join(flat, stem + '.png')
  await writeFile(coverPath, 'Existing cover')
  const options = { format: 'all', layout: 'flat', includeMetadata: true, includeCover: true }
  const collision = await exportSelectedBooks(client, [book.id], options, flat, library)
  equal(collision.files, 2)
  deepEqual(collision.failures.map(issue => issue.name), ['Catalog & edition · Cover'])
  const withoutCover = await readFile(join(flat, stem + '.opf'), 'utf8')
  equal(XMLValidator.validate(withoutCover), true)
  equal(withoutCover.includes('<guide>'), false)
  equal(withoutCover.includes('<dc:title>Catalog &amp; edition</dc:title>'), true)
  equal(await readFile(coverPath, 'utf8'), 'Existing cover')

  deepEqual(await exportSelectedBooks(client, [book.id], { ...options, layout: 'folders' }, folders, library),
    { books: 1, files: 3, failures: [] })
  const folder = join(folders, stem)
  const opf = await readFile(join(folder, stem + '.opf'), 'utf8')
  equal(XMLValidator.validate(opf), true)
  equal(opf.includes('href="' + encodeURIComponent(stem + '.png') + '"'), true)
  deepEqual(await readFile(join(folder, stem + '.png')), Buffer.from((await client.call('cover', book.id)).bytes))
  deepEqual(await readFile(join(folder, stem + '.epub')), await readFile(epub))
})

test('metadata networking persists its route, closes connections and evicts route-specific lookup results', async t => {
  const profile = await mkdtemp(join(tmpdir(), 'passalibre-proxy-'))
  t.after(() => rm(profile, { recursive: true, force: true }))
  const calls = []
  let route
  let clock = 0
  const session = {
    async setProxy(config) {
      calls.push(['setProxy', config])
      route = config.mode
    },
    async closeAllConnections() { calls.push(['close']) },
    async fetch(url, options) {
      calls.push(['fetch', url])
      equal(options.credentials, 'omit')
      equal(options.redirect, 'error')
      equal(options.signal.aborted, false)
      equal(options.cache, 'no-store')
      equal(options.referrerPolicy, 'no-referrer')
      equal(options.bypassCustomProtocolHandlers, true)
      return Response.json({ docs: [{ key: 'OL1W', title: route }] })
    },
  }
  const optionsFile = join(profile, 'network-proxy.json')
  const workspaceRoutes = []
  const runtimeRoutes = []
  const network = createMetadataNetwork(profile, session, () => clock, {
    sessions: [{
      async setProxy(config) { workspaceRoutes.push(config) },
      async closeAllConnections() { workspaceRoutes.push('closed') },
    }],
    async setRuntimeProxy(config) { runtimeRoutes.push(config) },
  })
  const query = { kind: 'title', title: 'A Private Title' }
  deepEqual(await network.getNetworkProxy(), { mode: 'system' })
  equal((await network.lookupBookMetadata(query))[0].title, 'system')
  equal((await network.lookupBookMetadata(query))[0].title, 'system')
  const custom = { mode: 'custom', url: 'socks5://127.0.0.1:9050' }
  deepEqual(await network.setNetworkProxy(custom), custom)
  deepEqual(JSON.parse(await readFile(optionsFile, 'utf8')), custom)
  clock += 1000
  equal((await network.lookupBookMetadata(query))[0].title, 'fixed_servers')
  clock += 1000
  await network.testMetadataConnection()
  deepEqual(calls.map(call => call[0]), ['setProxy', 'close', 'fetch', 'setProxy', 'close', 'fetch', 'fetch'])
  deepEqual(calls[0][1], { mode: 'system' })
  const customConfig = { mode: 'fixed_servers', proxyRules: custom.url, proxyBypassRules: '<-loopback>' }
  deepEqual(calls[3][1], customConfig)
  deepEqual(workspaceRoutes, [{ mode: 'system' }, 'closed', customConfig, 'closed'])
  deepEqual(runtimeRoutes, [{ mode: 'system' }, customConfig])
  equal(calls[6][1], 'https://openlibrary.org/search.json?title=Open+Library&fields=key&limit=1')
  equal(new URL(calls[5][1]).searchParams.get('title'), 'A Private Title')

  const reopened = createMetadataNetwork(profile, session, () => clock)
  deepEqual(await reopened.getNetworkProxy(), custom)
  deepEqual(calls.at(-2), ['setProxy', customConfig])
  deepEqual(await reopened.setNetworkProxy({ mode: 'direct' }), { mode: 'direct' })
  deepEqual(calls.at(-2), ['setProxy', { mode: 'direct' }])
  deepEqual(JSON.parse(await readFile(optionsFile, 'utf8')), { mode: 'direct' })
  deepEqual(await readdir(profile), ['network-proxy.json'])
})

test('metadata network keeps the previous route on persistence failure and can repair an invalid file', async t => {
  const profile = await mkdtemp(join(tmpdir(), 'passalibre-proxy-recovery-'))
  t.after(() => rm(profile, { recursive: true, force: true }))
  const file = join(profile, 'network-proxy.json')
  const routes = []
  const session = {
    async setProxy(config) { routes.push(config.mode) },
    async closeAllConnections() {},
    async fetch() { return Response.json({ docs: [] }) },
  }
  const network = createMetadataNetwork(profile, session)
  deepEqual(await network.getNetworkProxy(), { mode: 'system' })
  await mkdir(file)
  await rejects(network.setNetworkProxy({ mode: 'direct' }), /Could not save/)
  deepEqual(await network.getNetworkProxy(), { mode: 'system' })
  deepEqual(routes, ['system', 'direct', 'system'])
  deepEqual(await readdir(profile), ['network-proxy.json'])
  await network.testMetadataConnection()
  await rm(file, { recursive: true })
  await writeFile(file, '{malformed')

  const reopened = createMetadataNetwork(profile, session)
  deepEqual(await reopened.getNetworkProxy(), { mode: 'system' })
  await rejects(reopened.testMetadataConnection(), /Check and save your proxy settings/)
  deepEqual(routes, ['system', 'direct', 'system'])
  deepEqual(await reopened.setNetworkProxy({ mode: 'direct' }), { mode: 'direct' })
  await reopened.testMetadataConnection()
  deepEqual(JSON.parse(await readFile(file, 'utf8')), { mode: 'direct' })
})

test('metadata networking prevents route changes and connection tests during an active lookup', async t => {
  const profile = await mkdtemp(join(tmpdir(), 'passalibre-proxy-busy-'))
  t.after(() => rm(profile, { recursive: true, force: true }))
  const started = Promise.withResolvers()
  const reply = Promise.withResolvers()
  const network = createMetadataNetwork(profile, {
    async setProxy() {},
    async closeAllConnections() {},
    async fetch() { started.resolve(); return reply.promise },
  })
  const lookup = network.lookupBookMetadata({ kind: 'title', title: 'A Book' })
  await started.promise
  await rejects(network.setNetworkProxy({ mode: 'direct' }), /Wait for the current/)
  await rejects(network.testMetadataConnection(), /Wait for the current/)
  reply.resolve(Response.json({ docs: [] }))
  deepEqual(await lookup, [])
  deepEqual(await network.setNetworkProxy({ mode: 'direct' }), { mode: 'direct' })
})

test('included plugin credentials are session-only and Hardcover uses the configured metadata proxy', async t => {
  const profile = await mkdtemp(join(tmpdir(), 'passalibre-plugin-proxy-'))
  t.after(() => rm(profile, { recursive: true, force: true }))
  const file = join(profile, 'network-proxy.json')
  await writeFile(file, '{malformed')
  const calls = []
  let route
  const session = {
    async setProxy(config) { route = config.mode },
    async closeAllConnections() {},
    async fetch(url, options) {
      const { query } = JSON.parse(options.body)
      const authorization = new Headers(options.headers).get('authorization')
      calls.push({ url, authorization, route })
      if (authorization === 'Bearer rejected-token') return new Response(null, { status: 403 })
      return Response.json({ data: query.includes('TestHardcoverConnection') ? { books: [{ id: 1 }] } : { search: { ids: [] } } })
    },
  }
  const network = createMetadataNetwork(profile, session)
  const request = { kind: 'title', title: 'A Book' }
  await rejects(network.connectMetadataPlugin('hardcover', 'example-token'), /proxy settings/)
  deepEqual(calls, [])
  await network.setNetworkProxy({ mode: 'custom', url: 'http://127.0.0.1:9051' })
  await rejects(network.lookupPluginMetadata('unknown', request), /Unknown included plugin/)
  await rejects(network.lookupPluginMetadata('hardcover', request), /Connect the plugin/)
  await rejects(network.connectMetadataPlugin('hardcover', 'bad\nheader'), /valid API token/)
  deepEqual(calls, [])
  await network.connectMetadataPlugin('hardcover', 'Bearer example-token')
  equal(network.isMetadataPluginConnected('hardcover'), true)
  await rejects(network.connectMetadataPlugin('hardcover', 'rejected-token'), /authenticate/)
  deepEqual(await network.lookupPluginMetadata('hardcover', request), [])
  await network.disconnectMetadataPlugin('hardcover')
  equal(network.isMetadataPluginConnected('hardcover'), false)
  equal(createMetadataNetwork(profile, session).isMetadataPluginConnected('hardcover'), false)
  deepEqual(calls, ['example-token', 'rejected-token', 'example-token'].map(token => ({
    url: 'https://api.hardcover.app/v1/graphql', authorization: 'Bearer ' + token, route: 'fixed_servers',
  })))
  deepEqual(await readdir(profile), ['network-proxy.json'])
})

test('Hardcover browser sign-in sends its exchange and subsequent lookup through the saved proxy', async t => {
  const profile = await mkdtemp(join(tmpdir(), 'passalibre-browser-signin-'))
  t.after(() => rm(profile, { recursive: true, force: true }))
  const browser = Promise.withResolvers()
  const calls = []
  let route
  const network = createMetadataNetwork(profile, {
    async setProxy(config) { route = config.mode },
    async closeAllConnections() {},
    async fetch(url, options) {
      const headers = new Headers(options.headers)
      calls.push([url, route, headers.get('authorization'), options.redirect, options.cache])
      if (url.endsWith('/oauth2/token')) return Response.json({ access_token: 'session-token', token_type: 'Bearer', expires_in: 60 })
      return Response.json({ data: { search: { ids: [] } } })
    },
  }, undefined, {
    hardcoverOAuth: {
      clientId: 'test-public-client',
      async openExternal(url) { browser.resolve(new URL(url)) },
      useCustomCallback: () => true,
    },
  })
  await network.setNetworkProxy({ mode: 'custom', url: 'http://127.0.0.1:9051' })
  equal(network.isMetadataPluginBrowserSignInAvailable('hardcover'), true)
  const signIn = network.connectMetadataPluginWithBrowser('hardcover')
  const authorize = await browser.promise
  equal(authorize.origin, 'https://hardcover.app')
  const callback = new URL(authorize.searchParams.get('redirect_uri'))
  callback.search = new URLSearchParams({ code: 'example-code', state: authorize.searchParams.get('state'),
    iss: 'https://api.hardcover.app' }).toString()
  equal(network.acceptHardcoverCallback(callback.href), true)
  await signIn
  equal(network.isMetadataPluginConnected('hardcover'), true)
  deepEqual(await network.lookupPluginMetadata('hardcover', { kind: 'title', title: 'A book' }), [])
  await network.disconnectMetadataPlugin('hardcover')
  equal(network.isMetadataPluginConnected('hardcover'), false)
  deepEqual(calls, [
    ['https://api.hardcover.app/oauth2/token', 'fixed_servers', null, 'error', 'no-store'],
    ['https://api.hardcover.app/v1/graphql', 'fixed_servers', 'Bearer session-token', 'error', 'no-store'],
  ])
})

test('custom proxy addresses accept supported host and port pairs, not credentials or rule lists', () => {
  const { parseNetworkProxy } = require('../dist/desktop/shared/network-proxy.js')
  deepEqual(parseNetworkProxy({ mode: 'custom', url: ' HTTPS://Proxy.example:8443/ ' }),
    { mode: 'custom', url: 'https://proxy.example:8443' })
  deepEqual(parseNetworkProxy({ mode: 'custom', url: 'socks5://[::1]:9050' }),
    { mode: 'custom', url: 'socks5://[::1]:9050' })
  for (const url of ['http://user:pass@proxy.example:8080', 'http://proxy.example:0', 'https://proxy.example:65536',
    'http://proxy.example/path', 'http://proxy.example?test=1', 'http://proxy.example#x', 'http://a:8080;direct://',
    'file:///proxy.pac']) {
    throws(() => parseNetworkProxy({ mode: 'custom', url }), /Enter a proxy address/)
  }
})
