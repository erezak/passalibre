import type { BookDetails } from '../shared/contracts.js'

const invalidXmlCharacter = /[^\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu

function escapeXml(value: string) {
  return value.replace(invalidXmlCharacter, '')
    .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&apos;').replaceAll('\r', '&#13;')
}

function escapeAttribute(value: string) {
  return escapeXml(value).replaceAll('\n', '&#10;').replaceAll('\t', '&#9;')
}

export function bookMetadataOpf(book: BookDetails, coverFile?: string): Uint8Array {
  const { additional } = book
  const metadata: string[] = []
  const element = (name: string, value: string | undefined, attributes = '') => {
    if (value !== undefined) metadata.push(`    <dc:${name}${attributes}>${escapeXml(value)}</dc:${name}>`)
  }
  const meta = (name: string, value: number | string | undefined) => {
    if (value !== undefined) metadata.push(`    <meta name="${name}" content="${escapeAttribute(String(value))}"/>`)
  }

  element('identifier', book.id, ' id="book-id" opf:scheme="uuid"')
  element('title', book.title)
  for (const [index, author] of book.authors.entries()) {
    // Calibre reads the book's author sort override from the first creator.
    const sort = index === 0 && additional.authorSort ? ` opf:file-as="${escapeAttribute(additional.authorSort)}"` : ''
    element('creator', author, ` opf:role="aut"${sort}`)
  }
  for (const language of additional.languages?.length ? additional.languages : ['und']) {
    element('language', language)
  }
  for (const { type, value } of additional.identifiers ?? []) {
    element('identifier', value, ` opf:scheme="${escapeAttribute(type)}"`)
  }
  for (const tag of additional.tags ?? []) element('subject', tag)
  element('publisher', additional.publisher)
  element('date', additional.publicationDate)
  element('description', additional.comments)
  element('rights', additional.rights)
  element('contributor', additional.bookProducer, ' opf:role="bkp"')
  meta('calibre:title_sort', additional.titleSort)
  meta('calibre:series', additional.series)
  meta('calibre:series_index', additional.seriesIndex)
  meta('calibre:rating', additional.rating === undefined ? undefined : additional.rating * 2)
  meta('calibre:publication_type', additional.publicationType)
  meta('calibre:timestamp', book.importedAt)
  meta('passalibre:pages', additional.pages)
  meta('passalibre:comments_format', additional.commentsFormat)

  const lines = [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<package xmlns="http://www.idpf.org/2007/opf" version="2.0" unique-identifier="book-id">',
    '  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:opf="http://www.idpf.org/2007/opf">',
    ...metadata,
    '  </metadata>',
  ]
  if (coverFile !== undefined) {
    const name = coverFile.replace(invalidXmlCharacter, '')
    if (!name || name === '.' || name === '..' || /[/\\]/.test(name)) {
      throw new Error('The cover must be a file beside the metadata sidecar.')
    }
    const href = encodeURIComponent(name)
    lines.push('  <guide>', `    <reference type="cover" title="Cover" href="${escapeAttribute(href)}"/>`, '  </guide>')
  }
  lines.push('</package>', '')
  return new TextEncoder().encode(lines.join('\n'))
}
