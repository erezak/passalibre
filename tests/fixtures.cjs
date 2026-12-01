const { writeFile } = require('node:fs/promises')
const { crc32 } = require('node:zlib')

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAADCAIAAAA2iEnWAAAAFElEQVR4nGNU9rZhYGBgYmBgQFAADNkAsKlvCzoAAAAASUVORK5CYII=', 'base64')

// Stored ZIP entries keep these fixtures portable without a zip command or extra dependency.
function zip(entries) {
  const local = []
  const central = []
  let offset = 0
  for (const [path, content] of Object.entries(entries)) {
    const name = Buffer.from(path)
    const data = Buffer.from(content)
    const checksum = crc32(data)
    const file = Buffer.alloc(30)
    file.writeUInt32LE(0x04034b50, 0)
    file.writeUInt16LE(20, 4)
    file.writeUInt32LE(checksum, 14)
    file.writeUInt32LE(data.length, 18)
    file.writeUInt32LE(data.length, 22)
    file.writeUInt16LE(name.length, 26)
    const directory = Buffer.alloc(46)
    directory.writeUInt32LE(0x02014b50, 0)
    directory.writeUInt16LE(20, 4)
    directory.writeUInt16LE(20, 6)
    directory.writeUInt32LE(checksum, 16)
    directory.writeUInt32LE(data.length, 20)
    directory.writeUInt32LE(data.length, 24)
    directory.writeUInt16LE(name.length, 28)
    directory.writeUInt32LE(offset, 42)
    local.push(file, name, data)
    central.push(directory, name)
    offset += file.length + name.length + data.length
  }
  const directory = Buffer.concat(central)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(central.length / 2, 8)
  end.writeUInt16LE(central.length / 2, 10)
  end.writeUInt32LE(directory.length, 12)
  end.writeUInt32LE(offset, 16)
  return Buffer.concat([...local, directory, end])
}

async function makeEpub(file, { title = 'The Evergreen Door', authors = ['Ada Grove'], coverHref = 'cover%20art.png',
  version = 3, extra = {}, prefix = '', metadata = '' } = {}) {
  const creators = authors.map(author => `<dc:creator>${author}</dc:creator>`).join('')
  const oldCover = version === 2 ? '<meta name="cover" content="cover"/>' : ''
  const coverProperty = version === 3 ? 'properties="cover-image"' : ''
  const modified = version === 3 ? '<meta property="dcterms:modified">2026-11-30T00:00:00Z</meta>' : ''
  const navigation = version === 3
    ? '<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>'
    : '<item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>'
  const toc = version === 2 ? 'toc="ncx"' : ''
  const navFiles = version === 3 ? {
    'EPUB/nav.xhtml': '<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>Contents</title></head><body><nav epub:type="toc"><ol><li><a href="chapter.xhtml">Chapter</a></li></ol></nav></body></html>',
  } : {
    'EPUB/toc.ncx': '<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1"><head><meta name="dtb:uid" content="urn:uuid:6738bf84-49aa-425e-90b0-e0b7d0be510f"/></head><docTitle><text>Contents</text></docTitle><navMap><navPoint id="chapter" playOrder="1"><navLabel><text>Chapter</text></navLabel><content src="chapter.xhtml"/></navPoint></navMap></ncx>',
  }
  await writeFile(file, zip({
    mimetype: 'application/epub+zip',
    'META-INF/container.xml': `<?xml version="1.0"?>
      <container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
        <rootfiles><rootfile full-path="EPUB/book.opf" media-type="application/oebps-package+xml"/></rootfiles>
      </container>`,
    'EPUB/book.opf': `${prefix}
      <package xmlns="http://www.idpf.org/2007/opf" version="${version}.0" unique-identifier="id">
        <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
          <dc:identifier id="id">urn:uuid:6738bf84-49aa-425e-90b0-e0b7d0be510f</dc:identifier>
          <dc:title>${title}</dc:title><dc:language>en</dc:language>${creators}${oldCover}
          ${modified}${metadata}
        </metadata>
        <manifest>
          <item id="chapter" href="chapter.xhtml" media-type="application/xhtml+xml"/>
          ${navigation}
          <item id="cover" href="${coverHref}" media-type="image/png" ${coverProperty}/>
        </manifest>
        <spine ${toc}><itemref idref="chapter"/></spine>
      </package>`,
    'EPUB/chapter.xhtml': '<html xmlns="http://www.w3.org/1999/xhtml"><head><title>Chapter</title></head><body><p>The library door opened.</p></body></html>',
    ...navFiles,
    'EPUB/cover art.png': png,
    ...extra,
  }))
}

module.exports = { makeEpub, png }
