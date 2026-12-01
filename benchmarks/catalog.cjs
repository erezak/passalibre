const assert = require('node:assert/strict')
const { execFileSync } = require('node:child_process')
const { createHash } = require('node:crypto')
const { mkdirSync, writeFileSync } = require('node:fs')
const { mkdtemp, rm } = require('node:fs/promises')
const { tmpdir } = require('node:os')
const { dirname, join } = require('node:path')
const { performance } = require('node:perf_hooks')
const { DatabaseSync } = require('node:sqlite')
const { parseArgs } = require('node:util')
const { Catalog, bookStoragePath } = require('../dist/desktop/library/catalog.js')
const { bookPageSize } = require('../dist/desktop/shared/contracts.js')
const { makeEpub, png } = require('../tests/fixtures.cjs')

const defaultSizes = '500,5000,50000,100000'
const batchSize = 5
const importedAt = '2026-01-01T00:00:00.000Z'
const emptyFileDigest = createHash('sha256').digest('hex')

function bookId(index) {
  return `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`
}

function titleFor(index) {
  return `Field Notes ${String(index).padStart(6, '0')}`
}

function authorFor(index) {
  return `Contributor ${String(Math.floor(index / 25)).padStart(6, '0')}`
}

function withDatabase(folder, callback) {
  const database = new DatabaseSync(join(folder, 'catalog.sqlite'))
  try {
    return callback(database)
  } finally {
    database.close()
  }
}

function writeTransaction(database, callback) {
  database.exec('BEGIN')
  try {
    callback()
    database.exec('COMMIT')
  } catch (error) {
    database.exec('ROLLBACK')
    throw error
  }
}

