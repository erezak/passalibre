const { test } = require('node:test')
const assert = require('node:assert/strict')
const { mkdtemp, readFile, rm, writeFile } = require('node:fs/promises')
const { tmpdir } = require('node:os')
const { join } = require('node:path')
const { createHash } = require('node:crypto')
const { createOneDriveMigration } = require('../dist/desktop/desktop/onedrive-migration.js')
const { createOneDriveGraph } = require('../dist/desktop/desktop/onedrive-graph.js')

test('OneDrive migration previews before writing, merges exact files, verifies readback and retries safely', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'passalibre-onedrive-test-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const localPath = join(dir, 'local.epub')
  const content = Buffer.from('same edition bytes')
  await writeFile(localPath, content)
  const local = { id: 'one', title: 'Local title', authors: ['Reader'], lastModified: '1',
    additional: { tags: ['Local'] }, formats: ['epub'], hasCover: false }
  const client = { async call(method) {
    if (method === 'bookPage') return { books: [local], total: 1 }
    if (method === 'bookDetails') return local
    if (method === 'original') return localPath
    assert.fail(method)
  } }
  const folder = { id: 'source', name: 'My books', folder: true, size: 0 }
  const source = { id: 'source-book', name: 'Cloud title.epub', folder: false, size: content.length, etag: 'v1' }
  const app = { id: 'app', name: 'Passalibre', folder: true, size: 0 }
  const items = new Map([[folder.id, folder], [source.id, source], [app.id, app]])
  const files = new Map([[source.id, content]])
  const children = new Map([[folder.id, [source]], [app.id, []]])
  let uploads = 0
  let failReadback = true
  const graph = {
    async get(id) { return items.get(id) },
    async list(id) { return children.get(id) ?? [] },
    async appFolder() { return app },
    async childFolder(id, name) {
      const found = children.get(id).find(item => item.name === name)
      if (found) return found
      const entry = { id: name, folder: true, name, size: 0 }
      children.get(id).push(entry)
      children.set(entry.id, [])
      return entry
    },
    async download(item, path) {
      let bytes = files.get(item.id)
      if (path) await writeFile(path, bytes)
      if (failReadback && !path && item.name.endsWith('.epub')) bytes = Buffer.from('corrupted')
      return { size: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') }
    },
    async upload(parent, name, path, size) {
      uploads++
      const item = { id: name, name, size, folder: false }
      files.set(item.id, await readFile(path))
      children.get(parent).push(item)
      return item
    },
  }
  const migration = createOneDriveMigration(graph, client)
  const review = await migration.preview(folder.id)
  assert.deepEqual({ ...review, token: undefined }, {
    folder: 'My books', calibre: false, localFiles: 1, remoteFiles: 1, skipped: 0, possibleMatches: [], token: undefined,
  })
  assert.equal(uploads, 0)
  await assert.rejects(migration.apply('wrong-approval'), /Review/)
  local.lastModified = '2'
  await assert.rejects(migration.apply(review.token), /changed/)
  local.lastModified = '1'
  await assert.rejects(migration.apply(review.token), /failed verification/)
  assert.equal(children.get('Library').some(item => item.name.endsWith('.json')), false)
  failReadback = false
  assert.deepEqual(await migration.apply(review.token), { books: 1, files: 1, folder: 'Library' })
  assert.equal(uploads, 2)
  const manifest = [...files].find(([name]) => name.endsWith('.json'))[1]
  const catalog = JSON.parse(manifest)
  assert.equal(catalog.books[0].book.title, 'Local title')
  assert.equal(catalog.books[0].alternateMetadata[0].title, 'Cloud title')
  assert.deepEqual(await readFile(localPath), content)
  assert.equal(children.get(folder.id)[0], source)
  assert.deepEqual(await migration.backupLocal(), { books: 1, files: 1, folder: 'Library' })
  const manifests = [...files].filter(([name]) => name.endsWith('.json'))
  assert.equal(manifests.length, 2)
  const backup = JSON.parse(manifests[1][1])
  assert.equal(backup.books[0].book.title, 'Local title')
  assert.equal(backup.books[0].alternateMetadata, undefined)
  assert.equal(uploads, 3)
})

