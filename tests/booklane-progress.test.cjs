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

const document = (positions, version = 1) => ({ format: 'booklane-reading-progress', version, positions })
const digest = bytes => createHash('sha256').update(bytes).digest('hex')

test('Booklane v1 validates bounds, section ordinals and duplicate editions', () => {
  const sha256 = 'a'.repeat(64)
  const entry = { sha256, section: 0 }
  deepEqual(parseBooklaneProgress(document([{ ...entry, sourcePath: '/private' }])), [entry])
  throws(() => parseBooklaneProgress({ ...document([entry]), version: 3 }), /Unsupported/)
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
  deepEqual(JSON.parse(await readFile(picked, 'utf8')), document([{ sha256, section: 0 }], 2))
  deepEqual(await previewBooklaneProgress(client, picked), {
    matches: [{ id: book.id, sha256, title: 'Pocket Atlas', section: 0, method: 'hash', source: { sha256, section: 0 } }],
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
  await rejects(previewBooklaneProgress(client, picked), /1 MiB/)
  await writeFile(picked, Buffer.from([0xff]))
  await rejects(previewBooklaneProgress(client, picked), /valid UTF-8 JSON/)
  const directory = join(root, 'directory.booklane-progress')
  await mkdir(directory)
  await rejects(previewBooklaneProgress(client, directory), /regular Booklane progress file/)
})

test('Booklane uses ISBN, edition metadata, then hash and validates remapped sections', async t => {
  const root = await mkdtemp(join(tmpdir(), 'passalibre-booklane-edition-'))
  const catalog = await Catalog.open(join(root, 'library'))
  t.after(async () => {
    catalog.close()
    await rm(root, { recursive: true, force: true })
  })
  const first = join(root, 'isbn-target.epub')
  const second = join(root, 'hash-target.epub')
  const notes = '<html xmlns="http://www.w3.org/1999/xhtml"><head><title>Notes</title></head><body><p>Read here.</p></body></html>'
  const opening = notes.replace('Read here.', 'Start here.')
  const opf = `<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid">
    <metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="uid">urn:example:book</dc:identifier>
      <dc:title>Printing with ISBN</dc:title><dc:creator>Unrelated name</dc:creator></metadata>
    <manifest><item id="opening" href="opening.xhtml" media-type="application/xhtml+xml"/>
      <item id="notes" href="notes.xhtml" media-type="application/xhtml+xml"/></manifest>
    <spine><itemref idref="opening"/><itemref idref="notes"/></spine></package>`
  await makeEpub(first, { extra: { 'EPUB/book.opf': opf, 'EPUB/opening.xhtml': opening, 'EPUB/notes.xhtml': notes } })
  await makeEpub(second, {
    title: 'Pocket Atlas', authors: ['Ada Grove', 'Nia Stone'], extra: { 'EPUB/chapter.xhtml': notes },
  })
  const [byIsbn, byEdition] = (await catalog.importBooks([first, second])).imported
  catalog.editBook(byIsbn.id, {
    title: 'Printing with ISBN', authors: ['Unrelated name'],
    additional: { identifiers: [{ type: 'isbn', value: '0-140-32872-6' }] },
  })
  catalog.editBook(byEdition.id, {
    title: 'Pocket Atlas', authors: ['Ada Grove', 'Nia Stone'],
    additional: { publisher: 'Verdant Press', publicationDate: '2021-04-10' },
  })
  const sha256 = digest(await readFile(second))
  const source = {
    sha256, section: 0, sectionSha256: digest(notes),
    book: { title: 'POCKET  ATLAS', authors: ['Nia Stone', 'Ada Grove'], isbn: ['9780140328721'],
      publisher: 'verdant press', publicationYear: '2021' },
  }
  const [position] = parseBooklaneProgress(document([source], 2))
  const [isbn] = await catalog.matchBooklaneProgress([position])
  equal(isbn.id, byIsbn.id)
  equal(isbn.method, 'isbn')
  equal(isbn.section, 1)
  equal(isbn.sha256, digest(await readFile(first)))
  equal(isbn.source.sha256, sha256)
  deepEqual(await catalog.matchBooklaneProgress([{ ...position, sectionSha256: undefined }]), [])
  deepEqual(await catalog.matchBooklaneProgress([position, { ...position, sha256: 'f'.repeat(64) }]), [])

  const [edition] = await catalog.matchBooklaneProgress([{ ...position, book: { ...position.book, isbn: [] } }])
  equal(edition.id, byEdition.id)
  equal(edition.method, 'edition')
  const [hash] = await catalog.matchBooklaneProgress([{ ...position, book: { ...position.book, isbn: [], publicationYear: '2020' } }])
  equal(hash.id, byEdition.id)
  equal(hash.method, 'hash')
  const [outgoing] = await catalog.matchBooklaneProgress([{ sha256, section: 0 }], true)
  equal(outgoing.source.book.title, 'Pocket Atlas')
  equal(outgoing.source.book.publicationYear, '2021')
  equal(outgoing.source.sectionSha256, digest(notes))

  const duplicateAnchor = join(root, 'duplicate-anchor.epub')
  await makeEpub(duplicateAnchor, { extra: {
    'EPUB/book.opf': opf, 'EPUB/opening.xhtml': notes, 'EPUB/notes.xhtml': notes,
  } })
  await catalog.replaceBookFile(byIsbn.id, 'epub', duplicateAnchor)
  deepEqual(await catalog.matchBooklaneProgress([position]), [])
})
