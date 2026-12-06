import { imageSize } from 'image-size'
import { epubContentTags, type EpubContentNode, type EpubContentTag, type EpubContentsEntry,
  type EpubLinkTarget } from '../shared/epub-reader.js'
import { resolveEpubItem } from './epub.js'

export type XmlNode = Record<string, unknown>
type ReadEntry = (path: string, limit: number) => Promise<Buffer>

const maxText = 120_000
const maxNodes = 12_000
const maxImageBytes = 2 * 1024 * 1024
const maxImageTotal = 6 * 1024 * 1024
const maxImagePixels = 12_000_000
const maxTotalImagePixels = 24_000_000
const maxContentDepth = 80
const maxImages = 12
const maxContents = 500
const maxContentsBytes = 512 * 1024
const tags = new Set<string>(epubContentTags)
export const rasterTypes = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp'])
const skipped = new Set([
  'audio', 'button', 'canvas', 'embed', 'form', 'head', 'iframe', 'input', 'math', 'noscript', 'object',
  'script', 'select', 'style', 'svg', 'template', 'textarea', 'title', 'video',
])

export function xmlChildren(node: XmlNode, tag: string): XmlNode[] {
  const value = node[tag]
  return Array.isArray(value) ? value : []
}

function xmlAttr(node: XmlNode, name: string) {
  const value = (node[':@'] as XmlNode | undefined)?.[`@_${name}`]
  return typeof value === 'string' ? value.trim() : ''
}

function bounded(value: string, length: number) {
  return value.slice(0, length).replace(/[\uD800-\uDBFF]$/, '')
}

function anchorName(value: string) {
  return value && value.length <= 256 && !/[\s\u0000-\u001f\u007f]/u.test(value) ? value : undefined
}

export function linkResolver(chapters: readonly string[]) {
  const indices = new Map<string, number>()
  for (const [index, path] of chapters.entries()) if (!indices.has(path)) indices.set(path, index)
  return (source: string, href: string, currentIndex?: number): EpubLinkTarget | undefined => {
    if (!href || href.length > 2048) return
    const marker = href.indexOf('#')
    const relative = marker === -1 ? href : href.slice(0, marker)
    if (relative.includes('?')) return
    const path = relative ? resolveEpubItem(source, relative) : source
    if (!path) return
    const index = path === source && currentIndex !== undefined ? currentIndex : indices.get(path)
    if (index === undefined) return
    let anchor: string | undefined
    if (marker !== -1 && marker + 1 < href.length) {
      try { anchor = anchorName(decodeURIComponent(href.slice(marker + 1))) } catch { return }
      if (!anchor) return
    }
    return { index, ...(anchor && { anchor }) }
  }
}

type Element = Extract<EpubContentNode, { kind: 'element' }>
type Style = Pick<Element, 'align' | 'fontStyle' | 'fontWeight'>
type StyleRules = Map<string, Style>
const maxStylesheets = 4
const maxStylesheetBytes = 64 * 1024
const maxStyleRules = 300

function alignment(value: string) {
  if (value === 'left' || value === 'right' || value === 'center' || value === 'justify') return value
}

function declarations(css: string): Style {
  const style: Style = {}
  for (const declaration of css.split(';')) {
    const match = /^\s*(text-align|font-style|font-weight)\s*:\s*([a-z0-9-]+)\s*$/i.exec(declaration)
    if (!match) continue
    const property = match[1].toLowerCase()
    const value = match[2].toLowerCase()
    if (property === 'text-align') {
      const align = alignment(value)
      if (align) style.align = align
    }
    if (property === 'font-style' && (value === 'normal' || value === 'italic' || value === 'oblique')) {
      style.fontStyle = value
    }
    if (property === 'font-weight') {
      if (value === 'normal' || value === '400') style.fontWeight = 'normal'
      if (value === 'bold' || /^(?:[7-9]00)$/.test(value)) style.fontWeight = 'bold'
    }
  }
  return style
}

