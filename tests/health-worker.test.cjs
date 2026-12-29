const { test } = require('node:test')
const { equal, deepEqual, ok, rejects } = require('node:assert/strict')
const { mkdtemp, readFile, rm, unlink } = require('node:fs/promises')
const { join } = require('node:path')
const { tmpdir } = require('node:os')
const { setTimeout: delay } = require('node:timers/promises')
const { LibraryClient } = require('../dist/desktop/desktop/library-client.js')
const { makeEpub } = require('./fixtures.cjs')

async function wait(client, previous) {
  for (let attempt = 0; attempt < 200; attempt++) {
    const status = await client.call('healthStatus')
    equal(status.error, undefined)
    if (!status.progress && status.revision > previous) return status.revision
    await delay(50)
  }
  throw new Error('Health scan timed out.')
}

test('worker preserves originals and dismissals, reconciles edits, missing files and Trash across restarts', async t => {
  const root = await mkdtemp(join(tmpdir(), 'passalibre-health-'))
  const folder = join(root, 'library')
  let client = new LibraryClient(folder)
  t.after(async () => { await client.stop(); await rm(root, { recursive: true, force: true }) })
  const path = join(root, 'sample.epub')
  await makeEpub(path)
  const bytes = await readFile(path)
  const [book] = (await client.call('importBooks', [path])).imported
  const managed = await client.call('original', book.id)
  const other = await client.call('createBook', { title: book.title, authors: book.authors })
  await client.call('scanHealth')
  let revision = await wait(client, 0)
  const report = await client.call('healthReport')
  equal(report.books.length, 2)
  equal(report.findings.some(item => item.category === 'files'), false)
  ok(report.findings.some(item => item.category === 'duplicates'))
  const item = report.findings.find(item => item.code === 'missing-cover' && item.bookIds.includes(other.id))
  await client.call('dismissHealth', item.key, true)
  await rejects(client.call('dismissHealth', '0'.repeat(64), true))
  await client.call('editBooks', [book.id, other.id], { languages: ['fr'] })
  revision = await wait(client, revision + 1)
  equal((await client.call('healthReport')).findings.some(item => item.code === 'missing-language'), false)
  deepEqual(await readFile(managed), bytes)
  deepEqual(await readFile(path), bytes)
  await unlink(managed)
  await client.call('scanHealth')
  await wait(client, revision)
  await client.stop()
  client = new LibraryClient(folder)
  const restored = await client.call('healthReport')
  ok(restored.findings.some(item => item.code === 'unavailable-epub'))
  equal(restored.findings.find(row => row.key === item.key).dismissed, true)
  await client.call('dismissHealth', item.key, false)
  await client.call('moveBooksToTrash', [book.id])
  await wait(client, 1)
  const active = await client.call('healthReport')
  equal(active.books.length, 1)
  equal(active.findings.some(item => item.category === 'duplicates' || item.category === 'files' || item.dismissed), false)
})

test('only enabled plugin findings appear, malformed contributions are isolated', async t => {
  const folder = await mkdtemp(join(tmpdir(), 'passalibre-health-provider-'))
  const client = new LibraryClient(folder)
  t.after(async () => { await client.stop(); await rm(folder, { recursive: true, force: true }) })
  const book = await client.call('createBook', { title: 'Test', authors: [] })
  const publish = value => client.call('setPluginBookFields', book.id, 'hardcover', { 'library-health': value })
  const integrations = async enabled => (await client.call('healthReport', enabled)).findings.filter(item => item.category === 'integrations')
  await publish(JSON.stringify({ code: 'unmatched', severity: 'suggestion', message: 'No match' }))
  equal((await integrations([])).length, 0)
  equal((await integrations(['hardcover']))[0].code, 'hardcover.unmatched')
  await publish('bad JSON')
  equal((await integrations(['hardcover'])).length, 0)
})

test('a stale bulk preview rolls back the entire correction', async t => {
  const folder = await mkdtemp(join(tmpdir(), 'passalibre-health-preview-'))
  const client = new LibraryClient(folder)
  t.after(async () => { await client.stop(); await rm(folder, { recursive: true, force: true }) })
  const first = await client.call('createBook', { title: 'First', authors: [] })
  const second = await client.call('createBook', { title: 'Second', authors: [] })
  const ids = [first.id, second.id]
  await delay(10)
  await client.call('editBooks', [second.id], { languages: ['de'] })
  await rejects(client.call('editBooks', ids, {
    languages: ['en'], expectedModified: [first.lastModified, second.lastModified],
  }), /selected book changed/)
  equal((await client.call('bookDetails', first.id)).additional.languages, undefined)
  deepEqual((await client.call('bookDetails', second.id)).additional.languages, ['de'])
})

test('5,000 records with missing managed copies do not create false file matches', async t => {
  const { DatabaseSync } = require('node:sqlite')
  const { Catalog, bookStoragePath } = require('../dist/desktop/library/catalog.js')
  const folder = await mkdtemp(join(tmpdir(), 'passalibre-health-scale-'))
  t.after(() => rm(folder, { recursive: true, force: true }))
  const catalog = await Catalog.open(folder)
  catalog.close()
  const db = new DatabaseSync(join(folder, 'catalog.sqlite'))
  try {
    const book = db.prepare("INSERT INTO books(id,title,authors_json,search_text,imported_at,storage_path) VALUES(?,?,?,'',?,?)")
    const file = db.prepare("INSERT INTO book_formats(book_id,format,byte_length,sha256) VALUES(?,'epub',0,?)")
    db.exec('BEGIN')
    for (let n = 0; n < 5000; n++) {
      const id = '00000000-0000-4000-8000-' + String(n).padStart(12, '0')
      const title = 'Book ' + (n % 4900)
      book.run(id, title, '["Ada"]', '2026-01-01T00:00:00.000Z', bookStoragePath(id, title, 'Ada'))
      if (n < 12) file.run(id, 'f'.repeat(64))
    }
    db.exec('COMMIT')
  } finally { db.close() }
  const client = new LibraryClient(folder)
  try {
    await client.call('scanHealth')
    await wait(client, 0)
    const report = await client.call('healthReport')
    equal(report.books.length, 5000)
    const count = code => report.findings.filter(item => item.code === code).length
    equal(count('missing-cover'), 5000)
    equal(count('possible-editions'), 100)
    equal(count('unavailable-epub'), 12)
    equal(count('identical-files'), 0)
  } finally { await client.stop() }
})
