import { createHash } from 'node:crypto'
import { XMLParser, XMLValidator } from 'fast-xml-parser'
import { epubAccessibilityLabels, maxEpubChapters, parseEpubChapterIndex, parseEpubPercentage,
  type EpubAccessibility, type EpubAccessibilityField, type EpubChapter, type EpubReadingTarget } from '../shared/epub-reader.js'
import { withEpubPackage } from './epub.js'
import { linkResolver, rasterTypes, readEpubContent, readEpubContents, readStyleRules, type XmlNode } from './epub-content.js'

const chapterBytes = 1024 * 1024
const maxChapterText = 120_000
const maxBlocks = 2000
const maxScannedChapters = 500
const maxScannedBytes = 32 * 1024 * 1024
const supportedTypes = new Set(['application/xhtml+xml', 'text/html'])
const blockTags = new Set([
  'address', 'article', 'aside', 'blockquote', 'caption', 'dd', 'div', 'dl', 'dt', 'figcaption', 'figure',
  'footer', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'header', 'li', 'main', 'p', 'pre', 'section', 'td', 'th',
])
const skippedTags = new Set([
  'audio', 'canvas', 'embed', 'head', 'iframe', 'math', 'noscript', 'object', 'rp', 'rt',
  'script', 'style', 'svg', 'template', 'textarea', 'title', 'video',
])
const parser = new XMLParser({
  preserveOrder: true,
  ignoreAttributes: false,
  removeNSPrefix: true,
  transformTagName: name => name.toLowerCase(),
  parseTagValue: false,
  trimValues: false,
  htmlEntities: true,
  maxNestedTags: 100,
})

const list = (value: unknown): unknown[] => value == null ? [] : Array.isArray(value) ? value : [value]

function attr(node: unknown, name: string) {
  const value = (node as XmlNode | null)?.[`@_${name}`]
  return typeof value === 'string' ? value.trim() : ''
}

function embeddedDocument(bytes: Buffer): XmlNode[] {
  const content = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  // Remove the optional HTML or XHTML declaration without resolving its external DTD.
  const markup = content.replace(/^(\s*(?:<\?xml[^?]*\?>\s*)?)<!DOCTYPE\s+html(?:\s+(?:SYSTEM\s+["'][^"'<>\[\]]*["']|PUBLIC\s+["'][^"'<>\[\]]*["']\s+["'][^"'<>\[\]]*["']))?\s*>/i, '$1')
  if (markup.includes('\0') || /<!\s*(DOCTYPE|ENTITY)\b/i.test(markup) ||
      XMLValidator.validate(markup) !== true) throw new Error('This EPUB chapter does not contain supported XHTML.')
  return parser.parse(markup) as XmlNode[]
}

function child(nodes: unknown, tag: string): XmlNode[] | undefined {
  if (!Array.isArray(nodes)) return
  return nodes.find((node: XmlNode) => Array.isArray(node[tag]))?.[tag]
}

function extractText(nodes: XmlNode[], append: (part: string) => void, flush: () => void, stop: () => boolean) {
  for (const node of nodes) {
    if (stop()) break
    for (const [tag, value] of Object.entries(node)) {
      if (tag === '#text' && typeof value === 'string') append(value)
      if (tag === 'br' || tag === 'hr') flush()
      if (!Array.isArray(value) || !/^[a-z]/.test(tag) || skippedTags.has(tag)) continue
      const block = blockTags.has(tag)
      if (block) flush()
      extractText(value, append, flush, stop)
      if (block) flush()
    }
  }
}

function trimText(value: string) {
  return value.replace(/[\t\n\r\f \u00a0]+/g, ' ').trim()
}

function sliceText(value: string, max: number) {
  return value.slice(0, max).replace(/[\uD800-\uDBFF]$/, '')
}

function readDocument(bytes: Buffer) {
  const html = child(embeddedDocument(bytes), 'html')
  const body = child(html, 'body')
  const head = child(html, 'head') ?? []
  if (!body) throw new Error('The EPUB chapter has no text document.')
  const titleParts: string[] = []
  extractText(child(head, 'title') ?? [], part => titleParts.push(part), () => {}, () => false)
  const title = sliceText(trimText(titleParts.join('')), 500) || undefined

  const blocks: string[] = []
  let textLength = 0
  let truncated = false
  let pending: string[] = []
  function flush() {
    const block = trimText(pending.join(''))
    pending = []
    if (!block || truncated) return
    if (blocks.length === maxBlocks) {
      truncated = true
      return
    }
    const remaining = maxChapterText - textLength
    const bounded = sliceText(block, remaining)
    if (bounded) {
      blocks.push(bounded)
      textLength += bounded.length
    }
    if (bounded.length < block.length) truncated = true
  }
  extractText(body, part => pending.push(part), flush, () => truncated)
  flush()
  return { body, head, title, blocks, truncated }
}

