import type { CoverProviderFactory, CoverQuery } from '../../shared/cover-download.js'
import { normalizeIsbn } from '../../shared/metadata-lookup.js'

const resultLimit = 10

function record(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined
}

function normalizedName(value: unknown) {
  return typeof value === 'string' ? value.normalize('NFKC').toLowerCase().trim().replace(/\s+/gu, ' ') : ''
}

function matchesBook(query: Extract<CoverQuery, { title: string }>, title: unknown, authors: unknown) {
  if (normalizedName(title) !== normalizedName(query.title) || !Array.isArray(authors)) return false
  const expected = [...new Set(query.authors.map(normalizedName))].sort()
  const actual = [...new Set(authors.map(normalizedName))].sort()
  return expected.length === actual.length && expected.every((name, index) => name === actual[index])
}

function isbnIdentity(isbn: string) {
  // A 978 ISBN-13 and its ISBN-10 share their nine-digit book code.
  return isbn.startsWith('978') && isbn.length === 13 ? isbn.slice(3, -1) : isbn.slice(0, -1)
}

function matchesIsbn(isbn: string, identifiers: unknown) {
  return Array.isArray(identifiers) && identifiers.some(value => {
    const identifier = record(value)
    if (identifier?.type !== 'ISBN_10' && identifier?.type !== 'ISBN_13') return false
    const normalized = typeof identifier.identifier === 'string' && normalizeIsbn(identifier.identifier)
    return !!normalized && isbnIdentity(normalized) === isbnIdentity(isbn)
  })
}

export const createCoverProvider: CoverProviderFactory = readMetadata => ({
  name: 'Google Books',
  imageHosts: ['books.google.com'],
  async search(query, signal) {
    const url = new URL('https://www.googleapis.com/books/v1/volumes')
    const q = 'isbn' in query ? 'isbn:' + query.isbn :
      `intitle:"${query.title.replace(/["\\]/g, ' ')}" inauthor:"${query.authors[0].replace(/["\\]/g, ' ')}"`
    url.search = new URLSearchParams({
      q, maxResults: String(resultLimit), printType: 'books',
      fields: 'totalItems,items(id,volumeInfo(title,subtitle,authors,industryIdentifiers,imageLinks))',
    }).toString()
    const { items, totalItems } = await readMetadata(url, signal)
    if (items === undefined && totalItems === 0) return []
    if (!Array.isArray(items)) throw new Error('Invalid Google Books search results.')
    const matches = items.slice(0, resultLimit).map(record).filter(volume => {
      if (typeof volume?.id !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(volume.id)) return false
      const info = record(volume.volumeInfo)
      if (!record(info?.imageLinks) || !info) return false
      if ('isbn' in query) return matchesIsbn(query.isbn, info.industryIdentifiers)
      const fullTitle = typeof info.title === 'string' && typeof info.subtitle === 'string' ? info.title + ': ' + info.subtitle : undefined
      return matchesBook(query, info.title, info.authors) || matchesBook(query, fullTitle, info.authors)
    })
    return [...new Set(matches.map(match => String(match?.id)))].map(id => {
      const cover = new URL('https://books.google.com/books/content')
      cover.search = new URLSearchParams({ id, printsec: 'frontcover', img: '1', zoom: '1', source: 'gbs_api' }).toString()
      return cover.href
    })
  },
})
