import type { FileHandle } from 'node:fs/promises'
import { posix } from 'node:path'
import { Readable, type Readable as ReadableStream, Writable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { crc32 } from 'node:zlib'
import { XMLValidator } from 'fast-xml-parser'
import type { Entry, ZipFile } from 'yauzl'
import { ZipFile as WritableZip } from 'yazl'
import type { BookMetadata } from '../shared/contracts.js'
import { epubXmlLimit, readEpubEntry, resolveEpubItem, withEpubForUpdate, type Cover } from './epub.js'
import { updateEpubPackage } from './updated-epub-package.js'

const archiveLimit = 512 * 1024 * 1024
const expansionLimit = 1024 * 1024 * 1024
const entryLimit = 128 * 1024 * 1024
const mediaType = 'application/epub+zip'

function checkEntries(entries: ReadonlyMap<string, Entry>) {
  let expansion = 0
  for (const [path, entry] of entries) {
    if (Buffer.byteLength(path) > 1024) throw new Error('EPUB contains an oversized archive path.')
    const components = path.replace(/\/$/, '').split('/')
    if (components.length > 64 || components.some(part => part === '' || part === '.' || part === '..') ||
        components.slice(0, -1).some((_, index) => entries.has(components.slice(0, index + 1).join('/'))) ||
        (path.endsWith('/') && entries.has(path.slice(0, -1))) || /[\\:\u0000-\u001f]/u.test(path)) {
      throw new Error('EPUB contains an unsafe or ambiguous archive path.')
    }
    const unixType = entry.versionMadeBy >> 8 === 3 ? (entry.externalFileAttributes >>> 16) & 0o170000 : 0
    const directory = path.endsWith('/')
    if (unixType && unixType !== (directory ? 0o040000 : 0o100000)) {
      throw new Error('EPUB contains an unsupported archive entry type.')
    }
    if (!entry.canDecodeFileData() || (directory && (entry.uncompressedSize || entry.crc32))) {
      throw new Error('EPUB contains an unsupported archive entry.')
    }
    expansion += entry.uncompressedSize
    if (entry.uncompressedSize > entryLimit || expansion > expansionLimit) {
      throw new Error('EPUB expands beyond the export size limit.')
    }
  }
}

async function* checkedChunks(zip: ZipFile, entry: Entry) {
  const input = await zip.openReadStreamPromise(entry)
  let checksum = 0
  let size = 0
  for await (const chunk of input as AsyncIterable<Buffer>) {
    size += chunk.length
    if (size > entry.uncompressedSize) throw new Error('EPUB entry exceeds its recorded size.')
    checksum = crc32(chunk, checksum)
    yield chunk
  }
  if (size !== entry.uncompressedSize || checksum !== entry.crc32) {
    throw new Error('EPUB entry size or checksum does not match.')
  }
}

const xmlReferences: Record<string, string> = { amp: '&', apos: "'", quot: '"', lt: '<', gt: '>' }
const encodedReferences: Record<string, string> = { '&': '&amp;', "'": '&apos;', '"': '&quot;', '<': '&lt;', '>': '&gt;' }
function decodeXmlAttribute(value: string) {
  return value.replace(/&(?:#(x[0-9a-f]+|[0-9]+)|([a-z]+));/gi, (entity, number, name) => {
    if (!number) return Object.hasOwn(xmlReferences, name) ? xmlReferences[name] : entity
    const code = number.startsWith('x') ? Number.parseInt(number.slice(1), 16) : Number(number)
    return code <= 0x10ffff ? String.fromCodePoint(code) : entity
  })
}

function replacementMarkup(bytes: Buffer, path: string, previousCover: string, nextCover: string, mime: Cover['mime']) {
  let markup: string
  try { markup = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes) } catch { return bytes }
  if (/<!DOCTYPE[^<>]*\[/i.test(markup) || XMLValidator.validate(markup) !== true) return bytes
  // Match complete tokens so example markup in comments and CDATA stays untouched.
  const tokens = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\?[\s\S]*?\?>|<!DOCTYPE(?:[^"'\[>]|"[^"]*"|'[^']*')*(?:\[[\s\S]*?\]\s*)?>|<([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*\/?>/g
  const relative = posix.relative(posix.dirname(path), nextCover)
    .split('/').map(part => encodeURIComponent(part).replace(/'/g, '%27')).join('/')
  let hasBase = false
  const rewritten = markup.replace(tokens, (token, qualified: string | undefined, attributes: string) => {
    if (!qualified) return token
    const tag = qualified.split(':').pop()?.toLowerCase()
    if (tag === 'base') hasBase = true
    const attrPattern = /([\w:.-]+)(\s*=\s*)(["'])([\s\S]*?)\3/g
    const coverSuffix = (name: string, value: string) => {
      const imageReference = (tag === 'img' && name === 'src') ||
        (tag === 'image' && (name === 'href' || name === 'xlink:href')) ||
        (tag === 'object' && name === 'data')
      if (!imageReference) return
      const href = decodeXmlAttribute(value.trim())
      if (resolveEpubItem(path, href) !== previousCover) return
      return (/[?#][\s\S]*$/.exec(href)?.[0] ?? '').replace(/[&"'<>]/g, character => encodedReferences[character])
    }
    const changesObject = tag === 'object' && [...attributes.matchAll(attrPattern)]
      .some(([, name, , , value]) => coverSuffix(name, value) !== undefined)
    const changed = attributes.replace(attrPattern,
      (attribute, name, equals, quote, value) => {
        if (name === 'xml:base') hasBase = true
        if (changesObject && name === 'type') return `${name}${equals}${quote}${mime}${quote}`
        const suffix = coverSuffix(name, value)
        if (suffix === undefined) return attribute
        return `${name}${equals}${quote}${relative}${suffix}${quote}`
      })
    return token.replace(attributes, () => changed)
  })
  if (rewritten === markup) return bytes
  if (hasBase) return bytes
  return Buffer.from(rewritten)
}

async function* updatedChunks(zip: ZipFile, entry: Entry, previousCover: string, nextCover: string, mime: Cover['mime']) {
  const markup = await readEpubEntry(zip, entry, epubXmlLimit, true)
  yield replacementMarkup(markup, entry.fileName, previousCover, nextCover, mime)
}

export async function writeUpdatedEpub(source: string, output: FileHandle, book: BookMetadata, cover?: Cover): Promise<void> {
  await withEpubForUpdate(source, async (packageData, { zip, entries, packagePath, checkSource }) => {
    checkEntries(entries)
    const updated = updateEpubPackage(packageData.opf, book, cover)
    if (updated.opf.length > epubXmlLimit) throw new Error('Updated EPUB metadata is too large.')
    const nextCover = updated.cover && resolveEpubItem(packagePath, updated.cover.href)
    const previousCover = updated.cover?.previousHref && resolveEpubItem(packagePath, updated.cover.previousHref)
    if (updated.cover && (!nextCover || nextCover === packagePath || nextCover === 'mimetype' ||
        nextCover.startsWith('META-INF/') || [...entries.keys()].some(path => path.startsWith(nextCover + '/')) ||
        (entries.has(nextCover) && nextCover !== previousCover))) {
      throw new Error('Could not safely assign a path to the updated EPUB cover.')
    }
    const filePaths = [...entries.keys()].filter(path => !path.endsWith('/'))
    if (nextCover && !entries.has(nextCover)) filePaths.push(nextCover)
    const indexSize = filePaths.reduce((total, path) => total + Buffer.byteLength(path), 0)
    if (filePaths.length > 10_000 || indexSize > 8 * 1024 * 1024) {
      throw new Error('The updated EPUB archive index is too large.')
    }
    const manifest = packageData.book.manifest?.item
    const markupPaths = new Set((Array.isArray(manifest) ? manifest : [manifest]).flatMap(item => {
      const type = item?.['@_media-type']
      const href = item?.['@_href']
      return typeof href === 'string' && ['application/xhtml+xml', 'image/svg+xml', 'text/html'].includes(type)
        ? [resolveEpubItem(packagePath, href)] : []
    }))

    const result = new WritableZip()
    const archiveOutput = result.outputStream as ReadableStream
    let active: ReadableStream | undefined
    let size = 0
    const destination = new Writable({
      write(bytes: Buffer, _encoding, done) {
        size += bytes.length
        if (size > archiveLimit) {
          done(new Error('The updated EPUB exceeds the 512 MiB export limit.'))
          return
        }
        // Keep the supplied staging descriptor open for the caller's sync and publication checks.
        void (async () => {
          let offset = 0
          while (offset < bytes.length) {
            const { bytesWritten } = await output.write(bytes, offset, bytes.length - offset, null)
            if (!bytesWritten) throw new Error('Could not write the updated EPUB.')
            offset += bytesWritten
          }
        })().then(() => done(), done)
      },
    })
    result.on('error', (error: Error) => archiveOutput.destroy(error))
    const writing = pipeline(archiveOutput, destination)
    try {
      result.addBuffer(Buffer.from(mediaType), 'mimetype', { compress: false, forceDosTimestamp: true })
      result.addBuffer(updated.opf, packagePath, { forceDosTimestamp: true })
      if (nextCover && updated.cover) {
        result.addBuffer(Buffer.from(updated.cover.bytes), nextCover, { forceDosTimestamp: true })
      }
      for (const [path, entry] of entries) {
        // Explicit directory entries are optional. File entries preserve their full paths.
        if (path === 'mimetype' || path === packagePath || path === nextCover || path.endsWith('/')) continue
        const fitsMarkupLimit = entry.uncompressedSize <= epubXmlLimit && entry.compressedSize <= epubXmlLimit + 64 * 1024
        const updateMarkup = cover && previousCover && nextCover && previousCover !== nextCover && fitsMarkupLimit &&
          (markupPaths.has(path) || /\.(?:xhtml?|html?|svg)$/i.test(path))
        result.addReadStreamLazy(path, {
          compress: entry.compressionMethod === 8,
          size: updateMarkup ? undefined : entry.uncompressedSize,
          forceDosTimestamp: true,
        }, (ready) => {
          const chunks = updateMarkup ? updatedChunks(zip, entry, previousCover, nextCover, cover.mime) : checkedChunks(zip, entry)
          active = Readable.from(chunks, { objectMode: false })
          active.on('error', (error: Error) => result.emit('error', error))
          ready(null, active)
        })
      }
      result.end()
      await writing
      await checkSource()
    } catch (error) {
      active?.destroy()
      result.emit('error', error)
      await writing.catch(() => {})
      throw error
    }
  })
}