async function seedCatalog(folder, size) {
  const catalog = await Catalog.open(folder)
  catalog.close()
  withDatabase(folder, database => {
    const insert = database.prepare(
      'INSERT INTO books (id, title, authors_json, search_text, imported_at, cover, cover_mime, storage_path) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    )
    const fingerprint = database.prepare("INSERT INTO book_formats (book_id, format, byte_length, sha256) VALUES (?, 'epub', 0, ?)")
    writeTransaction(database, () => {
      for (let index = 0; index < size; index++) {
        const id = bookId(index)
        const title = titleFor(index)
        const author = authorFor(index)
        const storagePath = bookStoragePath(id, title, author)
        const hasCover = index % 3 === 0
        insert.run(id, title, JSON.stringify([author]), `${title}\n${author}`.toLowerCase(), importedAt,
          hasCover ? png : null, hasCover ? 'image/png' : null, storagePath)
        fingerprint.run(id, emptyFileDigest)
        // Seed the on-disk layout without creating real EPUBs for the search fixtures.
        const file = join(folder, 'books', storagePath)
        mkdirSync(dirname(file), { recursive: true })
        writeFileSync(file, '')
      }
    })
  })
}

async function resetImports(folder, imported) {
  const paths = withDatabase(folder, database => {
    const read = database.prepare('SELECT storage_path FROM books WHERE id = ?')
    const remove = database.prepare('DELETE FROM books WHERE id = ?')
    const paths = imported.map(({ id }) => read.get(id).storage_path)
    writeTransaction(database, () => {
      for (const book of imported) remove.run(book.id)
    })
    return paths
  })
  await Promise.all(paths.map(path => rm(dirname(join(folder, 'books', path)), { recursive: true })))
}

function timed(samples, operation) {
  const start = performance.now()
  const result = operation()
  samples.push(performance.now() - start)
  return result
}

async function timedAsync(samples, operation) {
  const start = performance.now()
  const result = await operation()
  samples.push(performance.now() - start)
  return result
}

function percentile(samples, ratio) {
  const ordered = [...samples].sort((left, right) => left - right)
  return Number(ordered[Math.ceil(ordered.length * ratio) - 1].toFixed(2))
}

function memorySnapshot() {
  const { rss, heapUsed } = process.memoryUsage()
  return { rssMiB: Number((rss / 1024 ** 2).toFixed(1)), heapMiB: Number((heapUsed / 1024 ** 2).toFixed(1)) }
}

async function benchmarkTier(size, samples) {
  const folder = await mkdtemp(join(tmpdir(), 'passalibre-benchmark-'))
  try {
    await seedCatalog(folder, size)
    global.gc?.()
    const beforeOpen = memorySnapshot()
    const timings = {
      open: [], list: [], firstPage: [], deepPage: [], searchTitle: [], searchAuthor: [], searchMiss: [],
      pagedTitle: [], pagedAuthor: [], pagedMiss: [], pagedBroad: [], importBatch: [],
    }
    const midpoint = Math.floor(size / 2)
    const deepOffset = Math.floor(size * 0.9)
    const authorMatches = Math.min(25, size - Math.floor(midpoint / 25) * 25)
    const title = titleFor(midpoint)
    const author = authorFor(midpoint)
    const importFiles = await Promise.all(Array.from({ length: batchSize }, async (_, index) => {
      const file = join(folder, `import-${index}.epub`)
      await makeEpub(file, { title: `Import fixture ${index}` })
      return file
    }))

    for (let trial = 0; trial < samples; trial++) {
      const catalog = await timedAsync(timings.open, () => Catalog.open(folder))
      let imported
      try {
        function checkPage(metric, query, offset, total) {
          const page = timed(timings[metric], () => catalog.bookPage(query, offset))
          assert.equal(page.total, total)
          assert.equal(page.books.length, Math.min(bookPageSize, total - offset))
          return page.books
        }

        assert.equal(checkPage('firstPage', '', 0, size)[0].id, bookId(0))
        assert.equal(checkPage('deepPage', '', deepOffset, size)[0].id, bookId(deepOffset))
        assert.equal(timed(timings.list, () => catalog.books('')).length, size)
        assert.equal(timed(timings.searchTitle, () => catalog.books(title)).length, 1)
        assert.equal(timed(timings.searchAuthor, () => catalog.books(author)).length, authorMatches)
        assert.equal(timed(timings.searchMiss, () => catalog.books('wholly absent')).length, 0)
        assert.equal(checkPage('pagedTitle', title, 0, 1)[0].id, bookId(midpoint))
        checkPage('pagedAuthor', author, 0, authorMatches)
        checkPage('pagedMiss', 'wholly absent', 0, 0)
        checkPage('pagedBroad', 'field notes', 0, size)
        const result = await timedAsync(timings.importBatch, () => catalog.importBooks(importFiles))
        assert.deepEqual(result.failures, [])
        assert.equal(result.imported.length, batchSize)
        imported = result.imported
      } finally {
        catalog.close()
      }
      await resetImports(folder, imported)
    }

    const catalog = await Catalog.open(folder)
    let withList
    try {
      const books = catalog.books('')
      global.gc?.()
      withList = memorySnapshot()
      assert.equal(books.length, size)
    } finally {
      catalog.close()
    }
    return {
      books: size,
      samples,
      timingsMs: Object.fromEntries(Object.entries(timings).map(([name, values]) => [
        name, { p50: percentile(values, 0.5), p95: percentile(values, 0.95) },
      ])),
      memory: { beforeOpen, withList },
    }
  } finally {
    await rm(folder, { recursive: true, force: true })
  }
}

async function main() {
  const { values } = parseArgs({
    options: {
      sizes: { type: 'string', default: defaultSizes },
      samples: { type: 'string', default: '20' },
      tier: { type: 'string' },
      json: { type: 'boolean', default: false },
    },
  })
  const samples = Number(values.samples)
  const sizes = (values.tier ?? values.sizes).split(',').map(Number)
  assert.equal(bookPageSize, 100, 'The benchmark expects the current 100-book page contract.')
  assert(Number.isSafeInteger(samples) && samples >= 1, 'Samples must be a positive integer.')
  assert(sizes.every(size => Number.isSafeInteger(size) && size >= 1 && size <= 1000000),
    'Each catalog size must be an integer between 1 and 1,000,000.')

  if (values.tier) {
    console.log(JSON.stringify(await benchmarkTier(sizes[0], samples)))
    return
  }

  const results = sizes.map(size => JSON.parse(execFileSync(process.execPath, [
    '--expose-gc', __filename, '--tier', String(size), '--samples', String(samples),
  ], { encoding: 'utf8' })))
  const runtime = { node: process.version, platform: process.platform, architecture: process.arch }
  if (values.json) {
    console.log(JSON.stringify({ runtime, batchSize, pageSize: bookPageSize, results }, null, 2))
    return
  }

  console.log('Passalibre catalog benchmark', runtime)
  console.log(`${samples} samples per operation. Pages hold at most ${bookPageSize} books. Import batches contain ${batchSize} EPUBs.`)
  console.log('Timings are p50 / p95 in ms.')
  const showTimings = (metrics) => results.map(({ books, timingsMs }) => ({
    books, ...Object.fromEntries(metrics.map(name => {
      const { p50, p95 } = timingsMs[name]
      return [name, `${p50.toFixed(2)} / ${p95.toFixed(2)}`]
    })),
  }))
  console.table(showTimings(['open', 'list', 'searchTitle', 'searchAuthor', 'searchMiss', 'importBatch']))
  console.table(showTimings(['firstPage', 'deepPage', 'pagedTitle', 'pagedAuthor', 'pagedMiss', 'pagedBroad']))
  console.table(results.map(({ books, memory }) => ({
    books,
    'RSS MiB before / with list': `${memory.beforeOpen.rssMiB} / ${memory.withList.rssMiB}`,
    'Heap MiB before / with list': `${memory.beforeOpen.heapMiB} / ${memory.withList.heapMiB}`,
  })))
}

main().catch(error => {
  console.error(error.message)
  process.exitCode = 1
})
