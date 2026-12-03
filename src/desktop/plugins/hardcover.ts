import { hasCommentHtml } from '../../shared/comment-format.js'
import { maxBookAuthors, maxBookCommentsLength, maxBookMetadataLength, parseAdditionalBookMetadata } from '../../shared/contracts.js'
import { normalizeIsbn, parseMetadataLookupRequest, type MetadataLookupRequest, type MetadataMatch } from '../../shared/metadata-lookup.js'

const endpoint = 'https://api.hardcover.app/v1/graphql'
const resultLimit = 6
const requestTimeout = 8_000
const responseLimit = 1024 * 1024
const invalidResponse = 'Hardcover returned an invalid response.'
const unavailable = 'Could not reach Hardcover. Try again later.'
const rejectedToken = 'Hardcover could not authenticate. Check your API token.'

const bookFields = `
  id title description release_year release_date pages
  contributions(limit: ${maxBookAuthors}, order_by: { id: asc }) { contribution author { name } }
  featured_book_series { position series { name } }
`
const isbnQuery = `query LookupHardcoverIsbn($isbns: [String!]!) {
  editions(
    where: { _or: [{ isbn_13: { _in: $isbns } }, { isbn_10: { _in: $isbns } }] }
    order_by: [{ users_count: desc_nulls_last }, { id: asc }]
    limit: ${resultLimit}
  ) {
    id title isbn_10 isbn_13 release_date release_year pages
    publisher { name }
    language { code2 code3 }
    book { ${bookFields} }
  }
}`
const searchQuery = `query SearchHardcover($query: String!) {
  search(query: $query, query_type: "book", per_page: ${resultLimit}) { ids error }
}`
const booksQuery = `query LoadHardcoverBooks($ids: [Int!]!) {
  books(where: { id: { _in: $ids } }, limit: ${resultLimit}) { ${bookFields} }
}`
const connectionQuery = 'query TestHardcoverConnection { books(limit: 1) { id } }'

function record(value: unknown): Record<string, unknown> | undefined {
  if (value && typeof value === 'object' && !Array.isArray(value)) return value as Record<string, unknown>
}

function text(value: unknown) {
  if (typeof value !== 'string' || value.length > maxBookMetadataLength || /[\u0000-\u001f\u007f]/.test(value)) return
  return value.trim() || undefined
}

function positiveInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0
}

function bookId(value: unknown): value is number {
  return positiveInteger(value) && value <= 2_147_483_647
}

function year(value: unknown) {
  if (positiveInteger(value) && value <= 9999) return value
}

function date(value: unknown, releaseYear: unknown) {
  const publicationDate = text(value)
  if (publicationDate) {
    try {
      return parseAdditionalBookMetadata({ publicationDate }).publicationDate
    } catch {
      // Fall back to a validated year when the provider supplies a malformed date.
    }
  }
  return year(releaseYear)?.toString().padStart(4, '0')
}

function equivalentIsbns(isbn: string) {
  if (isbn.startsWith('979') && isbn.length === 13) return [isbn]
  const prefix = isbn.length === 10 ? `978${isbn.slice(0, -1)}` : isbn.slice(3, -1)
  const checkDigits = isbn.length === 10 ? '0123456789' : '0123456789X'
  const equivalent = Array.from(checkDigits, digit => normalizeIsbn(prefix + digit)).find(Boolean)
  return equivalent ? [isbn, equivalent] : [isbn]
}

function editionIsbns(edition: Record<string, unknown>, requested: string[]) {
  const normalized = [edition.isbn_13, edition.isbn_10].map(value =>
    typeof value === 'string' && value.length <= maxBookMetadataLength ? normalizeIsbn(value) : undefined)
  return requested.filter(isbn => normalized.includes(isbn))
}

function authorNames(value: unknown) {
  if (!Array.isArray(value)) return []
  const names = value.slice(0, maxBookAuthors).flatMap(item => {
    const contribution = record(item)
    const role = text(contribution?.contribution)?.toLowerCase()
    if (role && role !== 'author') return []
    const name = text(record(contribution?.author)?.name)
    return name ? [name] : []
  })
  return [...new Set(names)]
}

function languageCode(value: unknown) {
  const language = record(value)
  return [text(language?.code2), text(language?.code3)].find(code => code && /^[a-z]{2,3}$/i.test(code))
}

function toMatch(book: Record<string, unknown>, edition?: Record<string, unknown>, isbns: string[] = []): MetadataMatch | undefined {
  const title = text(edition?.title) ?? text(book.title)
  if (!title || !bookId(book.id)) return

  const authors = authorNames(book.contributions)
  const bookDate = date(book.release_date, book.release_year)
  const firstPublished = year(book.release_year) ?? year(Number(bookDate?.slice(0, 4)))
  const featured = record(book.featured_book_series)
  const series = text(record(featured?.series)?.name)
  const position = featured?.position
  const pages = edition ? edition.pages : book.pages
  const language = languageCode(edition?.language)
  const comments = typeof book.description === 'string' ? book.description.replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim().slice(0, maxBookCommentsLength) : undefined
  const additional = parseAdditionalBookMetadata({
    identifiers: [{ type: 'hardcover', value: String(book.id) }, ...isbns.map(value => ({ type: 'isbn', value }))],
    series,
    seriesIndex: series && typeof position === 'number' && Number.isFinite(position) ? position : undefined,
    publisher: text(record(edition?.publisher)?.name),
    publicationDate: edition ? date(edition.release_date, edition.release_year) : bookDate,
    pages: positiveInteger(pages) ? pages : undefined,
    languages: language ? [language] : undefined,
    comments,
    commentsFormat: comments ? (hasCommentHtml(comments) ? 'html' : 'text') : undefined,
  })
  return { title, ...(authors.length ? { authors } : {}), ...(firstPublished ? { firstPublished } : {}), additional }
}