function accessibilityMetadata(metadata: Record<string, unknown> | undefined, prefix: string) {
  const aliases = new Map([['schema', 'schema'], ['dcterms', 'dcterms']])
  for (const [, name, uri] of prefix.matchAll(/([a-z][\w.-]*):\s+(\S+)/gi)) {
    if (/^https?:\/\/schema\.org\/$/.test(uri)) aliases.set(name, 'schema')
    if (uri === 'http://purl.org/dc/terms/') aliases.set(name, 'dcterms')
  }
  const fields: EpubAccessibility = {}
  for (const item of list(metadata?.meta)) {
    if (attr(item, 'refines')) continue
    const property = attr(item, 'property')
    const [name, field, ...rest] = (property || attr(item, 'name')).split(':')
    if (rest.length || !field) continue
    const key = field.toLowerCase() as EpubAccessibilityField
    const vocabulary = key === 'conformsto' ? 'dcterms' : 'schema'
    if (!Object.hasOwn(epubAccessibilityLabels, key) || aliases.get(name) !== vocabulary) continue
    const raw = property ? (item as XmlNode)['#text'] : attr(item, 'content')
    if (typeof raw !== 'string') continue
    const value = sliceText(raw.trim(), key === 'accessibilitysummary' ? 2_000 : 300)
    const values = fields[key] ?? []
    if (!value || values.includes(value) || values.length >= (key === 'accessibilitysummary' ? 3 : 20)) continue
    fields[key] = [...values, value]
  }
  return Object.keys(fields).length ? fields : undefined
}

type ReadEntry = (path: string, limit: number) => Promise<Buffer>
interface ChapterResources {
  images: Map<string, string>
  stylesheets: Set<string>
  nav?: string
  ncx?: string
}

function withChapters<T>(file: string, use: (chapters: string[], read: ReadEntry,
  accessibility: () => EpubAccessibility | undefined, resources: ChapterResources) => Promise<T>, strict = false) {
  return withEpubPackage(file, async ({ book, resolve, read }) => {
    const spine = list(book.spine?.itemref)
    if (spine.length > maxEpubChapters) throw new Error('EPUB contains too many spine entries.')
    const manifest = new Map<string, string>()
    const resources: ChapterResources = { images: new Map(), stylesheets: new Set() }
    const tocId = attr(book.spine, 'toc')
    for (const item of list(book.manifest?.item)) {
      const id = attr(item, 'id')
      if (!id) continue
      const type = attr(item, 'media-type')
      const href = attr(item, 'href')
      if (supportedTypes.has(type)) manifest.set(id, href)
      let path: string | null = null
      try { if (href) path = resolve(href) } catch { /* Invalid archive reference. */ }
      if (!path) continue
      if (rasterTypes.has(type)) resources.images.set(path, type)
      if (type === 'text/css') resources.stylesheets.add(path)
      if (supportedTypes.has(type) && attr(item, 'properties').split(/\s+/u).includes('nav')) resources.nav ??= path
      if (type === 'application/x-dtbncx+xml' && (!tocId || id === tocId)) resources.ncx ??= path
    }
    const chapters: string[] = []
    for (const item of spine) {
      if (attr(item, 'linear') === 'no') continue
      const href = manifest.get(attr(item, 'idref'))
      let path: string | null = null
      try { if (href) path = resolve(href) } catch { /* Invalid archive reference. */ }
      if (path) chapters.push(path)
      else if (strict) throw new Error('This EPUB contains an unsupported reading section.')
    }
    if (!chapters.length) throw new Error('This EPUB has no readable text chapters.')
    return use(chapters, read, () => accessibilityMetadata(book.metadata, attr(book, 'prefix')), resources)
  }, true)
}

