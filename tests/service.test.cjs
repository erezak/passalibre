const { test } = require('node:test')
const { deepEqual, equal, rejects } = require('node:assert/strict')
const { mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } = require('node:fs/promises')
const { basename, join } = require('node:path')
const { tmpdir } = require('node:os')
const { LibraryClient } = require('../dist/desktop/desktop/library-client.js')
const { createOpenLibraryLookup } = require('../dist/desktop/desktop/open-library.js')
const { saveBookCopy } = require('../dist/desktop/desktop/save-book-copy.js')
const { makeEpub } = require('./fixtures.cjs')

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
  deepEqual(edition, [{ title: 'Slow Reading', authors: ['John Miedema'], additional: {
    publisher: 'Litwin Books', publicationDate: '2009-03', pages: 80, tags: ['Reading'],
    identifiers: [{ type: 'isbn', value: isbn }, { type: 'isbn', value: '098020044X' }],
  } }])
  deepEqual(await lookup(isbnRequest), edition)
  const titleRequest = { kind: 'title', title: 'Slow Reading & Writing', author: 'John Miedema' }
  await rejects(lookup(titleRequest), /temporarily busy/)
  clock += 1000
  deepEqual(await lookup(titleRequest), [
    { title: 'Slow Reading', authors: ['John Miedema'], firstPublished: 2001, additional: { tags: ['Reading'] } },
    { title: 'Slow Reading Revisited', additional: {} },
  ])
  deepEqual(calls, [
    'https://openlibrary.org/api/books?bibkeys=ISBN%3A9780980200447&jscmd=data&format=json',
    'https://openlibrary.org/search.json?title=Slow+Reading+%26+Writing&author=John+Miedema&fields=key%2Ctitle%2Cauthor_name%2Cfirst_publish_year%2Csubject&limit=6',
  ])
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
