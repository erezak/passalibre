import { net, type Session } from 'electron'
import { imageSize } from 'image-size'
import { validateCoverImage } from '../library/epub.js'
import type { BookDetails } from '../shared/contracts.js'
import type { CoverCandidate, CoverDownloadResult, CoverProvider, CoverProviderRegistration, CoverQuery } from '../shared/cover-download.js'
import { isBookIsbn, normalizeIsbn } from '../shared/metadata-lookup.js'

const resultLimit = 10
const metadataLimit = 256 * 1024
const imageLimit = 4 * 1024 * 1024
const lookupTimeout = 8_000
const imageMime = new Set(['image/jpeg', 'image/png', 'image/gif', 'image/webp'])
const acceptedImages = [...imageMime].join(', ')
const redirectStatuses = new Set([301, 302, 303, 307, 308])

type Book = Pick<BookDetails, 'title' | 'authors' | 'additional'>
type CoverFetch = (url: URL, options?: RequestInit) => Promise<Response>

// Session.fetch rejects manual redirects without exposing the target. The lower-level
// request uses the same proxy session and lets the provider code validate each hop.
export async function fetchCoverRedirect(session: Session, url: URL, init?: RequestInit): Promise<Response> {
  const signal = init?.signal
  signal?.throwIfAborted()
  return new Promise((resolve, reject) => {
    const request = net.request({
      session,
      url: url.href,
      headers: Object.fromEntries(new Headers(init?.headers)),
      credentials: 'omit',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
      bypassCustomProtocolHandlers: true,
      redirect: 'manual',
    })
    const finish = (response: Response) => {
      signal?.removeEventListener('abort', abort)
      resolve(response)
    }
    const fail = (error: unknown) => {
      signal?.removeEventListener('abort', abort)
      reject(error)
      request.abort()
    }
    const abort = () => fail(signal?.reason)
    signal?.addEventListener('abort', abort, { once: true })
    request.on('error', fail)
    request.once('redirect', (status, _method, location) => {
      finish(new Response(null, { status, headers: { Location: location } }))
      request.abort()
    })
    request.once('response', response => {
      response.on('error', fail)
      const status = response.statusCode
      if (status !== 200) {
        if (status === 404) {
          finish(new Response(null, { status }))
          request.abort()
        } else {
          fail(new Error('Unexpected cover response status.'))
        }
        return
      }
      const mime = response.headers['content-type']
      const length = response.headers['content-length']
      if (typeof mime !== 'string' || !imageMime.has(mime.split(';', 1)[0].trim().toLowerCase()) || (length !== undefined &&
          (typeof length !== 'string' || !/^\d+$/.test(length) || Number(length) > imageLimit))) {
        fail(new Error('Invalid cover response headers.'))
        return
      }
      const chunks: Buffer[] = []
      let size = 0
      response.once('end', () => {
        if (size <= imageLimit) finish(new Response(Buffer.concat(chunks, size), { headers: { 'Content-Type': mime } }))
      })
      response.on('data', chunk => {
        size += chunk.byteLength
        if (size > imageLimit) fail(new Error('Response exceeded the size limit.'))
        else if (chunk.byteLength) chunks.push(chunk)
      })
    })
    request.end()
  })
}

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

function queryForBook(book: Book): CoverQuery | undefined {
  const isbns = (book.additional.identifiers ?? []).filter(isBookIsbn).map(identifier => normalizeIsbn(identifier.value))
  const isbn = isbns.find(value => value?.length === 13) ?? isbns.find(Boolean)
  if (isbn) return { isbn }
  const authors = book.authors.filter(author => normalizedName(author))
  const title = book.title.trim()
  if (title && authors.length) return { title, authors }
}

function cancelBody(response: Response) {
  void response.body?.cancel().catch(() => {})
}

