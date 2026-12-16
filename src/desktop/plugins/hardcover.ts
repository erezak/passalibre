import { setTimeout as delay } from 'node:timers/promises'
import { hasCommentHtml } from '../../shared/comment-format.js'
import { maxBookAuthors, maxBookCommentsLength, maxBookMetadataLength, parseAdditionalBookMetadata, type ReadingStatus } from '../../shared/contracts.js'
import { isBookIsbn, normalizeIsbn, parseMetadataLookupRequest, type MetadataLookupRequest, type MetadataMatch } from '../../shared/metadata-lookup.js'

import type { ReadingService, ReadingServiceBook, RemoteReadingStatus } from '../../shared/reading-service.js'

import type { CoverProvider, CoverQuery } from '../../shared/cover-download.js'

const endpoint = 'https://api.hardcover.app/v1/graphql'
const resultLimit = 6
const requestTimeout = 8_000
const responseLimit = 1024 * 1024
const invalidResponse = 'Hardcover returned an invalid response.'
const unavailable = 'Could not reach Hardcover. Try again later.'
const rejectedToken = 'Hardcover could not authenticate. Sign in again in Passalibre Settings.'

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

const editionCoversQuery = `query HardcoverEditionCovers($isbns: [String!]!) {
  editions(
    where: { _or: [{ isbn_13: { _in: $isbns } }, { isbn_10: { _in: $isbns } }] }
    order_by: [{ users_count: desc_nulls_last }, { id: asc }]
    limit: ${resultLimit}
  ) { isbn_10 isbn_13 image { url } book { image { url } } }
}`
const bookCoversQuery = `query HardcoverBookCovers($ids: [Int!]!) {
  books(where: { id: { _in: $ids } }, limit: ${resultLimit}) {
    id title image { url }
    contributions(limit: ${maxBookAuthors}, order_by: { id: asc }) { contribution author { name } }
  }
}`

const statusMatchLimit = 32
const readingMatchQuery = `query MatchHardcoverReadingBook($isbns: [String!]!) {
  me(limit: 2) { id }
  editions(
    where: { _or: [{ isbn_13: { _in: $isbns } }, { isbn_10: { _in: $isbns } }] }
    order_by: { id: asc }
    limit: ${statusMatchLimit}
  ) {
    isbn_10 isbn_13
    book { id title }
  }
}`
const readingStatusQuery = `query HardcoverReadingStatus($accountId: Int!, $bookId: Int!) {
  user_books(
    where: { user_id: { _eq: $accountId }, book_id: { _eq: $bookId } }
    limit: 2
  ) { id user_id book_id status_id }
}`
const libraryPageSize = 40
const libraryLimit = 50_000
const libraryAccount = 'query HardcoverLibraryAccount { me(limit: 2) { id } }'
const libraryPage = `query HardcoverLibraryPage($accountId: Int!, $after: Int!) {
  user_books(where: { user_id: { _eq: $accountId }, id: { _gt: $after } },
    order_by: { id: asc }, limit: ${libraryPageSize}) {
    id user_id book_id status_id
    edition { isbn_10 isbn_13 }
    book {
      id title
      contributions(limit: ${maxBookAuthors}, order_by: { id: asc }) { contribution author { name } }
      default_ebook_edition { isbn_10 isbn_13 }
      default_physical_edition { isbn_10 isbn_13 }
    }
  }
}`

export interface HardcoverLibraryCandidate {
  bookId: number
  title: string
  authors: string[]
  isbns: string[]
}

export interface HardcoverShelfProgress {
  booksLoaded: number
  pagesLoaded: number
  activePage: number
}

export interface HardcoverLibraryEntry extends HardcoverLibraryCandidate {
  userBookId: number
  missingTitle?: true
  statusId: number | null
  status: Exclude<RemoteReadingStatus, null>
}

type ExpectedMembership = Pick<ReadingStatusSnapshot, 'userBookId' | 'statusId'>
type LocalCandidate = Pick<ReadingServiceBook, 'title' | 'authors' | 'identifiers'>