async function responseData(response: Response) {
  const contentType = response.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase()
  const contentLength = response.headers.get('content-length')
  if (!['application/json', 'application/graphql-response+json'].includes(contentType ?? '') || !response.body ||
      (contentLength !== null && (!/^\d+$/.test(contentLength) || Number(contentLength) > responseLimit))) {
    void response.body?.cancel().catch(() => {})
    throw new Error(invalidResponse)
  }
  const reader = response.body.getReader()
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let input = ''
  let bytes = 0
  try {
    for (;;) {
      const chunk = await reader.read()
      if (chunk.done) break
      bytes += chunk.value.byteLength
      if (bytes > responseLimit) throw new Error(invalidResponse)
      input += decoder.decode(chunk.value, { stream: true })
    }
    const payload = record(JSON.parse(input + decoder.decode()))
    if (!payload) throw new Error(invalidResponse)
    return payload
  } catch {
    void reader.cancel().catch(() => {})
    throw new Error(invalidResponse)
  } finally {
    reader.releaseLock()
  }
}

export function createHardcoverPlugin(fetcher = fetch) {
  async function request(query: string, variables: object, token: string, signal: AbortSignal) {
    let response: Response
    try {
      response = await fetcher(endpoint, {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ query, variables }),
        credentials: 'omit',
        redirect: 'error',
        signal,
      })
    } catch {
      throw new Error(unavailable)
    }
    if (response.redirected || !response.ok) {
      void response.body?.cancel().catch(() => {})
      if (response.status === 401 || response.status === 403) throw new Error(rejectedToken)
      if (response.status === 429) throw new Error('Hardcover lookup is temporarily busy. Wait a moment and try again.')
      throw new Error(unavailable)
    }
    const payload = await responseData(response)
    const data = record(payload.data)
    if (payload.errors !== undefined && (!Array.isArray(payload.errors) || payload.errors.length)) {
      const error = Array.isArray(payload.errors) ? record(record(payload.errors[0])?.extensions)?.code : undefined
      if (error === 'invalid-jwt' || error === 'jwt-expired' || error === 'access-denied') throw new Error(rejectedToken)
      throw new Error(invalidResponse)
    }
    if (!data) throw new Error(invalidResponse)
    return data
  }

  return {
    async testConnection(token: string): Promise<void> {
      const data = await request(connectionQuery, {}, token, AbortSignal.timeout(requestTimeout))
      if (!Array.isArray(data.books) || !bookId(record(data.books[0])?.id)) throw new Error(invalidResponse)
    },
    async lookup(value: MetadataLookupRequest, token: string): Promise<MetadataMatch[]> {
      const lookup = parseMetadataLookupRequest(value)
      const signal = AbortSignal.timeout(requestTimeout)
      if (lookup.kind === 'isbn') {
        const isbns = equivalentIsbns(lookup.isbn)
        const data = await request(isbnQuery, { isbns }, token, signal)
        if (!Array.isArray(data.editions)) throw new Error(invalidResponse)
        const seen = new Set<number>()
        return data.editions.slice(0, resultLimit).flatMap(value => {
          const edition = record(value)
          const book = record(edition?.book)
          if (!edition || !book || !bookId(edition.id) || seen.has(edition.id)) return []
          const matched = editionIsbns(edition, isbns)
          if (!matched.length) return []
          const result = toMatch(book, edition, [...new Set([lookup.isbn, ...matched])])
          if (!result) return []
          seen.add(edition.id)
          return [result]
        })
      }

      const data = await request(searchQuery, { query: [lookup.title, lookup.author].filter(Boolean).join(' ') }, token, signal)
      const search = record(data.search)
      if (!search || search.error || !Array.isArray(search.ids)) throw new Error(invalidResponse)
      const ids = [...new Set(search.ids.slice(0, resultLimit).filter(bookId))]
      if (!ids.length) {
        if (search.ids.length) throw new Error(invalidResponse)
        return []
      }
      const hydrated = await request(booksQuery, { ids }, token, signal)
      if (!Array.isArray(hydrated.books)) throw new Error(invalidResponse)
      const matches = new Map<number, MetadataMatch>()
      for (const value of hydrated.books.slice(0, resultLimit)) {
        const book = record(value)
        if (!book || !bookId(book.id) || !ids.includes(book.id) || matches.has(book.id)) continue
        const result = toMatch(book)
        if (result) matches.set(book.id, result)
      }
      return ids.flatMap(id => matches.get(id) ?? [])
    },
  }
}