async function readBody(response: Response, limit: number) {
  const length = response.headers.get('content-length')
  if (!response.body || (length !== null && (!/^\d+$/.test(length) || Number(length) > limit))) {
    cancelBody(response)
    throw new Error('Invalid response size.')
  }
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  try {
    while (true) {
      const chunk = await reader.read()
      if (chunk.done) break
      size += chunk.value.byteLength
      if (size > limit) throw new Error('Response exceeded the size limit.')
      if (chunk.value.byteLength) chunks.push(chunk.value)
    }
  } catch (error) {
    void reader.cancel().catch(() => {})
    throw error
  } finally {
    reader.releaseLock()
  }
  const bytes = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.byteLength
  }
  return bytes
}

function contentType(response: Response) {
  return response.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase()
}

function request(fetchCover: CoverFetch, url: URL, signal: AbortSignal, accept: string, redirect: RequestRedirect = 'error') {
  signal.throwIfAborted()
  return fetchCover(url, {
    headers: { Accept: accept, 'User-Agent': 'Passalibre' },
    credentials: 'omit',
    cache: 'no-store',
    referrerPolicy: 'no-referrer',
    redirect,
    signal,
  })
}

async function readMetadata(fetchCover: CoverFetch, url: URL, signal: AbortSignal) {
  const response = await request(fetchCover, url, signal, 'application/json')
  if (response.redirected || !response.ok || contentType(response) !== 'application/json') {
    cancelBody(response)
    throw new Error(response.status === 429 ? 'Rate limited' : response.ok ? 'Invalid response' : 'HTTP ' + response.status)
  }
  const bytes = await readBody(response, metadataLimit)
  const payload = record(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)))
  if (!payload) throw new Error('Invalid metadata response.')
  return payload
}

function archiveCoverRedirect(previous: URL, url: URL) {
  if (url.protocol !== 'https:' || url.port || url.username || url.password || url.hash) return false
  // Coverstore redirects to an Archive ZIP entry, then Archive sends the same entry to a storage server.
  if (previous.hostname === 'covers.openlibrary.org') {
    return url.hostname === 'archive.org' && !url.search &&
      /^\/download\/(?:(olcovers\d{1,12})\/\1-L\.zip|((?:l_)?covers_\d{4})\/\2_\d{2}\.zip)\/\d{1,16}-L\.jpg$/.test(url.pathname)
  }
  if (previous.hostname !== 'archive.org' || !/^ia\d{5,6}\.us\.archive\.org$/.test(url.hostname) ||
      url.pathname !== '/view_archive.php' || url.searchParams.size !== 2) return false
  const [, , item, zip, file] = previous.pathname.split('/')
  const archive = url.searchParams.get('archive')
  return url.searchParams.get('file') === file && !!archive && /^\/\d{1,3}\/items\//.test(archive) &&
    archive.replace(/^\/\d{1,3}\/items\//, '') === item + '/' + zip
}

async function readImage(fetchCover: CoverFetch, url: URL, source: CoverCandidate['source'], signal: AbortSignal) {
  const openLibrary = source === 'Open Library'
  for (let hop = 0; ; hop += 1) {
    const response = await request(fetchCover, url, signal, acceptedImages, openLibrary ? 'manual' : 'error')
    if (response.redirected) {
      cancelBody(response)
      throw new Error('Unexpected automatic redirect.')
    }
    if (openLibrary && redirectStatuses.has(response.status)) {
      const location = response.headers.get('location')
      cancelBody(response)
      const next = location && location.length <= 512 && new URL(location, url)
      if (hop >= 2 || !next || !archiveCoverRedirect(url, next)) throw new Error('Invalid cover redirect.')
      url = next
      continue
    }
    if (response.status === 404) {
      cancelBody(response)
      return undefined
    }
    const mime = contentType(response)
    if (!response.ok || !mime || !imageMime.has(mime)) {
      cancelBody(response)
      throw new Error('Invalid cover response.')
    }
    const bytes = await readBody(response, imageLimit)
    const validated = validateCoverImage(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength))
    if (validated.mime !== mime) throw new Error('Unsupported cover image.')
    const { width = 0, height = 0 } = imageSize(bytes)
    if (width < 32 || height < 32) return undefined
    return { source, bytes, mime, width, height }
  }
}

