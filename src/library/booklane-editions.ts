import type { BooklaneBookIdentity, BooklaneMatch, BooklanePosition } from '../shared/booklane-progress.js'

export interface BooklaneEdition {
  id: string
  title: string
  sha256: string
  byteLength: number
  book: BooklaneBookIdentity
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

function add(map: Map<string, BooklaneEdition[]>, keys: string[], edition: BooklaneEdition) {
  for (const key of keys) {
    const records = map.get(key)
    if (records) records.push(edition)
    else map.set(key, [edition])
  }
}

export function indexBooklaneEditions(editions: Iterable<BooklaneEdition>, positions: BooklanePosition[]) {
  const requestedIsbns = new Set(positions.flatMap(position => position.book?.isbn ?? []))
  const requestedEditions = new Set(positions.flatMap(position => editionKeys(position.book ?? {})))
  const requestedHashes = new Set(positions.map(position => position.sha256))
  const isbn = new Map<string, BooklaneEdition[]>()
  const identity = new Map<string, BooklaneEdition[]>()
  const hash = new Map<string, BooklaneEdition[]>()
  for (const edition of editions) {
    add(isbn, (edition.book.isbn ?? []).filter(key => requestedIsbns.has(key)), edition)
    add(identity, editionKeys(edition.book).filter(key => requestedEditions.has(key)), edition)
    if (requestedHashes.has(edition.sha256)) add(hash, [edition.sha256], edition)
  }

  return (position: BooklanePosition): { edition: BooklaneEdition; method: BooklaneMatch['method'] } | undefined => {
    const book = position.book ?? {}
    const label = metadataKey(book.edition)
    const editionMatches = editionKeys(book).flatMap(key => identity.get(key) ?? []).filter(edition => {
      const candidateLabel = metadataKey(edition.book.edition)
      return !label || !candidateLabel || label === candidateLabel
    })
    const tiers = [
      { method: 'isbn', editions: (book.isbn ?? []).flatMap(key => isbn.get(key) ?? []) },
      { method: 'edition', editions: editionMatches },
      { method: 'hash', editions: hash.get(position.sha256) ?? [] },
    ] as const
    let candidates: Map<string, BooklaneEdition> | undefined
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
  }
}