async function readChapter(index: number, chapters: string[], read: ReadEntry,
  accessibility: EpubAccessibility | undefined, resources: ChapterResources): Promise<EpubChapter> {
  const path = chapters[index]
  const { body, head, title, blocks, truncated } = readDocument(await read(path, chapterBytes))
  const resolveLink = linkResolver(chapters)
  const rules = await readStyleRules(head, path, read, resources.stylesheets)
  const rich = await readEpubContent(body, path, index, read, resources.images, resolveLink, rules)
  const contents = await readEpubContents(resources.nav, resources.ncx, read, embeddedDocument, resolveLink)
  return {
    index, total: chapters.length, title, blocks, truncated: truncated || rich.truncated,
    ...(rich.content.length ? { content: rich.content } : {}), ...(contents.length ? { contents } : {}),
    ...(accessibility ? { accessibility } : {}),
  }
}

export async function readEpubChapter(file: string, chapterIndex: number): Promise<EpubChapter> {
  const index = parseEpubChapterIndex(chapterIndex)
  return withChapters(file, async (chapters, read, accessibility, resources) => {
    if (index >= chapters.length) throw new Error('The requested EPUB chapter is unavailable.')
    return readChapter(index, chapters, read, accessibility(), resources)
  })
}

export async function readEpubAtPercentage(file: string, percentage: number): Promise<EpubReadingTarget> {
  const percent = parseEpubPercentage(percentage)
  return withChapters(file, async (chapters, read, accessibility, resources) => {
    // The endpoints can open directly without scanning the book.
    let index = percent === 100 ? chapters.length - 1 : 0
    let fraction = percent === 100 ? 1 : 0
    if (percent > 0 && percent < 100) {
      const limit = 'This EPUB exceeds the percentage navigation limit. Use the Section menu.'
      if (chapters.length > maxScannedChapters) throw new Error(limit)
      let bytes = 0
      const lengths: number[] = []
      for (const path of chapters) {
        const content = await read(path, chapterBytes)
        bytes += content.byteLength
        if (bytes > maxScannedBytes) throw new Error(limit)
        const section = readDocument(content)
        lengths.push(section.blocks.reduce((length, block) => length + block.length, 0))
      }
      const total = lengths.reduce((sum, length) => sum + length, 0)
      if (!total) throw new Error('This EPUB has no text to measure. Use the Section menu.')
      let start = 0
      for (const [section, length] of lengths.entries()) {
        if (!length) continue
        // Compare before dividing to keep exact boundaries on the following section.
        const offset = total * percent - start * 100
        index = section
        fraction = Math.min(1, offset / (length * 100))
        if (offset < length * 100) break
        start += length
      }
    }
    return { chapter: await readChapter(index, chapters, read, accessibility(), resources), fraction }
  })
}

export function booklaneSection(file: string, location: { index: number } | { digest: string }) {
  return withChapters(file, async (chapters, read) => {
    const digest = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex')
    if ('index' in location) {
      if (location.index >= chapters.length) return undefined
      const bytes = await read(chapters[location.index], chapterBytes)
      readDocument(bytes)
      return { index: location.index, digest: digest(bytes) }
    }
    if (chapters.length > maxScannedChapters) return undefined
    let match: number | undefined
    let scanned = 0
    for (const [index, path] of chapters.entries()) {
      const bytes = await read(path, chapterBytes)
      scanned += bytes.length
      if (scanned > maxScannedBytes) return undefined
      if (digest(bytes) !== location.digest) continue
      if (match !== undefined) return undefined
      readDocument(bytes)
      match = index
    }
    return match === undefined ? undefined : { index: match, digest: location.digest }
  })
}

export function readEpubForPrint(file: string) {
  return withChapters(file, async (chapters, read) => {
    const sections: { title?: string; blocks: string[] }[] = []
    let textLength = 0
    let blocks = 0
    let bytes = 0
    const limit = 'This EPUB exceeds the text conversion limit.'
    if (chapters.length > maxScannedChapters) throw new Error(limit)
    for (const path of chapters) {
      const chapter = await read(path, chapterBytes)
      bytes += chapter.byteLength
      if (bytes > maxScannedBytes) throw new Error(limit)
      const section = readDocument(chapter)
      if (!section.blocks.length) continue
      textLength += section.blocks.reduce((length, block) => length + block.length, section.title?.length ?? 0)
      blocks += section.blocks.length
      if (section.truncated || textLength > 1_000_000 || blocks > 15_000) throw new Error(limit)
      sections.push({ title: section.title, blocks: section.blocks })
    }
    if (!sections.length) throw new Error('This EPUB has no readable text to convert.')
    return sections
  }, true)
}
