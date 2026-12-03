const { deepEqual, equal, match, rejects } = require('node:assert/strict')
const { mkdtemp, open, readFile, rm, writeFile } = require('node:fs/promises')
const { tmpdir } = require('node:os')
const { join } = require('node:path')
const { test } = require('node:test')
const { fromBufferPromise } = require('yauzl')
const { ZipFile } = require('yazl')
const { inspectEpub, validateCoverImage } = require('../dist/desktop/library/epub.js')
const { writeUpdatedEpub } = require('../dist/desktop/library/updated-epub.js')
const { makeEpub, png } = require('./fixtures.cjs')

const metadata = {
  title: 'Edited & ready',
  authors: ['Pat Lee'],
  additional: { publisher: 'Lantern Press', languages: ['fr'], tags: ['Winter'], rating: 4.5 },
}
const gif = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64')

async function tempFiles(context) {
  const root = await mkdtemp(join(tmpdir(), 'passalibre-updated-epub-'))
  context.after(() => rm(root, { recursive: true, force: true }))
  return { original: join(root, 'original.epub'), updated: join(root, 'updated.epub') }
}

async function exportBook(original, updated, cover) {
  const output = await open(updated, 'wx')
  try {
    await writeUpdatedEpub(original, output, metadata, cover)
    await output.sync()
  } finally {
    await output.close()
  }
}

async function unpack(bytes) {
  const zip = await fromBufferPromise(bytes, { lazyEntries: true, autoClose: false })
  try {
    const entries = new Map()
    for await (const entry of zip.eachEntry()) {
      const chunks = []
      for await (const chunk of await zip.openReadStreamPromise(entry)) chunks.push(chunk)
      entries.set(entry.fileName, Buffer.concat(chunks))
    }
    return entries
  } finally {
    zip.close()
  }
}

test('writes an EPUB 3 copy with updated metadata and preserves unmodified resources', async context => {
  const { original, updated } = await tempFiles(context)
  await makeEpub(original, { extra: { 'EPUB/content/data.bin': Buffer.from([0, 255, 128, 10]) } })
  const before = await unpack(await readFile(original))
  const compressed = new ZipFile()
  for (const [path, contents] of before) compressed.addBuffer(contents, path, { compress: path !== 'mimetype' })
  compressed.end()
  await writeFile(original, compressed.outputStream)
  const originalBytes = await readFile(original)
  await exportBook(original, updated)
  deepEqual(await readFile(original), originalBytes)
  const bytes = await readFile(updated)
  equal(bytes.readUInt32LE(0), 0x04034b50)
  equal(bytes.readUInt16LE(6) & 8, 0)
  equal(bytes.readUInt16LE(8), 0)
  equal(bytes.readUInt16LE(26), 8)
  equal(bytes.readUInt16LE(28), 0)
  equal(bytes.subarray(30, 58).toString(), 'mimetypeapplication/epub+zip')
  const after = await unpack(bytes)
  deepEqual(new Set(after.keys()), new Set(before.keys()))
  for (const [path, contents] of before) {
    if (path !== 'EPUB/book.opf') deepEqual(after.get(path), contents, path)
  }
  const inspected = await inspectEpub(updated, '')
  equal(inspected.title, metadata.title)
  deepEqual(inspected.authors, metadata.authors)
  deepEqual(inspected.metadata, {
    ...metadata.additional,
    identifiers: [{ type: 'uuid', value: '6738bf84-49aa-425e-90b0-e0b7d0be510f' }],
  })
  deepEqual(inspected.cover.bytes, png)
  match(after.get('EPUB/book.opf').toString(), /urn:uuid:6738bf84-49aa-425e-90b0-e0b7d0be510f/)
})

test('updates an EPUB 2 cover and existing XHTML and SVG references when the media type changes', async context => {
  const { original, updated } = await tempFiles(context)
  const chapterPath = 'EPUB/chapter.xhtml'
  const chapter = '<html xmlns="http://www.w3.org/1999/xhtml"><head><title>Cover</title></head><body>' +
    '<!-- <img src="cover%20art.png"/> --><img src=\'cover%20art.png\'/>' +
    '<object type="image/png" data="cover%20art.png"/>' +
    '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">' +
    '<image xlink:href="cover%20art.png#target"/></svg></body></html>'
  await makeEpub(original, { version: 2, extra: { [chapterPath]: chapter } })
  await exportBook(original, updated, validateCoverImage(gif))
  const inspected = await inspectEpub(updated, '')
  equal(inspected.cover.mime, 'image/gif')
  deepEqual(inspected.cover.bytes, gif)
  const entries = await unpack(await readFile(updated))
  const newPath = [...entries.keys()].find(path => /^EPUB\/passalibre-cover-.*\.gif$/.test(path))
  deepEqual(entries.get(newPath), gif)
  const reference = newPath.slice('EPUB/'.length)
  equal(entries.get(chapterPath).toString(), chapter
    .replace("src='cover%20art.png'", "src='" + reference + "'")
    .replace('type="image/png" data="cover%20art.png"', 'type="image/gif" data="' + reference + '"')
    .replace('href="cover%20art.png#target"', 'href="' + reference + '#target"'))
  match(entries.get('EPUB/book.opf').toString(), /version="2\.0"/)
})

test('reuses the established image location for a matching cover media type', async context => {
  const { original, updated } = await tempFiles(context)
  await makeEpub(original)
  const replacement = Buffer.concat([png, Buffer.from([0])])
  await exportBook(original, updated, validateCoverImage(replacement))
  const entries = await unpack(await readFile(updated))
  deepEqual(entries.get('EPUB/cover art.png'), replacement)
  deepEqual((await inspectEpub(updated, '')).cover.bytes, replacement)
})

test('fails on corrupted resource bytes, signatures, and multiple renditions', async context => {
  for (const [kind, extra, expected] of [
    ['checksum', {}, /checksum/],
    ['signed', { 'META-INF/signatures.xml': '<signatures/>' }, /signed/],
    ['drm', { 'META-INF/encryption.xml': '<encryption><EncryptedData><EncryptionMethod Algorithm="drm"/></EncryptedData></encryption>' }, /DRM/],
    ['multiple', { 'META-INF/container.xml': '<container><rootfiles>' +
      '<rootfile full-path="EPUB/book.opf" media-type="application/oebps-package+xml"/>' +
      '<rootfile full-path="EPUB/other.opf" media-type="application/oebps-package+xml"/>' +
      '</rootfiles></container>' }, /multiple renditions/],
  ]) {
    await context.test(kind, async subtest => {
      const { original, updated } = await tempFiles(subtest)
      await makeEpub(original, { extra })
      if (kind === 'checksum') {
        const bytes = await readFile(original)
        const offset = bytes.indexOf('The library door opened.')
        bytes[offset] ^= 1
        await writeFile(original, bytes)
      }
      await rejects(exportBook(original, updated), expected)
    })
  }
})
