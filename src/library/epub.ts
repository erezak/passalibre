import { close, constants, fstat, open as openDescriptor } from 'node:fs'
import { open } from 'node:fs/promises'
import { posix } from 'node:path'
import { promisify } from 'node:util'
import { XMLBuilder, XMLParser, XMLValidator } from 'fast-xml-parser'
import { imageSize } from 'image-size'
import { fromFdPromise, openPromise, type Entry, type ZipFile } from 'yauzl'
import { maxBookCommentsLength, parseAdditionalBookMetadata, type AdditionalBookMetadata } from '../shared/contracts.js'
import { isIsbnType, normalizeIsbn } from '../shared/metadata-lookup.js'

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
const orderedXmlOptions = {
  preserveOrder: true, ignoreAttributes: true, removeNSPrefix: true, parseTagValue: false, trimValues: false,
}
const orderedParser = new XMLParser(orderedXmlOptions)
const orderedBuilder = new XMLBuilder(orderedXmlOptions)
type XmlNodes = Record<string, XmlNodes>[]

function xml(bytes: Buffer) {
  const markup = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  if (markup.includes('\0') || /<!\s*(DOCTYPE|ENTITY)\b/i.test(markup)) {
    throw new Error('Unsupported EPUB XML declaration.')
  }
  if (XMLValidator.validate(markup) !== true) throw new Error('Invalid EPUB XML.')
  return parser.parse(markup)
}

const asArray = (value: unknown): unknown[] => value == null ? [] : Array.isArray(value) ? value : [value]

function metadataText(value: unknown, limit = 500) {
  const text = typeof value === 'string' ? value : (value as Record<string, unknown> | null)?.['#text']
  return typeof text === 'string' ? text.trim().slice(0, limit) : ''
}

const attribute = (value: unknown, name: string): string | undefined => {
  const result = (value as Record<string, unknown> | null)?.[`@_${name}`]
  return typeof result === 'string' ? result.trim() : undefined
}

function extractComments(descriptions: unknown[], opf: Buffer) {
  const hasChildren = (entry: unknown) => entry && typeof entry === 'object' &&
    Object.keys(entry).some(key => key !== '#text' && !key.startsWith('@_'))
  const index = descriptions.findIndex(entry => metadataText(entry) || hasChildren(entry))
  if (index < 0) return ''
  const entry = descriptions[index]
  if (hasChildren(entry)) {
    // Preserve the order of text and inline XHTML when the regular OPF parser groups children by tag.
    try {
      const root = (orderedParser.parse(opf.toString('utf8')) as XmlNodes).find(node => node.package)?.package
      const nodes = root?.find(node => node.metadata)?.metadata.filter(node => node.description)[index]?.description
      if (nodes?.length) return String(orderedBuilder.build(nodes)).trim().slice(0, maxBookCommentsLength)
    } catch {
      // Optional formatting should not keep an otherwise readable book out of the catalog.
    }
  }
  return metadataText(entry, maxBookCommentsLength)
}

