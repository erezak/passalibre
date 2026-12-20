const { createHash } = require('node:crypto')
const { createServer } = require('node:http')
const { mkdtemp, readFile, rm } = require('node:fs/promises')
const { tmpdir } = require('node:os')
const { join } = require('node:path')
const { test } = require('node:test')
const { deepEqual, equal, match, ok, rejects, throws } = require('node:assert/strict')
const { Catalog } = require('../dist/desktop/library/catalog.js')
const { booklaneSection } = require('../dist/desktop/library/epub-reader.js')
const { planBooklaneSync, createBooklaneLibrarySync } = require('../dist/desktop/desktop/plugins/booklane-library-sync.js')
const { createBooklanePeer } = require('../dist/desktop/desktop/plugins/booklane-transport.js')
const { parseBooklaneSyncSnapshot } = require('../dist/desktop/shared/booklane-sync.js')
const { makeEpub } = require('./fixtures.cjs')

const code = '1234567890abcdef1234567890abcdef'
const edition = (id, title, sha256, opts = {}) => ({
  id, book: { title, authors: ['Ada Grove'], edition: 'Print', ...opts },
  ...(sha256 ? { sha256, byteLength: 80 } : {}),
})

test('scopes Booklane copies using both full identities and unchanged source digests', () => {
  const left = [
    edition('send', 'Send', '1'),
    edition('attached', 'Shared', '2'),
    edition('missing', 'Shared'),
    edition('pdf-only', 'Attach'),
    edition('trash', 'Trash', undefined),
  ]
  left[4].epubInTrash = true
  const right = [
    edition('known', 'Shared', '2'),
    edition('phone-attach', 'Attach', '3'),
    edition('phone-only', 'Receive', '4'),
    edition('phone-trash', 'Trash', '5'),
    edition('in-trash', 'Previously removed', '6'),
  ]
  const chosen = planBooklaneSync(left, right, ['send', 'missing', 'pdf-only', 'trash'], ['.epub:6'])
  deepEqual(chosen.pairs.map(pair => [pair.local?.id, pair.remote?.id, pair.copy]), [
    ['send', undefined, 'booklane'], ['pdf-only', 'phone-attach', 'desktop'],
  ])
  ok(chosen.conflicts.some(text => text.includes('Shared')))
  ok(chosen.conflicts.some(text => text.includes('Trash')))
  const all = planBooklaneSync(left, right, undefined, ['.epub:6'])
  ok(all.pairs.some(pair => !pair.local && pair.remote?.id === 'phone-only'))
  ok(!all.pairs.some(pair => pair.remote?.id === 'in-trash'))

  const desktop = [edition('desktop-isbn', 'One Title', 'a', { isbn: ['9780140328721'] })]
  const phone = [edition('android-isbn', 'Alternate Title', 'b', { isbn: ['9780140328721'] })]
  const paired = planBooklaneSync(desktop, phone, undefined, [])
  equal(paired.pairs[0].remote.id, 'android-isbn')
  equal(paired.pairs[0].copy, undefined)
  match(paired.conflicts[0], /different EPUB/)
})

test('rejects malformed Booklane USB snapshots before selecting files', () => {
  const book = { ...edition('phone_book', 'Book', 'a'.repeat(64)), progress: null }
  deepEqual(parseBooklaneSyncSnapshot({ version: 1, books: [book] })[0].book.title, 'Book')
  for (const books of [[book, book], [{ ...book, id: '../book' }],
    [{ ...book, sha256: book.sha256 + '\n' }], [{ ...book, byteLength: 0 }],
    [{ ...book, progress: { section: -1, sectionSha256: book.sha256 } }]]) {
    throws(() => parseBooklaneSyncSnapshot({ version: 1, books }), /invalid/i)
  }
  throws(() => parseBooklaneSyncSnapshot({ version: 2, books: [book] }), /compatible/)
})

