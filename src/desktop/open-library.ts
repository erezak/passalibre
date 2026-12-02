import { setTimeout as delay } from 'node:timers/promises'
import { maxBookAuthors, maxBookCommentsLength, maxBookMetadataLength, parseAdditionalBookMetadata, type AdditionalBookMetadata } from '../shared/contracts.js'
import { normalizeIsbn, parseOpenLibraryId, type MetadataLookupRequest, type MetadataMatch } from '../shared/metadata-lookup.js'

const origin = 'https://openlibrary.org'
const connectionProbe = new URL('/search.json?title=Open+Library&fields=key&limit=1', origin)
const resultLimit = 6
const responseLimit = 1024 * 1024
const requestTimeout = 8_000
const cacheLifetime = 5 * 60_000
const cacheCapacity = 12
const unavailable = 'Could not reach Open Library. Try again later.'
const invalidResponse = 'Open Library returned an invalid response.'
const rateLimited = 'Open Library lookup is temporarily busy. Wait a moment and try again.'
const months = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']

function record(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined
}

function text(value: unknown) {
  if (typeof value !== 'string' || value.length > maxBookMetadataLength || /[\u0000-\u001f\u007f]/.test(value)) return
  return value.trim() || undefined
}

function description(value: unknown) {
  const raw = typeof value === 'string' ? value : record(value)?.value
  if (typeof raw !== 'string') return
  return raw.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .trim().slice(0, maxBookCommentsLength).trimEnd() || undefined
}

