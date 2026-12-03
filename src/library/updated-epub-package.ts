import { randomUUID } from 'node:crypto'
import { XMLParser, XMLValidator, type XMLMetaData } from 'fast-xml-parser'
import type { BookMetadata } from '../shared/contracts.js'
import type { Cover } from './epub.js'

const opfNamespace = 'http://www.idpf.org/2007/opf'
const dcNamespace = 'http://purl.org/dc/elements/1.1/'
const dctermsNamespace = 'http://purl.org/dc/terms/'
const xmlNamespace = 'http://www.w3.org/XML/1998/namespace'
const xmlOptions = {
  preserveOrder: true, ignoreAttributes: false, parseTagValue: false, trimValues: false,
  commentPropName: '#comment', cdataPropName: '#cdata',
}
const parser = new XMLParser({ ...xmlOptions, processEntities: false, captureMetaData: true })
const sourcePosition = XMLParser.getMetaDataSymbol() as symbol

interface XmlNode {
  ':@'?: Record<string, string>
  [key: symbol]: XMLMetaData | undefined
  [key: string]: unknown
}

type Namespaces = ReadonlyMap<string, string>
type ExpandedName = [namespace: string, local: string]

interface Element {
  node: XmlNode
  name: string
  namespace: string
  local: string
  namespaces: Namespaces
  children: XmlNode[]
}

const invalidXmlCharacter = /[^\u0009\u000a\u000d\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/u
const predefinedEntities = new Map([['amp', '&'], ['apos', "'"], ['quot', '"'], ['lt', '<'], ['gt', '>']])

function decodeEntities(text: string) {
  return text.replace(/&(?:([^&;\s]+);)?/g, (_, entity: string | undefined) => {
    const standard = entity && predefinedEntities.get(entity)
    if (standard) return standard
    const value = entity && /^#x[0-9a-f]+$/i.test(entity) ? Number.parseInt(entity.slice(2), 16)
      : entity && /^#\d+$/.test(entity) ? Number.parseInt(entity.slice(1), 10) : NaN
    if (!Number.isInteger(value) || value > 0x10ffff) throw new Error('Unsupported EPUB XML entity.')
    const character = String.fromCodePoint(value)
    if (invalidXmlCharacter.test(character)) throw new Error('Invalid EPUB XML character reference.')
    return character
  })
}

function nodeName(node: XmlNode) {
  return Object.keys(node).find(key => key !== ':@') ?? ''
}

function normalizeEntities(nodes: XmlNode[]) {
  for (const node of nodes) {
    const name = nodeName(node)
    if (name === '#text') {
      node[name] = decodeEntities(node[name] as string)
      continue
    }
    if (name.startsWith('#') || (name.startsWith('?') && name !== '?xml')) continue
    const attributes = node[':@']
    if (attributes) {
      for (const [key, value] of Object.entries(attributes)) {
        attributes[key] = decodeEntities(value.replace(/[\t\n]/g, ' '))
      }
    }
    if (!name.startsWith('?')) normalizeEntities(node[name] as XmlNode[])
  }
}

function escapeXml(text: string) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\r/g, '&#13;')
}