function extractMetadata(metadata: Record<string, unknown>, title: unknown, creators: unknown[], opf: Buffer) {
  const legacy = new Map<string, string>()
  const properties = new Map<string, unknown[]>()
  const refinements = new Map<string, Map<string, unknown>>()
  for (const entry of asArray(metadata.meta)) {
    const name = attribute(entry, 'name')?.toLowerCase()
    const content = attribute(entry, 'content')
    if (name && content && !legacy.has(name)) legacy.set(name, content)
    const property = attribute(entry, 'property')?.toLowerCase()
    if (!property) continue
    const target = attribute(entry, 'refines')
    if (target?.startsWith('#')) {
      const fields = refinements.get(target.slice(1)) ?? new Map<string, unknown>()
      if (!fields.has(property)) fields.set(property, entry)
      refinements.set(target.slice(1), fields)
    } else if (!target) {
      const entries = properties.get(property) ?? []
      entries.push(entry)
      properties.set(property, entries)
    }
  }
  const first = (key: string) => asArray(metadata[key]).map(entry => metadataText(entry)).find(Boolean)
  const meta = (key: string) => legacy.get(key) || metadataText(properties.get(key)?.[0])
  const refine = (entry: unknown, key: string) => refinements.get(attribute(entry, 'id') ?? '')?.get(key)
  const fileAs = (entry: unknown) => attribute(entry, 'file-as') || metadataText(refine(entry, 'file-as'))
  const number = (value: string) => /^[+-]?\d+(?:\.\d+)?$/.test(value) ? Number(value) : undefined

  const extracted: Partial<AdditionalBookMetadata> = {}
  const set = <K extends keyof AdditionalBookMetadata>(key: K, ...candidates: AdditionalBookMetadata[K][]) => {
    for (const candidate of candidates) {
      if (candidate == null || candidate === '' || (Array.isArray(candidate) && !candidate.length)) continue
      try {
        const value = parseAdditionalBookMetadata({ [key]: candidate })[key]
        if (value !== undefined) {
          extracted[key] = value
          break
        }
      } catch {
        // An invalid optional field does not prevent import.
      }
    }
  }

  const creatorSorts = creators.map(fileAs)
  set('titleSort', meta('calibre:title_sort'), fileAs(title))
  set('authorSort', meta('calibre:author_sort'), creatorSorts.some(Boolean)
    ? creators.map((creator, index) => creatorSorts[index] || metadataText(creator)).join(' & ')
    : undefined)
  set('publisher', first('publisher'))
  set('tags', asArray(metadata.subject).flatMap(entry => metadataText(entry).split(','))
    .map(tag => tag.trim()).filter(Boolean).slice(0, 50))
  const languages: string[] = []
  for (const entry of asArray(metadata.language)) {
    try {
      const language = parseAdditionalBookMetadata({ languages: [metadataText(entry)] }).languages?.[0]
      if (!language) continue
      languages.push(language)
      if (languages.length === 50) break
    } catch {
      // An invalid language code does not discard the book's other languages.
    }
  }
  set('languages', languages)
  set('rights', first('rights'))
  set('publicationType', first('type'), meta('calibre:publication_type'))
  set('bookProducer', meta('calibre:book_producer'))

  const dates = asArray(metadata.date)
  const publicationDates = dates.filter(entry => attribute(entry, 'event')?.toLowerCase() === 'publication')
  const unqualifiedDates = dates.filter(entry => !attribute(entry, 'event'))
  const issuedDates = [...asArray(metadata.issued), ...(properties.get('dcterms:issued') ?? [])]
  set('publicationDate', ...[...publicationDates, ...issuedDates, ...unqualifiedDates].slice(0, 50).map(entry => {
    const value = metadataText(entry)
    return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value) ? value.slice(0, 10) : value
  }))

  const collection = properties.get('belongs-to-collection')?.find(entry =>
    metadataText(refine(entry, 'collection-type')).toLowerCase() === 'series')
  const legacySeries = meta('calibre:series')
  const collectionName = metadataText(collection)
  set('series', legacySeries, collectionName)
  if (extracted.series) {
    set('seriesIndex', extracted.series === legacySeries ? number(meta('calibre:series_index')) : undefined,
      extracted.series === collectionName ? number(metadataText(refine(collection, 'group-position'))) : undefined)
  }
  const calibreRating = number(meta('calibre:rating'))
  // Calibre serializes its 0–10 metadata rating scale in OPF.
  if (calibreRating !== undefined) set('rating', calibreRating / 2)
  set('pages', number(meta('calibre:pages')), number(meta('schema:numberofpages')))

  const comments = extractComments(asArray(metadata.description), opf)
  if (comments) {
    const commentsFormat = /<\/?[a-z][\w:-]*(?:\s[^<>]*)?\s*\/?>/i.test(comments) ? 'html' : 'text'
    Object.assign(extracted, parseAdditionalBookMetadata({ comments, commentsFormat }))
  }

  const identifiers: NonNullable<AdditionalBookMetadata['identifiers']> = []
  const identifierKeys = new Set<string>()
  const onixTypes = new Map([['02', 'isbn'], ['06', 'doi'], ['15', 'isbn'], ['22', 'urn']])
  for (const entry of asArray(metadata.identifier)) {
    const identifier = metadataText(entry)
    if (!identifier) continue
    const refined = refine(entry, 'identifier-type')
    const scheme = attribute(entry, 'scheme') || metadataText(refined)
    const prefix = /^(?:urn:)?([a-z][\w.-]*):(?!\/\/)(.+)$/i.exec(identifier)
    const urlType = /^https?:\/\//i.test(identifier) ? 'url' : undefined
    const label = (onixTypes.get(scheme) || scheme || prefix?.[1] || urlType ||
      (normalizeIsbn(identifier) ? 'isbn' : 'identifier')).toLowerCase()
    const type = isIsbnType(label) ? 'isbn' : label
    const prefixType = prefix?.[1].toLowerCase()
    const value = prefix && (prefixType === type || (type === 'isbn' && prefixType && isIsbnType(prefixType)))
      ? prefix[2].trim() : identifier
    const key = JSON.stringify([type, value])
    if (identifierKeys.has(key)) continue
    try {
      const validated = parseAdditionalBookMetadata({ identifiers: [{ type, value }] }).identifiers?.[0]
      if (!validated) continue
      identifiers.push(validated)
      identifierKeys.add(key)
      if (identifiers.length === 50) break
    } catch {
      // An individual identifier can be unusable even when other identifiers are valid.
    }
  }
  set('identifiers', identifiers)
  return Object.keys(extracted).length ? extracted : undefined
}