function editionId(value: unknown) {
  if (typeof value !== 'string') return
  return /^https?:\/\/openlibrary\.org\/books\/(OL\d{1,16}M)(?:[/?#]|$)/i.exec(value)?.[1].toUpperCase()
}

function names(values: unknown, field?: 'name') {
  if (!Array.isArray(values)) return []
  const names = values.slice(0, maxBookAuthors).map(value => text(field ? record(value)?.[field] : value))
  return [...new Set(names.filter((name): name is string => !!name))]
}

function publicationDate(value: unknown) {
  const date = text(value)
  if (!date) return
  const monthFirst = /^([a-z]+)\.?\s+(?:(\d{1,2}),?\s+)?(\d{4})$/i.exec(date)
  const dayFirst = /^(\d{1,2})\s+([a-z]+)\.?\s+(\d{4})$/i.exec(date)
  const monthName = (monthFirst?.[1] ?? dayFirst?.[2])?.toLowerCase()
  const month = months.findIndex(name => name === monthName || name.slice(0, 3) === monthName)
  const year = monthFirst?.[3] ?? dayFirst?.[3]
  const day = monthFirst?.[2] ?? dayFirst?.[1]
  const candidate = month < 0 || !year ? date :
    [year, String(month + 1).padStart(2, '0'), day?.padStart(2, '0')].filter(Boolean).join('-')
  try {
    return parseAdditionalBookMetadata({ publicationDate: candidate }).publicationDate
  } catch {
    // The provider also has free-form dates which have no unambiguous ISO equivalent.
  }
}

function requestUrl(request: MetadataLookupRequest) {
  if (request.kind === 'isbn') {
    const url = new URL('/api/books', origin)
    url.search = new URLSearchParams({ bibkeys: `ISBN:${request.isbn}`, jscmd: 'data', format: 'json' }).toString()
    return url
  }
  const url = new URL('/search.json', origin)
  url.searchParams.set('title', request.title)
  if (request.author) url.searchParams.set('author', request.author)
  url.searchParams.set('fields', 'key,title,author_name,first_publish_year,subject')
  url.searchParams.set('limit', String(resultLimit))
  return url
}

function isbnMatch(payload: Record<string, unknown>, isbn: string): MetadataMatch[] {
  const key = `ISBN:${isbn}`
  if (!Object.hasOwn(payload, key)) {
    if (Object.keys(payload).length === 0) return []
    throw new Error(invalidResponse)
  }
  const edition = record(payload[key])
  const title = text(edition?.title)
  if (!edition || !title) throw new Error(invalidResponse)
  const authors = names(edition.authors, 'name')
  const publisher = names(edition.publishers, 'name')[0]
  const tags = names(edition.subjects, 'name')
  const identifiers = record(edition.identifiers)
  const normalizedIsbns = [...names(identifiers?.isbn_10), ...names(identifiers?.isbn_13)]
    .map(normalizeIsbn).filter((id): id is string => !!id)
  // ISBN-10 and the corresponding 978-prefixed ISBN-13 share the same nine-digit book code.
  const bookCode = (id: string) => id.length === 13 && id.startsWith('978') ? id.slice(3, -1) : id.slice(0, -1)
  if (normalizedIsbns.length && !normalizedIsbns.some(id => bookCode(id) === bookCode(isbn))) {
    throw new Error(invalidResponse)
  }
  const equivalentIsbns = normalizedIsbns.filter(id => bookCode(id) === bookCode(isbn))
  const matchedIdentifiers = [...new Set([isbn, ...equivalentIsbns])].map(value => ({ type: 'isbn', value }))
  const pages = edition.number_of_pages
  const additional = parseAdditionalBookMetadata({
    identifiers: matchedIdentifiers, publisher, tags,
    pages: typeof pages === 'number' && Number.isSafeInteger(pages) && pages > 0 ? pages : undefined,
    publicationDate: publicationDate(edition.publish_date),
  })
  const openLibraryId = editionId(edition.url)
  return [{ title, ...(authors.length ? { authors } : {}), ...(openLibraryId ? { openLibraryId } : {}), additional }]
}

function titleMatches(payload: Record<string, unknown>): MetadataMatch[] {
  if (!Array.isArray(payload.docs)) throw new Error(invalidResponse)
  const seen = new Set<string>()
  const results: MetadataMatch[] = []
  for (const value of payload.docs.slice(0, resultLimit)) {
    const work = record(value)
    const title = text(work?.title)
    const key = text(work?.key)
    if (!title || !key || !/^(?:\/works\/)?OL\d{1,16}W$/.test(key)) continue
    const workId = key.replace(/^\/works\//, '')
    if (seen.has(workId)) continue
    seen.add(workId)
    const authors = names(work?.author_name)
    const year = work?.first_publish_year
    const firstPublished = typeof year === 'number' && Number.isInteger(year) && year > 0 && year <= 9999 ? year : undefined
    const additional = parseAdditionalBookMetadata({ tags: names(work?.subject).slice(0, 12) })
    results.push({ title, ...(authors.length ? { authors } : {}), ...(firstPublished ? { firstPublished } : {}), openLibraryId: workId, additional })
  }
  if (payload.docs.length && !results.length) throw new Error(invalidResponse)
  return results
}

async function readMetadataResponse(response: Response) {
  const type = response.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase()
  const size = response.headers.get('content-length')
  if (type !== 'application/json' || !response.body || (size !== null && (!/^\d+$/.test(size) || Number(size) > responseLimit))) {
    void response.body?.cancel().catch(() => {})
    throw new Error(invalidResponse)
  }
  const reader = response.body.getReader()
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let input = ''
  let bytes = 0
  try {
    while (true) {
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

function retryAfter(response: Response) {
  const value = response.headers.get('retry-after')
  const duration = !value ? NaN : /^\d+$/.test(value) ? Number(value) * 1000 : Date.parse(value) - Date.now()
  return Number.isFinite(duration) ? Math.min(Math.max(1000, duration), cacheLifetime) : 30_000
}

function cachedResults<T>(now: () => number) {
  const entries = new Map<string, { expires: number; result: T }>()
  return {
    get(key: string) {
      const entry = entries.get(key)
      if (entry && entry.expires > now()) return entry.result
    },
    set(key: string, result: T) {
      entries.delete(key)
      if (entries.size >= cacheCapacity) entries.delete(entries.keys().next().value!)
      entries.set(key, { expires: now() + cacheLifetime, result })
    },
    clear: () => entries.clear(),
  }
}

export function createOpenLibraryLookup(fetchMetadata = fetch, now = () => performance.now(), wait = delay) {
  const searches = cachedResults<MetadataMatch[]>(now)
  const records = cachedResults<Record<string, unknown>>(now)
  let active = false
  let nextRequest = 0
  let cooldown = 0

  async function requestMetadata(url: URL, followUp = false) {
    const startedAt = now()
    if (active || startedAt < cooldown || (!followUp && startedAt < nextRequest)) throw new Error(rateLimited)
    active = true
    try {
      if (startedAt < nextRequest) await wait(Math.ceil(nextRequest - startedAt))
      nextRequest = now() + 1000
      let response: Response
      try {
        response = await fetchMetadata(url, {
          headers: { Accept: 'application/json', 'User-Agent': 'Passalibre' },
          credentials: 'omit',
          redirect: 'error',
          signal: AbortSignal.timeout(requestTimeout),
        })
      } catch {
        throw new Error(unavailable)
      }
      if (response.redirected || !response.ok) {
        void response.body?.cancel().catch(() => {})
        if (response.status === 429) {
          cooldown = Math.max(nextRequest, now() + retryAfter(response))
          throw new Error(rateLimited)
        }
        throw new Error(unavailable)
      }
      return await readMetadataResponse(response)
    } finally {
      active = false
    }
  }

  async function lookup(request: MetadataLookupRequest): Promise<MetadataMatch[]> {
    const url = requestUrl(request)
    const key = url.href
    const cached = searches.get(key)
    if (cached) return cached
    const payload = await requestMetadata(url)
    const matches = request.kind === 'isbn' ? isbnMatch(payload, request.isbn) : titleMatches(payload)
    searches.set(key, matches)
    return matches
  }

  async function loadRecord(path: string) {
    const cached = records.get(path)
    if (cached) return cached
    const payload = await requestMetadata(new URL(`${path}.json`, origin), true)
    if (payload.key !== path) throw new Error(invalidResponse)
    records.set(path, payload)
    return payload
  }

  return Object.assign(lookup, {
    async loadMatch(value: string) {
      const id = parseOpenLibraryId(value)
      if (id.endsWith('W')) {
        const work = await loadRecord(`/works/${id}`)
        return parseAdditionalBookMetadata({ comments: description(work.description) })
      }
      const edition = await loadRecord(`/books/${id}`)
      const languages = Array.isArray(edition.languages) ? edition.languages.slice(0, maxBookAuthors)
        .map(value => /^\/languages\/([a-z]{2,3})$/.exec(text(record(value)?.key) ?? '')?.[1])
        .filter((value): value is string => Boolean(value)) : []
      let comments = description(edition.description)
      const workKey = Array.isArray(edition.works) && edition.works.length === 1 ? text(record(edition.works[0])?.key) : undefined
      if (!comments && workKey && /^\/works\/OL\d{1,16}W$/.test(workKey)) {
        comments = description((await loadRecord(workKey)).description)
      }
      return parseAdditionalBookMetadata({ comments, languages })
    },
    clearCache() {
      searches.clear()
      records.clear()
    },
    async testConnection() {
      const payload = await requestMetadata(connectionProbe)
      if (!Array.isArray(payload.docs)) throw new Error(invalidResponse)
    },
  })
}