function serialize(nodes: XmlNode[], source: string): string {
  return nodes.map(node => {
    const name = nodeName(node)
    if (name === '#text') return escapeXml(node[name] as string)
    const children = node[name] as XmlNode[]
    if (name === '#comment') return '<!--' + children[0]['#text'] + '-->'
    if (name === '#cdata') return '<![CDATA[' + children[0]['#text'] + ']]>'
    if (name.startsWith('?')) {
      const position = node[sourcePosition]
      if (position?.startIndex === undefined || position.endIndex === undefined) {
        throw new Error('The EPUB package contains an unsupported processing instruction.')
      }
      return source.slice(position.startIndex, position.endIndex)
    }
    const attributes = Object.entries(node[':@'] ?? {}).map(([key, value]) => {
      const encoded = escapeXml(value).replace(/"/g, '&quot;').replace(/\t/g, '&#9;').replace(/\n/g, '&#10;')
      return ' ' + key.slice(2) + '="' + encoded + '"'
    }).join('')
    return children.length
      ? '<' + name + attributes + '>' + serialize(children, source) + '</' + name + '>'
      : '<' + name + attributes + '/>'
  }).join('')
}

function expanded(name: string, namespaces: Namespaces, isAttribute = false): ExpandedName {
  const colon = name.indexOf(':')
  if (colon === -1) return [isAttribute ? '' : namespaces.get('') ?? '', name]
  const namespace = namespaces.get(name.slice(0, colon))
  if (!namespace || name.indexOf(':', colon + 1) !== -1) throw new Error('Invalid EPUB XML namespace.')
  return [namespace, name.slice(colon + 1)]
}

const namespaceDeclaration = (key: string) => key === '@_xmlns' || key.startsWith('@_xmlns:')

function elements(nodes: XmlNode[], inherited: Namespaces): Element[] {
  return nodes.flatMap(node => {
    const name = nodeName(node)
    if (!name || name.startsWith('#') || name.startsWith('?')) return []
    const attributes = Object.keys(node[':@'] ?? {})
    const declarations = attributes.filter(namespaceDeclaration)
    const namespaces = declarations.length ? new Map([
      ...inherited, ...declarations.map(key => [key.slice(8), node[':@']![key]] as const),
    ]) : inherited
    if (namespaces.get('xml') !== xmlNamespace || namespaces.has('xmlns')) throw new Error('Invalid EPUB XML namespace.')
    const seenAttributes = new Set<string>()
    for (const key of attributes) {
      if (namespaceDeclaration(key)) continue
      const expandedKey = JSON.stringify(expanded(key.slice(2), namespaces, true))
      if (seenAttributes.has(expandedKey)) throw new Error('Duplicate EPUB XML attribute.')
      seenAttributes.add(expandedKey)
    }
    const [namespace, local] = expanded(name, namespaces)
    return [{ node, name, namespace, local, namespaces, children: node[name] as XmlNode[] }]
  })
}

function attribute(element: Element, key: string) {
  return element.node[':@']?.['@_' + key]
}

function namedAttribute(element: Element, namespace: string, local: string) {
  return Object.entries(element.node[':@'] ?? {}).find(([key]) => {
    if (namespaceDeclaration(key)) return false
    const [uri, name] = expanded(key.slice(2), element.namespaces, true)
    return uri === namespace && name === local
  })?.[1]
}

function setAttribute(element: Element, key: string, value: string) {
  const attributes = element.node[':@'] ??= {}
  attributes['@_' + key] = value
}

function textNode(text: string) {
  if (invalidXmlCharacter.test(text)) throw new Error('Book metadata contains a character EPUB XML cannot represent.')
  return { '#text': text }
}

function makeNode(name: string, text?: string, attributes: Record<string, string> = {}): XmlNode {
  const node: XmlNode = { [name]: text === undefined ? [] : [textNode(text)] }
  const entries = Object.entries(attributes)
  if (entries.length) {
    node[':@'] = Object.fromEntries(entries.map(([key, value]) => {
      textNode(value)
      return ['@_' + key, value]
    }))
  }
  return node
}

function readText(element: Element) {
  return element.children.map(node => {
    if (typeof node['#text'] === 'string') return node['#text']
    if (Array.isArray(node['#cdata'])) return (node['#cdata'][0] as XmlNode)?.['#text'] ?? ''
    return ''
  }).join('').trim()
}

function childName(parent: Element, local: string) {
  return parent.name.includes(':') ? parent.name.split(':')[0] + ':' + local : local
}

function onlyChild(parent: Element, local: string) {
  const matches = elements(parent.children, parent.namespaces).filter(
    element => element.namespace === opfNamespace && element.local === local,
  )
  if (matches.length !== 1) throw new Error('The EPUB is missing a single ' + local + ' element.')
  return matches[0]
}

function readPackage(opf: Buffer) {
  const markup = new TextDecoder('utf-8', { fatal: true }).decode(opf).replace(/\r\n?/g, '\n')
  if (invalidXmlCharacter.test(markup) || /<!\s*(DOCTYPE|ENTITY)\b/i.test(markup)) {
    throw new Error('Unsupported EPUB XML declaration or character.')
  }
  if (XMLValidator.validate(markup) !== true) throw new Error('Invalid EPUB package XML.')
  const nodes = parser.parse(markup) as XmlNode[]
  normalizeEntities(nodes)
  const declaration = nodes.find(node => node['?xml'])
  if (declaration?.[':@']?.['@_encoding'] && !/^utf-8$/i.test(declaration[':@']['@_encoding'])) {
    throw new Error('Only UTF-8 EPUB packages are supported.')
  }
  const roots = elements(nodes, new Map([['xml', xmlNamespace]]))
  const root = roots[0]
  if (roots.length !== 1 || root.local !== 'package' || root.namespace !== opfNamespace) {
    throw new Error('Invalid EPUB package element.')
  }
  const version = attribute(root, 'version')
  if (!version || !/^[23]\.\d+$/.test(version)) throw new Error('Only EPUB 2 and EPUB 3 packages are supported.')
  return { nodes, markup, root, epub3: version.startsWith('3.') }
}

function removeNodes(parent: Element, removed: Set<XmlNode>) {
  // Keep the original array so its owning ordered XML node still points to it.
  let next = 0
  for (const node of parent.children) {
    if (!removed.has(node)) parent.children[next++] = node
  }
  parent.children.length = next
}

function updateMetadata(root: Element, metadata: Element, book: BookMetadata, epub3: boolean, newId: (kind: string) => string) {
  const all = elements(metadata.children, metadata.namespaces)
  const dc = (local: string) => all.filter(element => element.namespace === dcNamespace && element.local === local)
  const metas = all.filter(element => element.namespace === opfNamespace && element.local === 'meta')
  const legacy = (name: string) => metas.filter(element => attribute(element, 'name')?.toLowerCase() === name)
  const property = (name: string) => metas.filter(element => attribute(element, 'property')?.toLowerCase() === name)
  const removed = new Set<XmlNode>()
  const remove = (entries: Element[]) => { for (const { node } of entries) removed.add(node) }
  const extra = book.additional ?? {}
  const prefix = [...metadata.namespaces].find(([name, uri]) => name && uri === dcNamespace)?.[0] ?? 'dc'
  const dcAttributes = metadata.namespaces.get(prefix) === dcNamespace ? {} : { ['xmlns:' + prefix]: dcNamespace }
  const opfPrefix = [...metadata.namespaces].find(([name, uri]) => name && uri === opfNamespace)?.[0] ?? 'opf'
  const opfAttributes = metadata.namespaces.get(opfPrefix) === opfNamespace ? {} : { ['xmlns:' + opfPrefix]: opfNamespace }
  const addDc = (local: string, text: string, attrs?: Record<string, string>) => {
    const node = makeNode(prefix + ':' + local, text, { ...dcAttributes, ...attrs })
    metadata.children.push(node)
    return node
  }
  const addMeta = (attrs: Record<string, string>, text?: string) => {
    metadata.children.push(makeNode(childName(metadata, 'meta'), text, attrs))
  }
  const replaceDc = (local: string, values: string[], previous = dc(local), attrs?: Record<string, string>) => {
    const nodes = values.map((value, index) => {
      const entry = previous[index]
      if (!entry) return addDc(local, value, attrs)
      entry.children.splice(0, entry.children.length, textNode(value))
      return entry.node
    })
    remove(previous.slice(values.length))
    return nodes
  }

  const primary = attribute(root, 'unique-identifier')
  const identifiers = dc('identifier')
  const publicationIds = identifiers.filter(entry => primary && attribute(entry, 'id') === primary && readText(entry))
  if (publicationIds.length !== 1) throw new Error('The EPUB publication identifier is missing or ambiguous.')
  const publicationId = publicationIds[0]

  const titles = dc('title')
  const mainTitle = property('title-type').find(entry => readText(entry) === 'main')
  const mainTitleId = mainTitle && attribute(mainTitle, 'refines')
  const title = titles.find(entry => attribute(entry, 'id') && '#' + attribute(entry, 'id') === mainTitleId) ?? titles[0]
  replaceDc('title', [book.title], title ? [title, ...titles.filter(entry => entry !== title)] : [])
  const creators = dc('creator')
  replaceDc('creator', book.authors, creators)

  // These legacy sort fields apply to the full catalog title and author list.
  const sortedIds = new Set([title, ...creators].flatMap(entry => {
    const id = entry && attribute(entry, 'id')
    return id ? ['#' + id] : []
  }))
  remove(property('file-as').filter(entry => sortedIds.has(attribute(entry, 'refines') ?? '')))
  for (const entry of [title, ...creators]) {
    if (!entry) continue
    for (const key of Object.keys(entry.node[':@'] ?? {})) {
      if (namespaceDeclaration(key)) continue
      const [namespace, local] = expanded(key.slice(2), entry.namespaces, true)
      if (namespace === opfNamespace && local === 'file-as') delete entry.node[':@']![key]
    }
  }

  const singleFields = [
    ['publisher', extra.publisher], ['rights', extra.rights], ['type', extra.publicationType], ['description', extra.comments],
  ] as const
  for (const [local, value] of singleFields) replaceDc(local, value ? [value] : [])
  replaceDc('language', extra.languages?.length ? extra.languages : ['und'])
  replaceDc('subject', extra.tags ?? [])

  const dates = dc('date').filter(entry => {
    const event = namedAttribute(entry, opfNamespace, 'event')
    return !event || event.toLowerCase() === 'publication'
  })
  remove([...property('dcterms:issued'), ...all.filter(entry => entry.namespace === dctermsNamespace && entry.local === 'issued')])
  replaceDc('date', extra.publicationDate ? [extra.publicationDate] : [], dates)

  remove(identifiers.filter(entry => entry !== publicationId))
  const publicationValue = readText(publicationId)
  for (const { type, value } of extra.identifiers ?? []) {
    const qualified = /^[a-z][\w.-]*:/i.test(value) ? value : type + ':' + value
    if (publicationValue === value || publicationValue === qualified || publicationValue === 'urn:' + qualified) continue
    if (epub3) addDc('identifier', /^[a-z][\w.-]*$/i.test(type) ? qualified : value)
    else addDc('identifier', value, { ...opfAttributes, [opfPrefix + ':scheme']: type })
  }

  const seriesIds = new Set(property('collection-type').filter(entry => readText(entry).toLowerCase() === 'series')
    .map(entry => attribute(entry, 'refines')))
  remove(property('belongs-to-collection').filter(entry => {
    const id = attribute(entry, 'id')
    return id && seriesIds.has('#' + id)
  }))
  const legacyFields = [
    ['calibre:title_sort', extra.titleSort],
    ['calibre:author_sort', extra.authorSort],
    ['calibre:book_producer', extra.bookProducer],
    ['calibre:publication_type', undefined],
    ['calibre:series', epub3 ? undefined : extra.series],
    ['calibre:series_index', !epub3 && extra.series ? extra.seriesIndex : undefined],
    ['calibre:rating', extra.rating === undefined ? undefined : extra.rating * 2],
    ['calibre:pages', extra.pages],
    ['schema:numberofpages', undefined],
  ] as const
  for (const [name, value] of legacyFields) {
    remove([...legacy(name), ...property(name).filter(entry => !attribute(entry, 'refines'))])
    if (value !== undefined) addMeta({ name, content: String(value) })
  }
  if (epub3 && extra.series) {
    const id = newId('series')
    addMeta({ id, property: 'belongs-to-collection' }, extra.series)
    addMeta({ refines: '#' + id, property: 'collection-type' }, 'series')
    if (extra.seriesIndex !== undefined) addMeta({ refines: '#' + id, property: 'group-position' }, String(extra.seriesIndex))
  }
  if (epub3) {
    remove(property('dcterms:modified').filter(entry => !attribute(entry, 'refines')))
    addMeta({ property: 'dcterms:modified' }, new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'))
  }

  // Remove refinements of any replaced identifiers or removed metadata, including nested refinements.
  const refinements = new Map<string, Element[]>()
  const removedIds: string[] = []
  for (const entry of all) {
    const id = attribute(entry, 'id')
    if (removed.has(entry.node) && id) removedIds.push('#' + id)
    const refines = attribute(entry, 'refines')
    if (refines) {
      const entries = refinements.get(refines) ?? []
      entries.push(entry)
      refinements.set(refines, entries)
    }
  }
  for (const target of removedIds) {
    for (const entry of refinements.get(target) ?? []) {
      if (removed.has(entry.node)) continue
      removed.add(entry.node)
      const id = attribute(entry, 'id')
      if (id) removedIds.push('#' + id)
    }
  }
  removeNodes(metadata, removed)
}

const coverExtensions: Record<Cover['mime'], string> = {
  'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp',
}

function installCover(root: Element, metadata: Element, manifest: Element, cover: Cover, epub3: boolean, newId: (kind: string) => string) {
  if (!epub3 && cover.mime === 'image/webp') {
    throw new Error('Choose a PNG, JPEG, or GIF cover for EPUB 2.')
  }
  const legacy = elements(metadata.children, metadata.namespaces).filter(entry =>
    entry.namespace === opfNamespace && entry.local === 'meta' && attribute(entry, 'name')?.toLowerCase() === 'cover',
  )
  const items = elements(manifest.children, manifest.namespaces).filter(
    element => element.namespace === opfNamespace && element.local === 'item',
  )
  const properties = (entry: Element) => attribute(entry, 'properties')?.trim().split(/\s+/).filter(Boolean) ?? []
  const designated = items.filter(item => properties(item).includes('cover-image'))
  const legacyIds = new Set(legacy.map(entry => attribute(entry, 'content')).filter(Boolean))
  const existing = designated[0] ?? items.find(item => legacyIds.has(attribute(item, 'id')))
  const previousHref = existing && attribute(existing, 'href')
  if (existing && (!previousHref || !attribute(existing, 'id') || !attribute(existing, 'media-type')?.startsWith('image/'))) {
    throw new Error('The EPUB cover manifest item is invalid.')
  }
  if ([root, manifest, existing].some(entry => entry && namedAttribute(entry, xmlNamespace, 'base') !== undefined)) {
    throw new Error('Cannot update the cover of an EPUB package that uses xml:base.')
  }
  const reusableHref = existing && attribute(existing, 'media-type') === cover.mime
    && previousHref && !/^[\s/]|[?#:\\]/.test(previousHref) ? previousHref : undefined
  const href = reusableHref ?? 'passalibre-cover-' + randomUUID() + '.' + coverExtensions[cover.mime]
  if (items.some(item => item !== existing && attribute(item, 'href') === href)) {
    throw new Error('The EPUB cover path is shared by multiple manifest items.')
  }
  const id = reusableHref && existing && attribute(existing, 'id') || newId('cover')
  for (const entry of designated) {
    if (entry === existing && reusableHref && epub3) continue
    const remaining = properties(entry).filter(property => property !== 'cover-image')
    if (remaining.length) setAttribute(entry, 'properties', remaining.join(' '))
    else delete entry.node[':@']?.['@_properties']
  }
  if (existing && reusableHref) {
    if (epub3) setAttribute(existing, 'properties', [...new Set([...properties(existing), 'cover-image'])].join(' '))
  } else {
    const attrs: Record<string, string> = { id, href, 'media-type': cover.mime }
    if (epub3) attrs.properties = 'cover-image'
    manifest.children.push(makeNode(childName(manifest, 'item'), undefined, attrs))
  }
  if (legacy.length || !epub3) {
    if (legacy[0]) setAttribute(legacy[0], 'content', id)
    else metadata.children.push(makeNode(childName(metadata, 'meta'), undefined, { name: 'cover', content: id }))
    removeNodes(metadata, new Set(legacy.slice(1).map(entry => entry.node)))
  }
  return { href, bytes: cover.bytes, previousHref }
}

export function updateEpubPackage(opf: Buffer, book: BookMetadata, cover?: Cover) {
  const { nodes, markup, root, epub3 } = readPackage(opf)
  const metadata = onlyChild(root, 'metadata')
  const manifest = onlyChild(root, 'manifest')
  onlyChild(root, 'spine')
  const ids = new Set<string>()
  const visit = (entry: Element) => {
    const id = attribute(entry, 'id')
    if (id) {
      if (ids.has(id)) throw new Error('The EPUB package contains duplicate IDs.')
      ids.add(id)
    }
    for (const child of elements(entry.children, entry.namespaces)) visit(child)
  }
  visit(root)
  const newId = (kind: string) => {
    let id: string
    do { id = 'passalibre-' + kind + '-' + randomUUID() } while (ids.has(id))
    ids.add(id)
    return id
  }
  updateMetadata(root, metadata, book, epub3, newId)
  const updatedCover = cover && installCover(root, metadata, manifest, cover, epub3, newId)
  return { opf: Buffer.from(serialize(nodes, markup), 'utf8'), cover: updatedCover }
}