test('Graph confines bearer authorization to Graph and verifies a OneDrive transfer without forwarding the bearer', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'passalibre-graph-test-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const path = join(dir, 'book.epub')
  const bytes = Buffer.from('ebook data')
  await writeFile(path, bytes)
  const json = (body, status) => new Response(JSON.stringify(body), { status })
  const calls = []
  let downloadLocation = 'https://my.microsoftpersonalcontent.com/personal/example/_layouts/15/download.aspx?token=fixture'
  const graph = createOneDriveGraph(async (url, init) => {
    calls.push(String(url))
    const parsed = new URL(url)
    if (parsed.hostname === 'graph.microsoft.com') {
      assert.equal(new Headers(init.headers).get('authorization'), 'Bearer test-token')
      if (parsed.pathname.endsWith('/createUploadSession')) {
        const request = JSON.parse(init.body)
        assert.equal(request.item['@microsoft.graph.conflictBehavior'], 'fail')
        return json({ uploadUrl: 'https://upload.1drv.com/upload' })
      }
      return json({ id: 'copy', size: bytes.length, eTag: 'v1' })
    }
    assert.equal(new Headers(init.headers).has('authorization'), false)
    if (parsed.hostname === 'upload.1drv.com') {
      assert.deepEqual(init.body, bytes)
      return json({ id: 'copy', size: bytes.length, eTag: 'v1', name: 'book.epub' }, 201)
    }
    return new Response(bytes)
  }, async () => 'test-token', async (url, authorization) => {
    calls.push(String(url))
    assert.equal(url.href, 'https://graph.microsoft.com/v1.0/me/drive/items/copy/content')
    assert.equal(authorization, 'Bearer test-token')
    return downloadLocation
  })
  const item = await graph.upload('parent', 'book.epub', path, bytes.length)
  const verified = await graph.download(item)
  assert.equal(verified.sha256, createHash('sha256').update(bytes).digest('hex'))
  assert.equal(calls.length, 5)
  downloadLocation = 'https://my.microsoftpersonalcontent.com.example.org/file?token=private-fixture'
  await assert.rejects(graph.download(item), error => {
    assert.match(error.message, /unrecognized transfer host \(my\.microsoftpersonalcontent\.com\.example\.org\)/)
    assert.doesNotMatch(error.message, /private-fixture/)
    return true
  })
  assert.equal(calls.length, 7)
})

test('OneDrive reports file counts while it is still waiting for folder pages', async () => {
  const folder = { id: 'source', name: 'My books', folder: true, size: 0 }
  const book = { id: 'book', name: 'Book.epub', folder: false, size: 10 }
  const pageSeen = Promise.withResolvers()
  const resume = Promise.withResolvers()
  const graph = {
    async get() { return folder },
    async list(_id, onPage) {
      onPage([book])
      pageSeen.resolve()
      await resume.promise
      return [book]
    },
  }
  const client = { async call() { return { books: [], total: 0 } } }
  const migration = createOneDriveMigration(graph, client)
  const preview = migration.preview(folder.id)
  await pageSeen.promise
  assert.deepEqual(migration.scanProgress(), { phase: 'scanning', foldersScanned: 0, filesFound: 1 })
  resume.resolve()
  assert.equal((await preview).remoteFiles, 1)
  assert.equal(migration.scanProgress(), null)
})

test('OneDrive counts completed copy outcomes while the next file is downloading', async () => {
  const folder = { id: 'source', name: 'Books', folder: true, size: 0 }
  const books = ['One.epub', 'Two.epub'].map(name => ({ id: name, name, folder: false, size: 10 }))
  const secondStarted = Promise.withResolvers()
  const resume = Promise.withResolvers()
  const graph = {
    async get() { return folder },
    async list() { return books },
    async download(item) {
      if (item.id === 'Two.epub') {
        secondStarted.resolve()
        await resume.promise
        throw new Error('Download failed')
      }
    },
  }
  const client = { async call(method) {
    if (method === 'bookPage') return { books: [], total: 0 }
    assert.equal(method, 'importManagedBook')
    return { id: 'local', imported: true }
  } }
  const migration = createOneDriveMigration(graph, client)
  const { token } = await migration.preview(folder.id)
  const copy = migration.copyLocally(token)
  try {
    await secondStarted.promise
    assert.deepEqual(migration.copyProgress(),
      { total: 2, copied: 1, existing: 0, skipped: 0, failed: 0, currentFile: 'Two.epub' })
  } finally {
    resume.resolve()
  }
  assert.equal((await copy).failed, 1)
  assert.equal(migration.copyProgress(), null)
})

