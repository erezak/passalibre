import { posix } from 'node:path'
import { XMLParser, XMLValidator } from 'fast-xml-parser'
import { imageSize } from 'image-size'
import { openPromise, type Entry, type ZipFile } from 'yauzl'

export interface Cover {
  bytes: Uint8Array
  mime: 'image/png' | 'image/jpeg' | 'image/gif' | 'image/webp'
}

const xmlLimit = 2 * 1024 * 1024
const coverLimit = 8 * 1024 * 1024

const parser = new XMLParser({
  ignoreAttributes: false,
  removeNSPrefix: true,
  parseTagValue: false,
  trimValues: true,
})

function xml(bytes: Buffer) {
  const markup = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  if (markup.includes('\0') || /<!\s*(DOCTYPE|ENTITY)\b/i.test(markup)) {
    throw new Error('Unsupported EPUB XML declaration.')
  }
  if (XMLValidator.validate(markup) !== true) throw new Error('Invalid EPUB XML.')
  return parser.parse(markup)
}

const asArray = (value: unknown): unknown[] => value == null ? [] : Array.isArray(value) ? value : [value]

function metadataText(value: unknown) {
  const text = typeof value === 'string' ? value : (value as Record<string, unknown> | null)?.['#text']
  return typeof text === 'string' ? text.trim().slice(0, 500) : ''
}

function resolveItem(packagePath: string, href: string) {
  const relative = decodeURIComponent(href.split(/[?#]/, 1)[0])
  if (!relative || relative.startsWith('/') || /[\\:\0]/.test(relative)) return null
  const path = posix.normalize(posix.join(posix.dirname(packagePath), relative))
  return path === '..' || path.startsWith('../') ? null : path
}

async function readEntry(zip: ZipFile, entry: Entry | undefined, limit: number) {
  if (!entry || entry.uncompressedSize > limit) throw new Error('Missing or oversized EPUB entry.')
  const stream = await zip.openReadStreamPromise(entry)
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of stream) {
    const bytes = Buffer.from(chunk)
    size += bytes.length
    if (size > limit) throw new Error('Oversized EPUB entry.')
    chunks.push(bytes)
  }
  return Buffer.concat(chunks)
}

function image(bytes: Buffer): Cover | undefined {
  const { type, width, height } = imageSize(bytes)
  if (!width || !height || width > 4096 || height > 4096 || width * height > 12_000_000) return undefined
  if (type === 'png' || type === 'gif' || type === 'webp') return { bytes, mime: `image/${type}` }
  if (type === 'jpg') return { bytes, mime: 'image/jpeg' }
}

export async function inspectEpub(file: string, fallbackTitle: string) {
  const zip = await openPromise(file, { autoClose: false, lazyEntries: true, strictFileNames: true })
  try {
    if (zip.entryCount > 10_000) throw new Error('EPUB contains too many entries.')
    const entries = new Map<string, Entry>()
    for await (const entry of zip.eachEntry()) {
      if (entries.has(entry.fileName)) throw new Error('EPUB contains duplicate entry names.')
      if (entry.isEncrypted()) throw new Error('Encrypted EPUB entries are unsupported.')
      entries.set(entry.fileName, entry)
    }
    const kind = await readEntry(zip, entries.get('mimetype'), 64)
    if (kind.toString('ascii') !== 'application/epub+zip') throw new Error('Invalid EPUB media type.')
    const encryption = entries.get('META-INF/encryption.xml')
    if (encryption) {
      const data = xml(await readEntry(zip, encryption, xmlLimit))
      const encrypted = asArray(data.encryption?.EncryptedData)
      const fontAlgorithms = new Set(['http://www.idpf.org/2008/embedding', 'http://ns.adobe.com/pdf/enc#RC'])
      if (!encrypted.length || encrypted.some(value => {
        const entry = value as { EncryptionMethod?: Record<string, string> }
        return !fontAlgorithms.has(entry?.EncryptionMethod?.['@_Algorithm'] ?? '')
      })) throw new Error('DRM-protected EPUBs are unsupported.')
    }
    const container = xml(await readEntry(zip, entries.get('META-INF/container.xml'), xmlLimit))
    const rootfiles = asArray(container.container?.rootfiles?.rootfile) as Record<string, string>[]
    const packagePath = rootfiles.find(root => root?.['@_media-type'] === 'application/oebps-package+xml')?.['@_full-path']
    if (!packagePath || !entries.has(packagePath)) throw new Error('EPUB package document is missing.')
    const { package: book } = xml(await readEntry(zip, entries.get(packagePath), xmlLimit))
    if (!book?.metadata) throw new Error('EPUB metadata is missing.')
    const title = asArray(book.metadata.title).map(metadataText).find(Boolean) || fallbackTitle
    const authors = asArray(book.metadata.creator).map(metadataText).filter(Boolean).slice(0, 50)
    const items = asArray(book.manifest?.item) as Record<string, string>[]
    const metadata = asArray(book.metadata.meta) as Record<string, string>[]
    const oldCoverId = metadata.find(item => item?.['@_name'] === 'cover')?.['@_content']
    const coverItem = items.find(item => item?.['@_properties']?.split(/\s+/).includes('cover-image')) ??
      (oldCoverId ? items.find(item => item?.['@_id'] === oldCoverId) : undefined)
    let cover: Cover | undefined
    const href = coverItem?.['@_href']
    if (href) {
      try {
        const coverPath = resolveItem(packagePath, href)
        const entry = coverPath ? entries.get(coverPath) : undefined
        if (entry) cover = image(await readEntry(zip, entry, coverLimit))
      } catch {
        // Covers are optional. Import the validated book when its cover is unusable.
      }
    }
    return { title, authors, cover }
  } finally {
    zip.close()
  }
}
