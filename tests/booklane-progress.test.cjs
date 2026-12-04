const { createHash } = require('node:crypto')
const { deepEqual, equal, rejects, throws } = require('node:assert/strict')
const { mkdir, mkdtemp, readFile, rm, writeFile } = require('node:fs/promises')
const { join } = require('node:path')
const { tmpdir } = require('node:os')
const { test } = require('node:test')
const { makeEpub } = require('./fixtures.cjs')
const { Catalog } = require('../dist/desktop/library/catalog.js')
const { parseBooklaneProgress, maxBooklaneProgressBytes } = require('../dist/desktop/shared/booklane-progress.js')
const { previewBooklaneProgress, writeBooklaneProgress } = require('../dist/desktop/desktop/plugins/booklane-progress.js')

const document = positions => ({ format: 'booklane-reading-progress', version: 1, positions })
const digest = bytes => createHash('sha256').update(bytes).digest('hex')

test('Booklane v1 validates bounds, section ordinals and duplicate editions', () => {
  const sha256 = 'a'.repeat(64)
  const entry = { sha256, section: 0 }
  deepEqual(parseBooklaneProgress(document([{ ...entry, sourcePath: '/private' }])), [entry])
  throws(() => parseBooklaneProgress({ ...document([entry]), version: 2 }), /Unsupported/)
  throws(() => parseBooklaneProgress(document(Array.from({ length: 501 }, () => entry))), /Unsupported/)
  throws(() => parseBooklaneProgress(document([entry, { ...entry, section: 1 }])), /duplicate/)
  for (const section of [10_000, -1, 0.5, '1']) {
    throws(() => parseBooklaneProgress(document([{ sha256, section }])), /Invalid/)
  }
})

test('Booklane file round-trip matches active EPUB bytes and rejects stale, missing or ambiguous editions', async t => {
  const root = await mkdtemp(join(tmpdir(), 'passalibre-booklane-'))
  const library = join(root, 'library')
  const catalog = await Catalog.open(library).catch(async error => {
    await rm(root, { recursive: true, force: true })
    throw error
  })
  t.after(async () => {
    catalog.close()
    await rm(root, { recursive: true, force: true })
  })
  const client = { call(method, ...args) { return catalog[method](...args) } }
  const first = join(root, 'original.epub')
  const changed = join(root, 'another-edition.epub')
  const picked = join(root, 'booklane-progress.booklane-progress')
  await makeEpub(first, { title: 'Pocket Atlas' })
  await makeEpub(changed, { title: 'Pocket Atlas', authors: ['Another author'] })
  const bytes = await readFile(first)
  const sha256 = digest(bytes)
  const [book] = (await catalog.importBooks([first])).imported
  await writeBooklaneProgress([{ sha256, section: 0 }], picked, library)
  deepEqual(JSON.parse(await readFile(picked, 'utf8')), document([{ sha256, section: 0 }]))
  deepEqual(await previewBooklaneProgress(client, picked), {
    matches: [{ id: book.id, sha256, title: 'Pocket Atlas', section: 0 }],
    unmatched: 0,
  })
  await rejects(writeBooklaneProgress([{ sha256, section: 0 }], picked, library), /already exists/)
  await rejects(writeBooklaneProgress([], join(library, 'private.booklane-progress'), library), /outside/)
  await writeFile(picked, JSON.stringify(document([{ sha256, section: 1 }, { sha256: digest(await readFile(changed)), section: 0 }])))
  deepEqual(await previewBooklaneProgress(client, picked), { matches: [], unmatched: 2 })
  await writeFile(picked, JSON.stringify(document([{ sha256, section: 0 }])))
  const duplicate = catalog.createBook({ title: 'Duplicate', authors: [] })
  await catalog.attachBookFile(duplicate.id, first)
  deepEqual(await previewBooklaneProgress(client, picked), { matches: [], unmatched: 1 })
  catalog.moveBooksToTrash([duplicate.id])
  equal((await previewBooklaneProgress(client, picked)).matches[0].id, book.id)
  await catalog.replaceBookFile(book.id, 'epub', changed)
  deepEqual(await previewBooklaneProgress(client, picked), { matches: [], unmatched: 1 })
  await writeFile(picked, Buffer.alloc(maxBooklaneProgressBytes + 1))
  await rejects(previewBooklaneProgress(client, picked), /128 KiB/)
  await writeFile(picked, Buffer.from([0xff]))
  await rejects(previewBooklaneProgress(client, picked), /valid UTF-8 JSON/)
  const directory = join(root, 'directory.booklane-progress')
  await mkdir(directory)
  await rejects(previewBooklaneProgress(client, directory), /regular Booklane progress file/)
})
