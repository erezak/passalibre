const assert = require('node:assert/strict')
const { test } = require('node:test')
const { findBookCovers: searchCovers } = require('../dist/desktop/desktop/cover-download.js')
const { createCoverProvider } = require('../dist/desktop/desktop/plugins/google-books.js')
const findBookCovers = (fetcher, book) => searchCovers(fetcher, book, [{ name: 'Google Books', load: createCoverProvider }])

const image = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAACgAAAAyCAAAAAAL2MZMAAAAHklEQVR4nGNoIBIwjCocVTiqcFThqMJRhaMKh49CANqe6C5ZUIFaAAAAAElFTkSuQmCC', 'base64')
const placeholder = Buffer.from('R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=', 'base64')
const png = () => new Response(image, { headers: { 'Content-Type': 'image/png' } })
const book = { title: 'The Example', authors: ['A. Writer', 'B. Writer'], additional: {} }
const isbnBook = {
  ...book,
  additional: { identifiers: [
    { type: 'isbn', value: '0140328726' },
    { type: 'ISBN-13', value: '978-0-14-032872-1' },
  ] },
}

function volume(id, info) {
  return { id, volumeInfo: { ...info, imageLinks: { thumbnail: 'https://untrusted.example/cover' } } }
}

test('cover lookup prefers ISBN-13 and accepts its ISBN-10 equivalent', async () => {
  const hits = []
  const result = await findBookCovers(async (url, options) => {
    hits.push(url.href)
    assert.equal(options.credentials, 'omit')
    if (url.hostname === 'www.googleapis.com') {
      assert.equal(url.searchParams.get('q'), 'isbn:9780140328721')
      return Response.json({ items: [
        volume('other', { industryIdentifiers: [{ type: 'ISBN_13', identifier: '9780345391803' }] }),
        volume('good_ID', { industryIdentifiers: [{ type: 'ISBN_10', identifier: '0140328726' }] }),
      ] })
    }
    return png()
  }, isbnBook)
  assert.deepEqual(hits.map(hit => new URL(hit).hostname), ['covers.openlibrary.org', 'www.googleapis.com', 'books.google.com'])
  assert.match(hits[0], /\/isbn\/9780140328721-L\.jpg\?default=false$/)
  assert.equal(new URL(hits[2]).searchParams.get('id'), 'good_ID')
  assert.deepEqual(result.unavailable, [])
  assert.deepEqual(result.candidates.map(({ source, mime, width, height }) => ({ source, mime, width, height })), [
    { source: 'Open Library', mime: 'image/png', width: 40, height: 50 },
    { source: 'Google Books', mime: 'image/png', width: 40, height: 50 },
  ])
  assert.deepEqual(Buffer.from(result.candidates[0].bytes), image)
})

test('title lookup requires exact normalized title and author set and survives a provider error', async () => {
  const result = await findBookCovers(async url => {
    if (url.hostname === 'openlibrary.org') return Response.json({ docs: [
      { title: 'The Example', author_name: ['A. Writer'], cover_i: 10 },
      { title: 'The Examples', author_name: ['A. Writer', 'B. Writer'], cover_i: 11 },
      { title: 'THE  EXAMPLE', author_name: ['B. Writer', 'a. Writer'], cover_i: 12 },
    ] })
    if (url.hostname === 'www.googleapis.com') return new Response(null, { status: 429 })
    assert.equal(url.pathname, '/b/id/12-L.jpg')
    return png()
  }, book)
  assert.deepEqual(result.unavailable, ['Google Books'])
  assert.equal(result.candidates[0].source, 'Open Library')
})

test('cover lookup allows an Archive cover redirect and rejects arbitrary targets', async () => {
  for (const [target, permitted] of [
    ['https://archive.org/download/l_covers_0012/l_covers_0012_05.zip/0012054527-L.jpg', true],
    ['https://archive.org/download/l_covers_0012/other.zip/0012054527-L.jpg', false],
    ['https://archive.org.evil.example/download/l_covers_0012/l_covers_0012_05.zip/0012054527-L.jpg', false],
  ]) {
    const storage = 'https://ia601601.us.archive.org/view_archive.php?archive=/25/items/l_covers_0012/l_covers_0012_05.zip&file=0012054527-L.jpg'
    const hits = []
    const result = await findBookCovers(async (url, options) => {
      hits.push(url.href)
      if (url.hostname === 'www.googleapis.com') return Response.json({ totalItems: 0 })
      assert.equal(options.redirect, 'manual')
      if (url.hostname === 'covers.openlibrary.org') return Response.redirect(target, 302)
      if (url.hostname === 'archive.org') return Response.redirect(storage, 302)
      assert.equal(url.href, storage)
      return png()
    }, isbnBook)
    assert.equal(hits.includes(target), permitted)
    assert.equal(hits.includes(storage), permitted)
    assert.equal(result.candidates.length, permitted ? 1 : 0)
    assert.deepEqual(result.unavailable, permitted ? [] : ['Open Library'])
  }
})

test('cover lookup rejects streamed oversize, invalid MIME and tiny placeholders', async () => {
  for (const [cover, unavailable] of [
    [() => new Response(new ReadableStream({ start(controller) {
      controller.enqueue(new Uint8Array(4 * 1024 * 1024))
      controller.enqueue(new Uint8Array(1))
      controller.close()
    } }), { headers: { 'Content-Type': 'image/png' } }), ['Open Library']],
    [() => new Response(image, { headers: { 'Content-Type': 'image/jpeg' } }), ['Open Library']],
    [() => new Response(placeholder, { headers: { 'Content-Type': 'image/gif' } }), []],
  ]) {
    const result = await findBookCovers(async url => url.hostname === 'www.googleapis.com'
      ? Response.json({ totalItems: 0 }) : cover(), isbnBook)
    assert.deepEqual(result, { candidates: [], unavailable })
  }
})

test('the picker receives multiple covers from an enabled provider and ignores unapproved image hosts', async () => {
  const hits = []
  const fetcher = async url => {
    hits.push(url.hostname)
    if (url.hostname === 'covers.openlibrary.org') return new Response(null, { status: 404 })
    return png()
  }
  const provider = () => ({
    name: 'Example provider',
    imageHosts: ['images.example.com'],
    search: async query => {
      assert.deepEqual(query, { isbn: '9780140328721' })
      return [
        'https://images.example.com/one',
        'https://other.example.com/ignored',
        'https://images.example.com/two',
        'https://images.example.com/one',
      ]
    },
  })
  const core = await searchCovers(fetcher, isbnBook)
  assert.deepEqual(core.candidates, [])
  const result = await searchCovers(fetcher, isbnBook, [{ name: 'Example provider', load: provider }])
  assert.deepEqual(hits, ['covers.openlibrary.org', 'covers.openlibrary.org', 'images.example.com', 'images.example.com'])
  assert.deepEqual(result.candidates.map(candidate => candidate.source), ['Example provider', 'Example provider'])
  assert.deepEqual(result.unavailable, [])
})