test('resumes a persisted OneDrive copy without downloading previously completed files', async t => {
  const profile = await mkdtemp(join(tmpdir(), 'passalibre-onedrive-copy-'))
  t.after(() => rm(profile, { recursive: true, force: true }))
  const folder = { id: 'source', name: 'Books', folder: true, size: 0 }
  const items = ['One.epub', 'Two.epub'].map(name => ({ id: name, name, folder: false, size: 10 }))
  let account = 'account-1'
  let fail = true
  const downloads = []
  const graph = {
    async get() { return folder },
    async list() { return items },
    async download(item) {
      downloads.push(item.id)
      if (item.id === 'Two.epub' && fail) throw new Error('403 https://example.invalid/file?private-test-token')
    },
  }
  let imported = 0
  const client = { async call(method) {
    if (method === 'bookPage') return { books: [], total: 0 }
    assert.equal(method, 'importManagedBook')
    return { id: 'book-' + ++imported, imported: true }
  } }
  const config = { profile, account: async () => account }
  const initial = createOneDriveMigration(graph, client, config)
  const { token } = await initial.preview(folder.id)
  assert.equal((await initial.copyLocally(token)).failed, 1)
  const restored = createOneDriveMigration(graph, client, config)
  const { current, history } = await restored.status()
  assert.equal(current.state, 'partial')
  assert.equal(current.copied, 1)
  assert.equal(current.failed, 1)
  assert.deepEqual(current.failures, [{ file: 'Two.epub', stage: 'download', reason: 'OneDrive denied access to the file.' }])
  assert.doesNotMatch(JSON.stringify(current), /private-test-token/)
  assert.deepEqual(history, [])
  account = 'account-2'
  assert.deepEqual(await restored.status(), { current: null, history: [] })
  await assert.rejects(restored.resumeCopy(), /no saved/)
  account = 'account-1'
  fail = false
  assert.deepEqual(await restored.resumeCopy(), { books: 2, files: 2, folder: 'your Passalibre library',
    existing: 0, skipped: 0, failed: 0 })
  assert.deepEqual(downloads, ['One.epub', 'Two.epub', 'Two.epub'])
  const complete = await restored.status()
  assert.equal(complete.current, null)
  assert.equal(complete.history[0].id, current.id)
  assert.equal(complete.history[0].state, 'completed')
  assert.equal(complete.history[0].failures, undefined)
})

test('OneDrive reports distinct import failures without exposing raw exception details', async () => {
  const folder = { id: 'source', name: 'Books', folder: true, size: 0 }
  const messages = new Map([
    ['Invalid XML.epub', 'Invalid EPUB XML.'],
    ['Wrong file.epub', 'Invalid EPUB media type.'],
    ['Private.epub', 'Unrecognized error from https://example.org/?token=private-fixture'],
  ])
  const graph = {
    async get() { return folder },
    async list() { return [...messages.keys()].map(name => ({ id: name, name, folder: false, size: 10 })) },
    async download() {},
  }
  const client = { async call(method, file) {
    if (method === 'bookPage') return { books: [], total: 0 }
    assert.equal(method, 'importManagedBook')
    throw new Error(messages.get(require('node:path').basename(file)))
  } }
  const migration = createOneDriveMigration(graph, client)
  const { token } = await migration.preview(folder.id)
  const result = await migration.copyLocally(token)
  assert.deepEqual(result.failures, [
    { file: 'Invalid XML.epub', stage: 'import', reason: 'The EPUB package contains invalid XML.' },
    { file: 'Wrong file.epub', stage: 'import', reason: 'The ZIP file does not identify itself as an EPUB.' },
    { file: 'Private.epub', stage: 'import', reason: 'Passalibre could not import the downloaded file.' },
  ])
})