function resolveItem(packagePath: string, href: string) {
  const relative = decodeURIComponent(href.split(/[?#]/, 1)[0])
  if (!relative || relative.startsWith('/') || /[\\:\0]/.test(relative)) return null
  const path = posix.normalize(posix.join(posix.dirname(packagePath), relative))
  return path === '..' || path.startsWith('../') ? null : path
}

async function readEntry(zip: ZipFile, entry: Entry | undefined, limit: number) {
  if (!entry || entry.uncompressedSize > limit || entry.compressedSize > limit + 64 * 1024) {
    throw new Error('Missing or oversized EPUB entry.')
  }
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

export function validateCoverImage(bytes: Buffer): Cover {
  let cover: Cover | undefined
  if (bytes.length > 0 && bytes.length <= coverLimit) {
    try { cover = image(bytes) } catch {
      // Image header parsing can throw for unsupported or truncated input.
    }
  }
  if (!cover) throw new Error('Select a PNG, JPEG, GIF, or WebP within the cover image dimensions limit.')
  return cover
}

export async function readCoverImage(path: string): Promise<Cover> {
  const file = await open(path, constants.O_RDONLY | (constants.O_NONBLOCK ?? 0))
  try {
    const stat = await file.stat()
    if (!stat.isFile() || stat.size < 1 || stat.size > coverLimit) {
      throw new Error('Select a regular image file up to 8 MB.')
    }
    const bytes = Buffer.allocUnsafe(stat.size)
    let offset = 0
    while (offset < bytes.length) {
      const { bytesRead } = await file.read(bytes, offset, bytes.length - offset, offset)
      if (!bytesRead) throw new Error('The cover file changed while being read.')
      offset += bytesRead
    }
    const extra = await file.read(Buffer.alloc(1), 0, 1, bytes.length)
    if (extra.bytesRead) throw new Error('The cover file changed while being read.')
    return validateCoverImage(bytes)
  } finally {
    await file.close()
  }
}

interface EpubPackage {
  book: { metadata?: Record<string, unknown>; manifest?: { item?: unknown }; spine?: { itemref?: unknown } }
  opf: Buffer
  read(path: string, limit: number): Promise<Buffer>
  resolve(href: string): string | null
}

const archiveOptions = { autoClose: false, lazyEntries: true, strictFileNames: true }

async function openReaderArchive(file: string) {
  const flags = constants.O_RDONLY | (constants.O_NONBLOCK ?? 0) | (constants.O_NOFOLLOW ?? 0)
  const fd = await promisify(openDescriptor)(file, flags)
  try {
    const info = await promisify(fstat)(fd)
    if (!info.isFile()) throw new Error('The EPUB must be a regular file.')
    if (info.size > 512 * 1024 * 1024) throw new Error('EPUB exceeds the 512 MiB reader limit.')
    // The ZIP object takes ownership of the descriptor once the archive opens.
    return await fromFdPromise(fd, archiveOptions)
  } catch (error) {
    await promisify(close)(fd)
    throw error
  }
}

export async function withEpubPackage<T>(file: string, use: (packageData: EpubPackage) => T | Promise<T>, reading = false) {
  const zip = reading ? await openReaderArchive(file) : await openPromise(file, archiveOptions)
  try {
    if (reading && zip.fileSize > 512 * 1024 * 1024) throw new Error('EPUB exceeds the 512 MiB reader limit.')
    if (zip.entryCount > 10_000) throw new Error('EPUB contains too many entries.')
    const entries = new Map<string, Entry>()
    let indexSize = 0
    for await (const entry of zip.eachEntry()) {
      indexSize += entry.fileNameLength + entry.extraFieldLength + entry.fileCommentLength
      if (reading && indexSize > 8 * 1024 * 1024) throw new Error('EPUB archive index is too large for the reader.')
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
    const opf = await readEntry(zip, entries.get(packagePath), xmlLimit)
    const { package: book } = xml(opf)
    if (!book || typeof book !== 'object') throw new Error('EPUB package document is invalid.')
    return await use({ book, opf,
      read: (path, limit) => readEntry(zip, entries.get(path), limit),
      resolve: href => {
        const path = resolveItem(packagePath, href)
        return path && entries.has(path) ? path : null
      },
    })
  } finally {
    zip.close()
  }
}

export async function inspectEpub(file: string, fallbackTitle: string) {
  return withEpubPackage(file, async ({ book, opf, read, resolve }) => {
    if (!book.metadata) throw new Error('EPUB metadata is missing.')
    const titleEntry = asArray(book.metadata.title).find(entry => metadataText(entry))
    const creators = asArray(book.metadata.creator).filter(entry => metadataText(entry)).slice(0, 50)
    const title = metadataText(titleEntry) || fallbackTitle
    const authors = creators.map(entry => metadataText(entry))
    const items = asArray(book.manifest?.item) as Record<string, string>[]
    const metadata = asArray(book.metadata.meta) as Record<string, string>[]
    const oldCoverId = metadata.find(item => item?.['@_name'] === 'cover')?.['@_content']
    const coverItem = items.find(item => item?.['@_properties']?.split(/\s+/).includes('cover-image')) ??
      (oldCoverId ? items.find(item => item?.['@_id'] === oldCoverId) : undefined)
    let cover: Cover | undefined
    const href = coverItem?.['@_href']
    if (href) {
      try {
        const coverPath = resolve(href)
        if (coverPath) cover = image(await read(coverPath, coverLimit))
      } catch {
        // Covers are optional. Import the validated book when its cover is unusable.
      }
    }
    return { title, authors, cover, metadata: extractMetadata(book.metadata, titleEntry, creators, opf) }
  })
}