async function openLibraryCover(fetchCover: CoverFetch, query: CoverQuery, signal: AbortSignal) {
  let key: string
  if ('isbn' in query) {
    key = 'isbn/' + query.isbn
  } else {
    const url = new URL('https://openlibrary.org/search.json')
    url.search = new URLSearchParams({
      title: query.title, author: query.authors[0], fields: 'title,author_name,cover_i', limit: String(resultLimit),
    }).toString()
    const { docs } = await readMetadata(fetchCover, url, signal)
    if (!Array.isArray(docs)) throw new Error('Invalid Open Library search results.')
    const match = docs.slice(0, resultLimit).map(record).find(work =>
      typeof work?.cover_i === 'number' && Number.isSafeInteger(work.cover_i) && work.cover_i > 0 &&
      matchesBook(query, work.title, work.author_name))
    if (!match) return undefined
    key = 'id/' + match.cover_i
  }
  return readImage(fetchCover, new URL('https://covers.openlibrary.org/b/' + key + '-L.jpg?default=false'), 'Open Library', signal)
}

async function collectImages(fetcher: CoverFetch, urls: URL[], source: string, signal: AbortSignal) {
  const outcomes = await Promise.allSettled(urls.slice(0, 3).map(url => readImage(fetcher, url, source, signal)))
  const images = outcomes.flatMap(outcome => outcome.status === 'fulfilled' && outcome.value ? [outcome.value] : [])
  const failure = outcomes.find(outcome => outcome.status === 'rejected')
  if (!images.length && failure?.status === 'rejected') throw failure.reason
  return images
}

async function pluginCovers(fetcher: CoverFetch, provider: CoverProvider, query: CoverQuery, signal: AbortSignal) {
  const urls = await provider.search(query, signal)
  const safe = [...new Set(urls.slice(0, 10))].flatMap(value => {
    if (typeof value !== 'string' || value.length > 2048) return []
    const url = URL.parse(value)
    return url?.protocol === 'https:' && !url.port && !url.username && !url.password && !url.hash &&
      provider.imageHosts.includes(url.hostname) ? [url] : []
  })
  return collectImages(fetcher, safe, provider.name, signal)
}

export async function findBookCovers(fetchMetadata: CoverFetch, book: Book, factories: readonly CoverProviderRegistration[] = []): Promise<CoverDownloadResult> {
  const result: CoverDownloadResult = { candidates: [], unavailable: [] }
  const query = queryForBook(book)
  if (!query) return result

  const controller = new AbortController()
  // Keep the timer referenced because Electron's network requests may leave Node idle.
  const timeout = setTimeout(() => controller.abort(), lookupTimeout)
  try {
    const sources = ['Open Library', ...factories.map(provider => provider.name)]
    const outcomes = await Promise.allSettled([
      openLibraryCover(fetchMetadata, query, controller.signal),
      ...factories.map(async ({ load }) => {
        const provider = await load((url, signal) => readMetadata(fetchMetadata, url, signal))
        return pluginCovers(fetchMetadata, provider, query, controller.signal)
      }),
    ])
    outcomes.forEach((outcome, index) => {
      if (outcome.status === 'rejected') {
        const source = sources[index]
        result.unavailable.push(source)
        const detail = outcome.reason instanceof Error ? outcome.reason.message : ''
        if (/^(Rate limited|Invalid response|HTTP [45]\d\d)$/.test(detail)) {
          result.providerErrors ??= {}
          result.providerErrors[source] = detail
        }
      }
      else if (outcome.value) result.candidates.push(...(Array.isArray(outcome.value) ? outcome.value : [outcome.value]))
    })
  } finally {
    clearTimeout(timeout)
  }
  return result
}