function parseStyleRules(css: string, rules: StyleRules) {
  const source = css.replace(/\/\*[\s\S]*?\*\//g, '')
  let cursor = 0
  while (cursor < source.length && rules.size < maxStyleRules) {
    const open = source.indexOf('{', cursor)
    if (open < 0) break
    const selectorText = source.slice(cursor, open)
    const selectors = selectorText.slice(selectorText.lastIndexOf(';') + 1).split(',')
    let end = open + 1
    let depth = 1
    let nested = false
    while (end < source.length && depth) {
      const character = source[end++]
      if (character === '{') {
        depth++
        nested = true
      } else if (character === '}') depth--
    }
    cursor = end
    if (nested || depth) continue
    const style = declarations(source.slice(open + 1, end - 1))
    if (!Object.keys(style).length) continue
    for (const selector of selectors) {
      const key = selector.trim()
      if (/^(?:[a-z][a-z0-9-]{0,39}(?:\.[a-zA-Z_-][a-zA-Z0-9_-]{0,63})?|\.[a-zA-Z_-][a-zA-Z0-9_-]{0,63})$/.test(key)) {
        rules.set(key, { ...rules.get(key), ...style })
      }
      if (rules.size === maxStyleRules) break
    }
  }
}

export async function readStyleRules(head: XmlNode[], path: string, read: ReadEntry, stylesheets: ReadonlySet<string>) {
  const rules: StyleRules = new Map()
  const used = new Set<string>()
  let count = 0
  for (const node of head) {
    if (count >= maxStylesheets || rules.size >= maxStyleRules) break
    if (Object.hasOwn(node, 'style')) {
      count++
      parseStyleRules(bounded(textLabel(xmlChildren(node, 'style')), maxStylesheetBytes), rules)
    } else if (Object.hasOwn(node, 'link') && xmlAttr(node, 'rel').toLowerCase().split(/\s+/u).includes('stylesheet')) {
      const href = xmlAttr(node, 'href')
      const destination = href && href.length <= 2048 && !/[#?]/.test(href) ? resolveEpubItem(path, href) : null
      if (!destination || !stylesheets.has(destination) || used.has(destination)) continue
      used.add(destination)
      count++
      try {
        parseStyleRules(new TextDecoder('utf-8', { fatal: true }).decode(await read(destination, maxStylesheetBytes)), rules)
      } catch {
        // Unavailable or oversized stylesheets cannot affect the chapter.
      }
    }
  }
  return rules
}

function presentation(node: XmlNode, tag: string, rules: StyleRules): Pick<Element, 'align' | 'direction' | 'fontStyle' | 'fontWeight'> {
  const inlineStyle = xmlAttr(node, 'style')
  const align = alignment(xmlAttr(node, 'align').toLowerCase())
  const direction = xmlAttr(node, 'dir').toLowerCase()
  const style: Style = { ...(align && { align }), ...rules.get(tag) }
  const classes = bounded(xmlAttr(node, 'class'), 512).split(/\s+/u).slice(0, 12)
  for (const name of classes) Object.assign(style, rules.get('.' + name))
  for (const name of classes) Object.assign(style, rules.get(tag + '.' + name))
  return {
    ...style,
    ...(inlineStyle.length <= 1024 && declarations(inlineStyle)),
    ...(direction === 'ltr' || direction === 'rtl' || direction === 'auto' ? { direction } : {}),
  }
}

export async function readEpubContent(body: XmlNode[], path: string, index: number, read: ReadEntry,
  raster: ReadonlyMap<string, string>, resolveLink: ReturnType<typeof linkResolver>, rules: StyleRules) {
  let nodes = 0
  let text = 0
  let images = 0
  let imageBytes = 0
  let imagePixels = 0
  let truncated = false
  const imagesByPath = new Map<string, { src: string; bytes: number; width: number; height: number } | null>()
  const anchors = new Set<string>()

  async function image(node: XmlNode) {
    const href = xmlAttr(node, 'src')
    if (!href || href.length > 2048 || /[#?]/.test(href)) return
    const destination = resolveEpubItem(path, href)
    const mime = destination && raster.get(destination)
    if (!destination || !mime) return
    if (images >= maxImages || imageBytes >= maxImageTotal) {
      truncated = true
      return
    }
    images++
    let resource = imagesByPath.get(destination)
    if (resource === undefined) {
      try {
        const bytes = await read(destination, maxImageBytes)
        const { type, width, height } = imageSize(bytes)
        const detected = type === 'jpg' ? 'image/jpeg' : `image/${type}`
        if (detected === mime && width > 0 && height > 0 && width <= 4096 && height <= 4096 && width * height <= maxImagePixels) {
          resource = { src: `data:${mime};base64,${bytes.toString('base64')}`, bytes: bytes.length, width, height }
        }
      } catch {
        // Missing, oversized, and unsupported images cannot reach the reader.
      }
      imagesByPath.set(destination, resource ?? null)
    }
    if (!resource) return
    const pixels = resource.width * resource.height
    if (imageBytes + resource.bytes > maxImageTotal || imagePixels + pixels > maxTotalImagePixels) {
      truncated = true
      return
    }
    imageBytes += resource.bytes
    imagePixels += pixels
    return resource
  }

  async function walk(source: XmlNode[], depth = 0): Promise<EpubContentNode[]> {
    if (depth >= maxContentDepth) {
      truncated = true
      return []
    }
    const result: EpubContentNode[] = []
    for (const node of source) {
      if (++nodes > maxNodes) {
        truncated = true
        break
      }
      const tag = Object.keys(node).find(key => key !== ':@')
      if (!tag) continue
      const value = node[tag]
      if (tag === '#text' && typeof value === 'string') {
        const part = bounded(value, maxText - text)
        if (part) result.push({ kind: 'text', text: part })
        text += part.length
        if (part.length < value.length) truncated = true
        continue
      }
      if (!Array.isArray(value) || !/^[a-z]/.test(tag) || skipped.has(tag)) continue
      const requested = anchorName(xmlAttr(node, 'id') || (tag === 'a' ? xmlAttr(node, 'name') : ''))
      const anchor = requested && !anchors.has(requested) ? requested : undefined
      if (anchor) anchors.add(anchor)
      if (tag === 'img') {
        const resource = await image(node)
        const alt = bounded(xmlAttr(node, 'alt'), 500)
        if (resource) {
          const { src, width, height } = resource
          result.push({ kind: 'image', src, alt, width, height, ...(anchor && { anchor }) })
        }
        else if (alt || anchor) result.push({ kind: 'element', tag: 'span',
          children: alt ? [{ kind: 'text', text: alt }] : [], ...(anchor && { anchor }) })
        continue
      }
      const children = await walk(value, depth + 1)
      if (tags.has(tag) || anchor) {
        const target = tag === 'a' ? resolveLink(path, xmlAttr(node, 'href'), index) : undefined
        result.push({ kind: 'element', tag: tags.has(tag) ? tag as EpubContentTag : 'span', children,
          ...presentation(node, tag, rules), ...(anchor && { anchor }), ...(target && { target }) })
      } else {
        result.push(...children)
      }
    }
    return result
  }

  return { content: await walk(body), truncated }
}

function textLabel(nodes: XmlNode[]): string {
  return nodes.map(node => {
    if (typeof node['#text'] === 'string') return node['#text']
    return Object.entries(node).filter(([tag, value]) => Array.isArray(value) && !skipped.has(tag))
      .map(([, children]) => textLabel(children as XmlNode[])).join('')
  }).join('')
}

export async function readEpubContents(nav: string | undefined, ncx: string | undefined, read: ReadEntry,
  parseDocument: (bytes: Buffer) => XmlNode[], resolveLink: ReturnType<typeof linkResolver>) {
  const contents: EpubContentsEntry[] = []
  function add(path: string, href: string, nodes: XmlNode[], depth: number) {
    const target = resolveLink(path, href)
    if (!target) return
    const label = bounded(textLabel(nodes).replace(/\s+/gu, ' ').trim(), 500)
    if (label) contents.push({ label, target, depth })
  }

  function navLists(path: string, elements: XmlNode[], depth: number) {
    for (const element of elements) {
      for (const list of xmlChildren(element, 'ol')) {
        if (contents.length >= maxContents) return
        const item = xmlChildren(list, 'li')
        if (!item.length) continue
        const anchor = item.find(entry => Object.hasOwn(entry, 'a'))
        if (anchor) add(path, xmlAttr(anchor, 'href'), xmlChildren(anchor, 'a'), depth)
        navLists(path, item, depth + 1)
      }
    }
  }

  function ncxPoints(path: string, elements: XmlNode[], depth: number) {
    for (const element of elements) {
      if (contents.length >= maxContents) return
      const point = xmlChildren(element, 'navpoint')
      if (!point.length) continue
      const source = point.find(node => Object.hasOwn(node, 'content'))
      const label = point.flatMap(node => xmlChildren(node, 'navlabel')).flatMap(node => xmlChildren(node, 'text'))
      if (source) add(path, xmlAttr(source, 'src'), label, depth)
      ncxPoints(path, point, depth + 1)
    }
  }

  if (nav) {
    try {
      const html = parseDocument(await read(nav, maxContentsBytes)).flatMap(node => xmlChildren(node, 'html'))
      const body = html.flatMap(node => xmlChildren(node, 'body'))
      function findToc(elements: XmlNode[]): XmlNode | undefined {
        for (const element of elements) {
          if (Object.hasOwn(element, 'nav') && xmlAttr(element, 'type').split(/\s+/u).includes('toc')) return element
          for (const [tag, children] of Object.entries(element)) {
            if (!Array.isArray(children) || skipped.has(tag)) continue
            const found = findToc(children)
            if (found) return found
          }
        }
      }
      const toc = findToc(body)
      if (toc) navLists(nav, xmlChildren(toc, 'nav'), 0)
    } catch {
      // The navigation document is optional.
    }
  }
  if (!contents.length && ncx) {
    try {
      const root = parseDocument(await read(ncx, maxContentsBytes)).flatMap(node => xmlChildren(node, 'ncx'))
      ncxPoints(ncx, root.flatMap(node => xmlChildren(node, 'navmap')), 0)
    } catch {
      // The navigation document is optional.
    }
  }
  return contents
}