const addReadingStatus = `mutation AddHardcoverReadingStatus($object: UserBookCreateInput!) {
  insert_user_book(object: $object) { id error user_book { id user_id book_id status_id } }
}`
const updateReadingStatus = `mutation UpdateHardcoverReadingStatus($id: Int!, $object: UserBookUpdateInput!) {
  update_user_book(id: $id, object: $object) { id error user_book { id user_id book_id status_id } }
}`
const remoteStatusIds = { 'want-to-read': 1, reading: 2, finished: 3 } satisfies Record<ReadingStatus, number>

interface ReadingStatusSnapshot {
  bookId: number
  title: string
  accountId: number
  userBookId: number | null
  statusId: number | null
  status: RemoteReadingStatus
}

function readingStatus(value: number | null): Exclude<RemoteReadingStatus, null> {
  if (value === remoteStatusIds['want-to-read']) return 'want-to-read'
  if (value === remoteStatusIds.reading) return 'reading'
  if (value === remoteStatusIds.finished) return 'finished'
  return 'unsupported'
}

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

export function createHardcoverPlugin(fetcher = fetch, requestSpacing = 0) {
  let nextRequest = 0
  let retryAt = 0
  let throttleCount = 0
  let scan: { accountId: number; startedAt: number; after: number; pagesLoaded: number; books: HardcoverLibraryEntry[] } | undefined

  const limited = () => Object.assign(new Error('Hardcover rate limit reached.'), { name: 'HardcoverRateLimit', retryAt })

  async function request(query: string, variables: object, token: string, signal: AbortSignal) {
    if (Date.now() < retryAt) throw limited()
    const start = Math.max(Date.now(), nextRequest)
    nextRequest = start + requestSpacing
    if (start > Date.now()) await delay(start - Date.now(), undefined, { signal })
    if (Date.now() < retryAt) throw limited()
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
      if (response.status === 429) {
        const header = response.headers.get('Retry-After')?.trim()
        const now = Date.now()
        const suggested = header && /^\d+$/.test(header) ? now + Number(header) * 1000
          : header ? Date.parse(header) : NaN
        throttleCount = Math.min(throttleCount + 1, 6)
        const fallback = now + Math.min(30 * 60_000, 60_000 * 2 ** (throttleCount - 1))
        retryAt = Number.isFinite(suggested) && suggested > now ? suggested : fallback
        throw limited()
      }
      throw new Error(unavailable)
    }
    if (retryAt && Date.now() - retryAt > 10 * 60_000) throttleCount = 0
    const shelfStage = query === libraryPage ? 'library page' : query === libraryAccount ? 'account lookup' : undefined
    const malformed = () => new Error(shelfStage
      ? `Hardcover returned unreadable data during the ${shelfStage}.` : invalidResponse)
    const payload = await responseData(response).catch(() => { throw malformed() })
    const data = record(payload.data)
    if (payload.errors !== undefined && (!Array.isArray(payload.errors) || payload.errors.length)) {
      const error = Array.isArray(payload.errors) ? record(record(payload.errors[0])?.extensions)?.code : undefined
      if (error === 'invalid-jwt' || error === 'jwt-expired' || error === 'access-denied') throw new Error(rejectedToken)
      if (shelfStage) {
        const category = error === 'validation-failed' ? 'query validation failed'
          : error === 'permission-error' ? 'permission denied' : 'GraphQL error'
        throw new Error(`Hardcover rejected the ${shelfStage} (${category}).`)
      }
      throw malformed()
    }
    if (!data) throw malformed()
    return data
  }

  async function previewReadingStatus(isbns: string[], token: string, signal: AbortSignal): Promise<ReadingStatusSnapshot> {
    const match = await request(readingMatchQuery, { isbns }, token, signal)
    if (!Array.isArray(match.me) || match.me.length !== 1) throw new Error(rejectedToken)
    const accountId = record(match.me[0])?.id
    if (!bookId(accountId) || !Array.isArray(match.editions)) throw new Error(invalidResponse)
    if (match.editions.length >= statusMatchLimit) throw new Error('This ISBN matches too many Hardcover editions to verify.')
    const books = new Map<number, string>()
    for (const candidate of match.editions) {
      const edition = record(candidate)
      const book = record(edition?.book)
      const title = text(book?.title)
      if (!edition || !bookId(book?.id) || !title || !editionIsbns(edition, isbns).length) {
        throw new Error(invalidResponse)
      }
      books.set(book.id, title)
    }
    if (books.size === 0) throw new Error('No Hardcover book matches this ISBN.')
    if (books.size !== 1) throw new Error('The ISBN matches more than one Hardcover book.')
    const [[id, title]] = books
    const result = await request(readingStatusQuery, { accountId, bookId: id }, token, signal)
    if (!Array.isArray(result.user_books) || result.user_books.length > 1) throw new Error(invalidResponse)
    if (!result.user_books.length) return { bookId: id, title, accountId, userBookId: null, statusId: null, status: null }
    const entry = record(result.user_books[0])
    if (!bookId(entry?.id) || entry.user_id !== accountId || entry.book_id !== id || !bookId(entry.status_id)) {
      throw new Error(invalidResponse)
    }
    return { bookId: id, title, accountId, userBookId: entry.id, statusId: entry.status_id, status: readingStatus(entry.status_id) }
  }

  async function pushReadingStatus(snapshot: ReadingStatusSnapshot, status: ReadingStatus,
    token: string, signal: AbortSignal) {
    const statusId = remoteStatusIds[status]
    const adding = snapshot.userBookId === null
    const data = adding
      ? await request(addReadingStatus, { object: { book_id: snapshot.bookId, status_id: statusId } }, token, signal)
      : await request(updateReadingStatus, { id: snapshot.userBookId, object: { status_id: statusId } }, token, signal)
    const action = record(data[adding ? 'insert_user_book' : 'update_user_book'])
    const entry = record(action?.user_book)
    if (action?.error || !bookId(action?.id) || !entry || action.id !== entry.id ||
        (!adding && action.id !== snapshot.userBookId) || entry.user_id !== snapshot.accountId ||
        entry.book_id !== snapshot.bookId || entry.status_id !== statusId) {
      throw new Error('Hardcover did not confirm the requested status. Review the book again before retrying.')
    }
    return status
  }

  async function account(token: string, signal: AbortSignal) {
    const data = await request(libraryAccount, {}, token, signal)
    if (!Array.isArray(data.me) || data.me.length !== 1) throw new Error(rejectedToken)
    const id = record(data.me[0])?.id
    if (!bookId(id)) throw new Error('Hardcover returned an invalid account identifier.')
    return id
  }

  function isbnList(editions: unknown[]) {
    return [...new Set(editions.flatMap(edition => {
      const value = record(edition)
      return [value?.isbn_13, value?.isbn_10].flatMap(isbn => {
        const normalized = typeof isbn === 'string' && isbn.length <= 32 ? normalizeIsbn(isbn) : undefined
        return normalized ? equivalentIsbns(normalized) : []
      })
    }))]
  }

  const plugin = {
    libraryService(getToken: () => Promise<string>) {
      return {
        async list(onProgress?: (progress: HardcoverShelfProgress) => void): Promise<{ accountId: number; books: HardcoverLibraryEntry[] }> {
          const accountId = await account(await getToken(), AbortSignal.timeout(requestTimeout))
          if (!scan || scan.accountId !== accountId || Date.now() - scan.startedAt > 24 * 60 * 60_000) {
            scan = { accountId, startedAt: Date.now(), after: 0, pagesLoaded: 0, books: [] }
          }
          const current = scan
          while (true) {
            onProgress?.({
              booksLoaded: current.books.length,
              pagesLoaded: current.pagesLoaded,
              activePage: current.pagesLoaded + 1,
            })
            let after = current.after
            const data = await request(libraryPage, { accountId, after }, await getToken(), AbortSignal.timeout(requestTimeout))
            if (!Array.isArray(data.user_books) || data.user_books.length > libraryPageSize) {
              throw new Error('Hardcover returned an invalid shelf page.')
            }
            const page: HardcoverLibraryEntry[] = []
            for (const value of data.user_books) {
              const row = record(value)
              const book = record(row?.book)
              const title = text(book?.title)
              if (!bookId(row?.id) || row.id <= after || row.user_id !== accountId ||
                !bookId(row.book_id) || (book && book.id !== row.book_id) ||
                !(row.status_id === null || bookId(row.status_id))) {
                throw new Error(`Hardcover returned an invalid shelf record at position ${current.books.length + page.length + 1}.`)
              }
              after = row.id
              page.push({ bookId: row.book_id, title: title ?? '', ...(!title && { missingTitle: true }),
                authors: authorNames(book?.contributions),
                isbns: isbnList([row.edition, book?.default_ebook_edition, book?.default_physical_edition]),
                userBookId: row.id, statusId: row.status_id,
                status: readingStatus(row.status_id) })
            }
            if (current.books.length + page.length > libraryLimit) throw new Error('The Hardcover library exceeds the supported sync size.')
            current.books.push(...page)
            current.after = after
            current.pagesLoaded++
            if (page.length < libraryPageSize) {
              scan = undefined
              return { accountId, books: current.books }
            }
          }
        },
        async candidates(book: LocalCandidate): Promise<HardcoverLibraryCandidate[]> {
          const isbns = [...new Set(book.identifiers.filter(isBookIsbn).flatMap(({ value }) => {
            const isbn = normalizeIsbn(value)
            return isbn ? equivalentIsbns(isbn) : []
          }))]
          if (isbns.length) {
            const data = await request(readingMatchQuery, { isbns }, await getToken(), AbortSignal.timeout(requestTimeout))
            if (!Array.isArray(data.editions)) throw new Error(invalidResponse)
            if (data.editions.length >= statusMatchLimit) throw new Error('This ISBN matches too many Hardcover editions to verify.')
            const candidates = new Map<number, HardcoverLibraryCandidate>()
            for (const value of data.editions) {
              const edition = record(value)
              const remote = record(edition?.book)
              const title = text(remote?.title)
              if (!edition || !bookId(remote?.id) || !title || !editionIsbns(edition, isbns).length) throw new Error(invalidResponse)
              const candidate = candidates.get(remote.id)
              candidates.set(remote.id, { bookId: remote.id, title, authors: [], isbns: [...new Set([
                ...(candidate?.isbns ?? []), ...isbnList([edition]),
              ])] })
            }
            if (candidates.size) return [...candidates.values()]
          }
          const matches = await plugin.lookup({ kind: 'title', title: book.title, author: book.authors[0] }, await getToken())
          const key = (value: string) => value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
          const authors = new Set(book.authors.map(key))
          return matches.flatMap(match => {
            if (key(match.title) !== key(book.title) || (authors.size && !match.authors?.some(author => authors.has(key(author))))) return []
            const bookId = Number(match.additional.identifiers?.find(identifier => identifier.type === 'hardcover')?.value)
            return bookId ? [{ bookId, title: match.title, authors: match.authors ?? [], isbns: [] }] : []
          })
        },
        async put(accountId: number, id: number, status: ReadingStatus, expected?: ExpectedMembership): Promise<number> {
          if (!bookId(accountId) || !bookId(id) || !Object.hasOwn(remoteStatusIds, status)) throw new Error(invalidResponse)
          const token = await getToken()
          if (await account(token, AbortSignal.timeout(requestTimeout)) !== accountId) throw new Error('The Hardcover account changed.')
          const signal = AbortSignal.timeout(requestTimeout)
          const result = await request(readingStatusQuery, { accountId, bookId: id }, token, signal)
          if (!Array.isArray(result.user_books) || result.user_books.length > 1) throw new Error(invalidResponse)
          const entry = record(result.user_books[0])
          if (result.user_books.length && (!bookId(entry?.id) || entry.user_id !== accountId || entry.book_id !== id ||
            !(entry.status_id === null || bookId(entry.status_id)))) throw new Error(invalidResponse)
          const userBookId = (entry?.id as number | undefined) ?? null
          const statusId = (entry?.status_id as number | null | undefined) ?? null
          if (userBookId !== null && statusId === remoteStatusIds[status]) return statusId
          if (userBookId !== null && readingStatus(statusId) === 'unsupported') throw new Error('This Hardcover reading status cannot be synced.')
          if (expected && (expected.userBookId !== userBookId || expected.statusId !== statusId)) {
            throw new Error('The Hardcover status changed. Review it again before syncing.')
          }
          await pushReadingStatus({ bookId: id, accountId, userBookId, statusId, title: '',
            status: userBookId !== null ? readingStatus(statusId) : null }, status, token, signal)
          return remoteStatusIds[status]
        },
      }
    },
    readingService(getToken: () => Promise<string>): ReadingService {
      return {
        async preview(book) {
          const isbn = book.identifiers.filter(isBookIsbn)
            .flatMap(({ value }) => {
              const normalized = normalizeIsbn(value)
              return normalized ? equivalentIsbns(normalized) : []
            })
          const isbns = [...new Set(isbn)]
          if (!isbns.length) throw new Error('This book needs a valid ISBN to sync with Hardcover.')
          const snapshot = await previewReadingStatus(isbns, await getToken(), AbortSignal.timeout(requestTimeout))
          const localStatus = book.status
          let used = false
          return {
            remoteTitle: snapshot.title,
            remoteStatus: snapshot.status,
            async apply(direction) {
              if (used) throw new Error('Review the Hardcover status again before syncing.')
              if (direction !== 'push' && direction !== 'pull') throw new Error('Invalid reading sync direction.')
              if (snapshot.status === 'unsupported') throw new Error('This Hardcover reading status cannot be synced.')
              if (direction === 'pull' && !snapshot.status) throw new Error('Hardcover has no reading status to copy.')
              if (direction === 'push' && !localStatus) throw new Error('Set a Passalibre reading status before syncing.')
              used = true
              const token = await getToken()
              const signal = AbortSignal.timeout(requestTimeout)
              const current = await previewReadingStatus(isbns, token, signal)
              if (current.accountId !== snapshot.accountId || current.bookId !== snapshot.bookId ||
                  current.userBookId !== snapshot.userBookId || current.statusId !== snapshot.statusId) {
                throw new Error('The Hardcover status or book changed. Review it again before syncing.')
              }
              return direction === 'push' && localStatus && current.status !== localStatus
                ? pushReadingStatus(current, localStatus, token, signal)
                : snapshot.status
            },
          }
        },
      }
    },
    async findCoverUrls(query: CoverQuery, token: string, signal: AbortSignal): Promise<string[]> {
      const image = (value: unknown) => {
        const url = record(record(value)?.image)?.url
        return typeof url === 'string' ? [url] : []
      }
      if ('isbn' in query) {
        const isbns = equivalentIsbns(query.isbn)
        const data = await request(editionCoversQuery, { isbns }, token, signal)
        if (!Array.isArray(data.editions)) throw new Error(invalidResponse)
        return data.editions.slice(0, resultLimit).flatMap(value => {
          const edition = record(value)
          return edition && editionIsbns(edition, isbns).length ? [...image(edition), ...image(edition.book)] : []
        })
      }
      const data = await request(searchQuery, { query: [query.title, ...query.authors].join(' ') }, token, signal)
      const search = record(data.search)
      if (!search || search.error || !Array.isArray(search.ids)) throw new Error(invalidResponse)
      const ids = [...new Set(search.ids.slice(0, resultLimit).filter(bookId))]
      if (!ids.length) return []
      const books = await request(bookCoversQuery, { ids }, token, signal)
      if (!Array.isArray(books.books)) throw new Error(invalidResponse)
      const normalize = (name: string) => name.normalize('NFKC').trim().toLowerCase().replace(/\s+/gu, ' ')
      const authors = [...new Set(query.authors.map(normalize))].sort()
      return books.books.slice(0, resultLimit).flatMap(value => {
        const book = record(value)
        if (!book || !bookId(book.id) || !ids.includes(book.id) || normalize(text(book.title) ?? '') !== normalize(query.title)) return []
        const actual = [...new Set(authorNames(book.contributions).map(normalize))].sort()
        return authors.length === actual.length && authors.every((name, index) => name === actual[index]) ? image(book) : []
      })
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
  return plugin
}

export function createHardcoverCoverProvider(
  lookup: ReturnType<typeof createHardcoverPlugin>,
  getToken: () => Promise<string | undefined>,
): CoverProvider {
  return {
    name: 'Hardcover',
    imageHosts: ['assets.hardcover.app'],
    async search(query, signal) {
      const token = await getToken()
      return token ? lookup.findCoverUrls(query, token, signal) : []
    },
  }
}