test('desktop previews and applies both EPUB and progress directions through the Booklane HTTP protocol', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'passalibre-booklane-sync-test-'))
  const catalog = await Catalog.open(join(directory, 'library'))
  const phones = new Map()
  const requests = []
  const digest = bytes => createHash('sha256').update(bytes).digest('hex')
  let holdDownload
  let corrupt
  let uploadStatus
  const server = createServer(async (request, response) => {
    try {
      requests.push([request.method, request.url])
      equal(request.headers.authorization, 'Bearer ' + code)
      if (request.method === 'GET' && request.url === '/v1/library') {
        response.setHeader('Content-Type', 'application/json')
        return response.end(JSON.stringify({ version: 1, books: [...phones.values()].map(({ bytes, ...book }) => book) }))
      }
      const [, id, action] = /^\/v1\/books\/([a-z0-9_-]+)\/(epub|progress)$/.exec(request.url)
      if (request.method === 'GET' && action === 'epub') {
        await holdDownload?.()
        const phone = phones.get(id)
        equal(request.headers['if-match'], '"' + phone.sha256 + '"')
        response.setHeader('Content-Length', phone.byteLength)
        return response.end(corrupt === id ? Buffer.alloc(phone.byteLength) : phone.bytes)
      }
      const body = []
      for await (const chunk of request) body.push(chunk)
      const bytes = Buffer.concat(body)
      if (request.method === 'PUT' && action === 'epub') {
        if (uploadStatus) return response.writeHead(uploadStatus).end()
        equal(digest(bytes), id)
        equal(request.headers['content-type'], 'application/epub+zip')
        phones.set('uploaded', { id: 'uploaded', sha256: id, byteLength: bytes.length,
          book: { title: 'Desktop book', authors: ['Ada Grove'] }, progress: null, bytes })
      } else {
        equal(request.method, 'PUT')
        const value = JSON.parse(bytes)
        const phone = phones.get(id)
        equal(value.expectedSha256, phone.sha256)
        deepEqual(value.expectedProgress, phone.progress)
        equal(value.sourceSha256, phone.sha256)
        phone.progress = value.progress
      }
      response.writeHead(204).end()
    } catch (error) {
      t.diagnostic(String(error))
      response.writeHead(500).end()
    }
  })
  try {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
    const addPhone = async (id, title, progress) => {
      const path = join(directory, id + '.epub')
      await makeEpub(path, { title })
      const bytes = await readFile(path)
      const section = await booklaneSection(path, { index: 0 })
      phones.set(id, { id, sha256: digest(bytes), byteLength: bytes.length,
        book: { title, authors: ['Ada Grove'] },
        progress: progress ? { section: 0, sectionSha256: section.digest } : null, bytes })
      return { path, sha256: digest(bytes), sectionSha256: section.digest }
    }

    const desktop = await addPhone('desktop_seed', 'Desktop book', false)
    phones.delete('desktop_seed')
    const { imported: [local] } = await catalog.importBooks([desktop.path])
    const mobile = await addPhone('only_mobile', 'Mobile book', true)
    await addPhone('later', 'Later book', false)
    const attach = await addPhone('attach_mobile', 'Attach book', false)
    phones.get('attach_mobile').book.edition = 'First'
    const entry = catalog.createBook({
      title: 'Attach book', authors: ['Ada Grove'], additional: { identifiers: [{ type: 'edition', value: 'First' }] },
    })
    let transport = 'usb1'
    const catalogClient = { call: (method, ...args) => Promise.resolve(catalog[method](...args)) }
    const sync = createBooklaneLibrarySync(catalogClient, () => 'test-adb',
      async (_tool, _serial, key, run) => run(createBooklanePeer(server.address().port, key), transport))
    const positions = [{ id: local.id, sha256: desktop.sha256, section: 0 }]

    const single = await sync.preview('serial', code, [local.id], positions)
    equal(single.toBooklane[0].title, 'Desktop book')
    deepEqual(single.toDesktop, [])
    ok(requests.every(([method]) => method === 'GET'))
    transport = 'usb2'
    await rejects(sync.apply(single.token, [], [single.toBooklane[0].id]), /connection changed/)
    transport = 'usb1'

    uploadStatus = 400
    const rejected = await sync.preview('serial', code, [local.id], positions)
    const uploadFailure = await sync.apply(rejected.token, [], [rejected.toBooklane[0].id])
    equal(uploadFailure.sent, 0)
    match(uploadFailure.failures[0].reason, /accept the EPUB from Passalibre \(HTTP 400\)/)
    uploadStatus = undefined

    const all = await sync.preview('serial', code, undefined, positions)
    const toMobile = all.toBooklane[0]
    const toDesktop = all.toDesktop.find(book => book.title === 'Mobile book')
    const toAttach = all.toDesktop.find(book => book.title === 'Attach book')
    ok(toDesktop && toAttach)
    const progress = [{ id: toMobile.id, direction: 'booklane' }, { id: toDesktop.id, direction: 'desktop' }]
    await rejects(sync.apply(all.token, progress, [toDesktop.id]), /destination EPUB/)
    const result = await sync.apply(all.token, progress, [toDesktop.id, toMobile.id, toAttach.id])
    deepEqual(result.failures, [])
    deepEqual([result.received, result.attached, result.sent, result.progressSent], [1, 1, 1, 1])
    equal(result.desktopPositions[0].sha256, mobile.sha256)
    equal(result.desktopPositions[0].section, 0)
    equal(phones.get('uploaded').progress.sectionSha256, desktop.sectionSha256)
    equal(digest(await readFile(await catalog.original(entry.id, 'epub'))), attach.sha256)
    equal(catalog.workspace().bookCount, 3)
    equal(catalog.books('Later book').length, 0)

    const last = await sync.preview('serial', code, undefined, positions)
    const later = last.toDesktop.find(book => book.title === 'Later book')
    corrupt = 'later'
    const failed = await sync.apply(last.token, [], [later.id])
    equal(failed.received, 0)
    equal(failed.failures.length, 1)
    equal(catalog.workspace().bookCount, 3)
    await rejects(sync.apply(last.token, [], [later.id]), /Preview/)

    corrupt = undefined
    await addPhone('another', 'Another book', false)
    await addPhone('third', 'Third book', false)
    const remaining = await sync.preview('serial', code, undefined, positions)
    equal(remaining.toDesktop.length, 3)
    const queued = []
    holdDownload = () => new Promise(resolve => queued.push(resolve))
    async function until(predicate) {
      const deadline = Date.now() + 2000
      while (!predicate()) {
        if (Date.now() > deadline) throw new Error('Timed out waiting for Booklane sync')
        await new Promise(resolve => setTimeout(resolve, 5))
      }
    }
    const applying = sync.apply(remaining.token, [], remaining.toDesktop.map(({ id }) => id))
    try {
      await until(() => queued.length === 1)
      sync.control('pause')
      equal(sync.activity().state, 'pausing')
      queued[0]()
      await until(() => sync.activity()?.state === 'paused')
      equal(queued.length, 1)
      sync.control('resume')
      await until(() => queued.length === 2)
      sync.control('stop')
      equal(sync.activity().state, 'stopping')
      queued[1]()
      const stopped = await applying
      equal(stopped.stopped, true)
      equal(stopped.received, 2)
      equal(queued.length, 2)
      equal(sync.activity(), null)
    } finally {
      holdDownload = undefined
      sync.control('stop')
      queued.forEach(release => release())
      await applying.catch(() => {})
    }
  } finally {
    await new Promise(resolve => server.close(resolve))
    catalog.close()
    await rm(directory, { recursive: true, force: true })
  }
})
