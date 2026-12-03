const assert = require('node:assert/strict')
const { test } = require('node:test')
const { XMLValidator } = require('fast-xml-parser')
const { updateEpubPackage } = require('../dist/desktop/library/updated-epub-package.js')

const book = { title: 'Edited <title> & more', authors: ['E. Edited', 'C. Other'] }
const markup = ({ version = '3.0', metadata = '', coverProperty = ' properties="cover-image"', oldHref = 'art%20front.png' } = {}) =>
  `<?xml version="1.0" encoding="UTF-8"?>
<?keep arbitrary instruction text & symbols?>
<p:package xmlns:p="http://www.idpf.org/2007/opf" xmlns:x="urn:custom" version="${version}" unique-identifier="uid">
  <p:metadata xmlns:b="http://purl.org/dc/elements/1.1/">
    <!-- keep order -->
    <b:title id="title">Old title</b:title>
    <b:identifier id="uid">urn:uuid:&#x41;123</b:identifier>
    <b:identifier id="stale">urn:isbn:123</b:identifier>
    <b:creator id="author" p:file-as="Last, First">Old author</b:creator>
    <b:language>en</b:language>
    <b:date p:event="creation">2020</b:date><b:date p:event="publication">2021</b:date>
    <p:meta refines="#stale" property="identifier-type" id="stale-type">custom</p:meta>
    <p:meta refines="#stale-type" property="custom-field">old refinement</p:meta>
    <p:meta refines="#author" property="file-as">Old, Author</p:meta>
    <x:title x:value="a&#9;b&#10;c" xmlns:b="urn:shadow"><b:child><![CDATA[a < b]]></b:child></x:title>
    ${metadata}
  </p:metadata>
  <p:manifest>
    <p:item id="chapter" href="chapter.xhtml" media-type="application/xhtml+xml"/>
    <p:item id="cover" href="${oldHref}" media-type="image/png"${coverProperty}/>
    <p:item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
  </p:manifest>
  <p:spine><p:itemref idref="chapter"/></p:spine>
</p:package>`

function update(source, detail = book, cover) {
  const result = updateEpubPackage(Buffer.from(source), detail, cover)
  const xml = result.opf.toString('utf8')
  assert.equal(XMLValidator.validate(xml), true)
  return { xml, cover: result.cover }
}

test('EPUB 3 rewrites catalog metadata and preserves the publication identifier and ordered extension XML', () => {
  const { xml } = update(markup({ metadata: `
    <p:meta id="other" property="belongs-to-collection">Keep collection</p:meta>
    <p:meta refines="#other" property="collection-type">set</p:meta>
    <p:meta id="old-series" property="belongs-to-collection">Old series</p:meta>
    <p:meta refines="#old-series" property="collection-type">series</p:meta>
    <p:meta name="calibre:series" content="Old legacy series"/>
    <p:meta property="dcterms:modified">2021-03-06T05:00:00Z</p:meta>` }), {
    ...book,
    additional: {
      titleSort: 'Title sort', authorSort: 'Author sort', bookProducer: 'Maker', publisher: 'Press',
      series: 'New series', seriesIndex: 2.5, publicationDate: '2025-06', languages: ['fr', 'it'],
      tags: ['Tag A', 'Tag B'], rights: 'Rights', publicationType: 'Type', comments: '<script>alert(1)</script>',
      commentsFormat: 'html', rating: 4.5, pages: 100,
      identifiers: [{ type: 'isbn', value: '9780140328721' }, { type: 'uuid', value: 'A123' }],
    },
  })
  assert.match(xml, /<\?keep arbitrary instruction text & symbols\?>/)
  assert.match(xml, /<!-- keep order -->[\s\S]*<b:title id="title">Edited &lt;title&gt; &amp; more<\/b:title>/)
  assert.match(xml, /<b:identifier id="uid">urn:uuid:A123<\/b:identifier>/)
  assert.match(xml, /<b:identifier>isbn:9780140328721<\/b:identifier>/)
  assert.equal(xml.match(/uuid:A123/g)?.length, 1)
  assert.match(xml, /<b:creator id="author">E\. Edited<\/b:creator>/)
  assert.match(xml, /<b:creator>C\. Other<\/b:creator>/)
  assert.match(xml, /<b:language>fr<\/b:language>[\s\S]*<b:language>it<\/b:language>/)
  assert.match(xml, /<b:subject>Tag A<\/b:subject>[\s\S]*<b:subject>Tag B<\/b:subject>/)
  assert.match(xml, /<b:date p:event="creation">2020<\/b:date><b:date p:event="publication">2025-06<\/b:date>/)
  assert.match(xml, /<b:publisher>Press<\/b:publisher>/)
  assert.match(xml, /<b:rights>Rights<\/b:rights>/)
  assert.match(xml, /<b:type>Type<\/b:type>/)
  assert.match(xml, /<b:description>&lt;script&gt;alert\(1\)&lt;\/script&gt;<\/b:description>/)
  assert.match(xml, /<p:meta name="calibre:title_sort" content="Title sort"\/>/)
  assert.match(xml, /<p:meta name="calibre:author_sort" content="Author sort"\/>/)
  assert.match(xml, /<p:meta name="calibre:book_producer" content="Maker"\/>/)
  assert.match(xml, /<p:meta name="calibre:rating" content="9"\/>/)
  assert.match(xml, /<p:meta name="calibre:pages" content="100"\/>/)
  assert.match(xml, /<p:meta id="(passalibre-series-[^"]+)" property="belongs-to-collection">New series<\/p:meta><p:meta refines="#\1" property="collection-type">series<\/p:meta><p:meta refines="#\1" property="group-position">2\.5<\/p:meta>/)
  assert.match(xml, /<p:meta id="other" property="belongs-to-collection">Keep collection<\/p:meta>/)
  assert.match(xml, /<p:meta property="dcterms:modified">\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z<\/p:meta>/)
  assert.match(xml, /<x:title x:value="a&#9;b&#10;c" xmlns:b="urn:shadow"><b:child><!\[CDATA\[a < b\]\]><\/b:child><\/x:title>/)
  assert.match(xml, /<p:spine><p:itemref idref="chapter"\/><\/p:spine>/)
  assert.match(xml, /<p:item id="nav" href="nav.xhtml" media-type="application\/xhtml\+xml" properties="nav"\/>/)
  assert.doesNotMatch(xml, /Old|stale|2021-03-06|<script>|urn:isbn:123/)
})

