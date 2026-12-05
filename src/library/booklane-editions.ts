import type { BooklaneBookIdentity, BooklaneMatch, BooklanePosition } from '../shared/booklane-progress.js'

interface BooklaneIdentityEntry {
  id: string
  sha256?: string
  book: BooklaneBookIdentity
}

export interface BooklaneEdition extends BooklaneIdentityEntry {
  id: string
  title: string
  sha256: string
  byteLength: number
}

function metadataKey(value: string | undefined) {
  return value?.normalize('NFKC').toLowerCase().replace(/\s+/gu, ' ').trim() ?? ''
}

function editionKeys(book: BooklaneBookIdentity) {
  const title = metadataKey(book.title)
  const authors = [...new Set(book.authors?.map(metadataKey).filter(Boolean))].sort()
  if (!title || !authors.length) return []
  const key = JSON.stringify([title, authors])
  const label = metadataKey(book.edition)
  const publisher = metadataKey(book.publisher)
  const keys = []
  if (label) keys.push('label:' + JSON.stringify([key, label]))
  if (publisher && book.publicationYear) keys.push('publication:' + JSON.stringify([key, publisher, book.publicationYear]))
  return keys
}

function add<T>(map: Map<string, T[]>, keys: string[], edition: T) {
  for (const key of keys) {
    const records = map.get(key)
    if (records) records.push(edition)
    else map.set(key, [edition])
  }
}

export function indexBooklaneEditions(editions: Iterable<BooklaneEdition>, positions: BooklanePosition[]) {
  const find = indexBooklaneIdentities(editions, positions)
  return (position: BooklanePosition) => find(position) ?? undefined
}

// null means identity is ambiguous; undefined means the book is absent.
export function indexBooklaneIdentities<T extends BooklaneIdentityEntry>(
  editions: Iterable<T>, positions: { sha256?: string; book?: BooklaneBookIdentity }[],
) {
  const requestedIsbns = new Set(positions.flatMap(position => position.book?.isbn ?? []))
  const requestedEditions = new Set(positions.flatMap(position => editionKeys(position.book ?? {})))
  const requestedHashes = new Set(positions.map(position => position.sha256))
  const isbn = new Map<string, T[]>()
  const identity = new Map<string, T[]>()
  const hash = new Map<string, T[]>()
  for (const edition of editions) {
    add(isbn, (edition.book.isbn ?? []).filter(key => requestedIsbns.has(key)), edition)
    add(identity, editionKeys(edition.book).filter(key => requestedEditions.has(key)), edition)
    if (edition.sha256 && requestedHashes.has(edition.sha256)) add(hash, [edition.sha256], edition)
  }

  return (position: { sha256?: string; book?: BooklaneBookIdentity }):
    { edition: T; method: BooklaneMatch['method'] } | null | undefined => {
    const book = position.book ?? {}
    const label = metadataKey(book.edition)
    const editionMatches = editionKeys(book).flatMap(key => identity.get(key) ?? []).filter(edition => {
      const candidateLabel = metadataKey(edition.book.edition)
      return !label || !candidateLabel || label === candidateLabel
    })
    const tiers = [
      { method: 'isbn', editions: (book.isbn ?? []).flatMap(key => isbn.get(key) ?? []) },
      { method: 'edition', editions: editionMatches },
      { method: 'hash', editions: position.sha256 ? hash.get(position.sha256) ?? [] : [] },
    ] as const
    let candidates: Map<string, T> | undefined
    let method: BooklaneMatch['method'] | undefined
    for (const tier of tiers) {
      const matches = new Map(tier.editions.map(edition => [edition.id, edition]))
      if (!candidates && matches.size) {
        candidates = matches
        method = tier.method
      } else if (candidates && matches.size) {
        const overlap = new Map([...candidates].filter(([id]) => matches.has(id)))
        if (overlap.size) candidates = overlap
      }
      if (candidates?.size === 1 && method) return { edition: candidates.values().next().value!, method }
    }
    return candidates ? null : undefined
  }
}
