const { deepEqual, equal, match, doesNotMatch, throws } = require('node:assert/strict')
const { test } = require('node:test')
const { XMLParser, XMLValidator } = require('fast-xml-parser')
const { bookMetadataOpf } = require('../dist/desktop/desktop/book-export-metadata.js')

const book = {
  id: '3852dc25-88c2-4d8a-aad6-47850265ca88',
  title: 'The Meadow & <Moon> 🌙',
  authors: ['Ada Lane', 'David Grove'],
  importedAt: '2026-12-01T09:10:11.000Z',
  lastModified: '2026-12-01T12:00:00.000Z',
  hasCover: true,
  formats: ['epub'],
  formatSizes: { epub: 1234 },
  recordId: 17,
  additional: {
    titleSort: 'Meadow & Moon, The',
    authorSort: 'Lane, Ada & "Grove, David"',
    identifiers: [{ type: 'isbn', value: '9780140328721' }, { type: 'doi', value: '10.00/example&a' }],
    publisher: 'Lantern Press',
    series: 'The Valley',
    seriesIndex: 2.5,
    languages: ['en', 'pt-BR'],
    rating: 4.5,
    tags: ['Nature', 'Autumn'],
    publicationType: 'book',
    publicationDate: '2021-04',
    comments: '<p>Read &amp; enjoy</p>',
    commentsFormat: 'html',
    bookProducer: 'Press',
    rights: 'Rights reserved',
    pages: 312,
  },
}

function parseOpf(bytes) {
  const xml = new TextDecoder().decode(bytes)
  equal(XMLValidator.validate(xml), true)
  const parser = new XMLParser({ ignoreAttributes: false, parseTagValue: false, trimValues: false })
  return { xml, opf: parser.parse(xml).package }
}

test('writes standalone OPF 2.0 metadata and a relative cover reference', () => {
  const { xml, opf } = parseOpf(bookMetadataOpf(book, 'Café #1.png'))
  equal(opf['@_version'], '2.0')
  equal(opf['@_xmlns'], 'http://www.idpf.org/2007/opf')
  const { metadata } = opf
  equal(metadata['dc:title'], book.title)
  deepEqual(metadata['dc:identifier'], [
    { '#text': book.id, '@_id': opf['@_unique-identifier'], '@_opf:scheme': 'uuid' },
    ...book.additional.identifiers.map(({ type, value }) => ({ '#text': value, '@_opf:scheme': type })),
  ])
  deepEqual(metadata['dc:creator'], [
    { '#text': book.authors[0], '@_opf:role': 'aut', '@_opf:file-as': book.additional.authorSort },
    { '#text': book.authors[1], '@_opf:role': 'aut' },
  ])
  equal(metadata['dc:description'], book.additional.comments)
  match(xml, /&lt;p&gt;Read &amp;amp; enjoy&lt;\/p&gt;/)
  deepEqual(metadata['dc:language'], book.additional.languages)
  deepEqual(metadata['dc:subject'], book.additional.tags)
  equal(metadata['dc:publisher'], book.additional.publisher)
  equal(metadata['dc:date'], book.additional.publicationDate)
  equal(metadata['dc:rights'], book.additional.rights)
  deepEqual(metadata['dc:contributor'], { '#text': book.additional.bookProducer, '@_opf:role': 'bkp' })
  deepEqual(Object.fromEntries(metadata.meta.map(item => [item['@_name'], item['@_content']])), {
    'calibre:title_sort': book.additional.titleSort,
    'calibre:series': book.additional.series,
    'calibre:series_index': '2.5',
    'calibre:rating': '9',
    'calibre:publication_type': book.additional.publicationType,
    'calibre:timestamp': book.importedAt,
    'passalibre:pages': '312',
    'passalibre:comments_format': 'html',
  })
  equal(opf.guide.reference['@_type'], 'cover')
  equal(opf.guide.reference['@_href'], 'Caf%C3%A9%20%231.png')
})

test('cleans invalid XML code points and writes minimal metadata without a cover', () => {
  const { xml, opf } = parseOpf(bookMetadataOpf({
    ...book,
    title: 'A\u0000\u0001\uD800\uFFFE🌙 & <book>',
    authors: [],
    additional: { rating: 0, titleSort: 'first\n\tsecond\rline' },
  }))
  equal(opf.metadata['dc:title'], 'A🌙 & <book>')
  equal(opf.metadata['dc:language'], 'und')
  equal(opf.guide, undefined)
  doesNotMatch(xml, /<dc:creator|<dc:publisher/)
  match(xml, /content="first&#10;&#9;second&#13;line"/)
  match(xml, /name="calibre:rating" content="0"/)
  throws(() => bookMetadataOpf(book, '../cover.png'), /beside the metadata/)
})