test('EPUB 2 keeps legacy declarations and existing same-media cover paths', () => {
  const bytes = Buffer.from('fixture bytes')
  const { xml, cover } = update(markup({
    version: '2.0', coverProperty: '', metadata: '<p:meta name="cover" content="cover"/><p:meta name="cover" content="stale"/>',
  }), {
    ...book, authors: [], additional: { series: 'Series', seriesIndex: 0, identifiers: [{ type: 'asin', value: 'B123' }] },
  }, { bytes, mime: 'image/png' })
  assert.deepEqual(cover, { href: 'art%20front.png', previousHref: 'art%20front.png', bytes })
  assert.equal(xml.match(/name="cover"/g)?.length, 1)
  assert.match(xml, /name="cover" content="cover"/)
  assert.match(xml, /<b:identifier p:scheme="asin">B123<\/b:identifier>/)
  assert.match(xml, /name="calibre:series_index" content="0"/)
  assert.match(xml, /<b:language>und<\/b:language>/)
  assert.doesNotMatch(xml, /<b:creator|cover-image|dcterms:modified/)
  assert.throws(() => update(markup({ version: '2.0' }), book, { bytes, mime: 'image/webp' }), /PNG, JPEG, or GIF/)
})

test('cross-media cover changes keep the original image resource and designate the correct new MIME', () => {
  const bytes = Buffer.from('fixture bytes')
  const { xml, cover } = update(markup({
    metadata: '<p:meta name="cover" content="cover"/>',
  }), book, { bytes, mime: 'image/jpeg' })
  assert.equal(cover.previousHref, 'art%20front.png')
  assert.match(cover.href, /^passalibre-cover-[a-f\d-]+\.jpg$/)
  assert.equal(cover.bytes, bytes)
  assert.match(xml, /<p:item id="cover" href="art%20front.png" media-type="image\/png"\/>/)
  const id = /name="cover" content="([^"]+)"/.exec(xml)?.[1]
  assert.ok(id && id !== 'cover')
  assert.ok(xml.includes(`id="${id}" href="${cover.href}" media-type="image/jpeg" properties="cover-image"`))
  assert.equal(xml.match(/cover-image/g)?.length, 1)
})

test('rejects packages without a stable publication ID and XML with unsupported entity declarations', () => {
  const badSources = [
    ['<!DOCTYPE p:package [<!ENTITY x "entity">]>' + markup(), /Unsupported EPUB XML/],
    [markup().replace('Old title', '&undocumented;'), /Unsupported EPUB XML entity/],
    [markup().replace('unique-identifier="uid"', 'unique-identifier="wrong"'), /publication identifier/],
    [markup().replace('Old title', '&#xD800;'), /Invalid EPUB XML character/],
  ]
  for (const [source, error] of badSources) assert.throws(() => update(source), error)
})
