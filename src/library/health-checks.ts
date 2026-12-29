import { canonicalBooklaneIsbn } from '../shared/booklane-progress.js'
import { parseAdditionalBookMetadata } from '../shared/contracts.js'
import type { HealthBook, HealthFinding } from '../shared/health.js'
import { isBookIsbn } from '../shared/metadata-lookup.js'

function normalized(text: string) {
  return text.normalize('NFKC').toLowerCase().replace(/\s+/gu, ' ').trim()
}

function authorKey(name: string) {
  const parts = normalized(name).split(',')
  const ordered = parts.length === 2 ? parts.reverse().join(' ') : parts.join(',')
  return ordered.replace(/[.\s]/gu, '')
}

function group<K, V>(index: Map<K, Set<V>>, key: K, value: V) {
  const values = index.get(key)
  if (values) values.add(value)
  else index.set(key, new Set([value]))
}

function variants(names: Set<string>) {
  const [first, second] = [...names].sort()
  return '“' + first + '” and “' + second + '”' + (names.size > 2 ? ' and ' + (names.size - 2) + ' more' : '')
}

// Index evidence once. A group of N editions produces one review, never N² pairs.
export function catalogFindings(books: HealthBook[]): HealthFinding[] {
  const findings: HealthFinding[] = []
  const hashes = new Map<string, Set<string>>()
  const isbns = new Map<string, Set<string>>()
  const editions = new Map<string, Set<string>>()
  const authors = new Map<string, Set<string>>()
  const spellings = new Map<string, Set<string>>()
  const series = new Map<string, Set<HealthBook>>()
  for (const book of books) {
    const { id, additional } = book
    const metadata = (code: string, message: string, severity: HealthFinding['severity'] = 'suggestion') =>
      findings.push({ category: 'metadata', severity, code, message, bookIds: [id] })
    const title = normalized(book.title)
    const missingTitle = !title || /^untitled( pdf| epub)?$/.test(title)
    if (missingTitle) metadata('missing-title', 'Title is empty or looks like a placeholder.', 'warning')
    const names = new Set<string>()
    for (const name of book.authors) {
      const key = authorKey(name)
      if (!key || key === 'unknown' || key === 'unknownauthor') continue
      names.add(key)
      group(authors, key, id)
      group(spellings, key, name)
    }
    if (!names.size) metadata('missing-authors', 'No author is credited.', 'warning')
    if (!additional.languages?.length) metadata('missing-language', 'No language is recorded.')
    try {
      parseAdditionalBookMetadata(additional)
    } catch (error) {
      metadata('invalid-metadata', (error as Error).message, 'warning')
    }
    const identifiers = Array.isArray(additional.identifiers) ? additional.identifiers.filter(identifier =>
      identifier && typeof identifier.type === 'string' && typeof identifier.value === 'string' && isBookIsbn(identifier)) : []
    if (!identifiers.length) metadata('missing-isbn', 'No ISBN is recorded. Some editions have none.')
    for (const value of new Set(identifiers.map(identifier => identifier.value))) {
      const isbn = canonicalBooklaneIsbn(value)
      if (isbn) group(isbns, isbn, id)
      else metadata('invalid-isbn', 'Check the format and check digit of ISBN “' + value + '”.', 'warning')
    }

    for (const [format, hash] of Object.entries(book.hashes)) {
      if (hash) group(hashes, format + ':' + hash, id)
    }
    if (!missingTitle && names.size) group(editions, JSON.stringify([title, [...names].sort()]), id)

    const seriesKey = normalized(typeof additional.series === 'string' ? additional.series : '').replace(/[\p{Pd}\s:]+/gu, ' ').trim()
    if (seriesKey) group(series, seriesKey, book)
    else if (additional.seriesIndex !== undefined) findings.push({ category: 'series', code: 'missing-series',
      severity: 'suggestion', message: 'Volume ' + additional.seriesIndex + ' has no series name.', bookIds: [id] })
  }

  for (const [key, names] of spellings) {
    if (names.size > 1) findings.push({ category: 'metadata', code: 'author-variants', severity: 'suggestion',
      message: 'Possible author name variants: ' + variants(names), bookIds: [...authors.get(key)!].sort() })
  }

  const reported = new Set<string>()
  function duplicates(index: Map<string, Set<string>>, code: string, message: (key: string) => string) {
    for (const [key, ids] of index) {
      if (ids.size < 2) continue
      const bookIds = [...ids].sort()
      const membership = JSON.stringify(bookIds)
      if (reported.has(membership)) continue
      reported.add(membership)
      findings.push({ category: 'duplicates', severity: code === 'possible-editions' ? 'suggestion' : 'warning',
        code, message: message(key), bookIds })
    }
  }
  duplicates(hashes, 'identical-files', key => 'Matching recorded ' + key.split(':')[0].toUpperCase() + ' file fingerprints.')
  duplicates(isbns, 'duplicate-isbn', isbn => 'These records share ISBN ' + isbn + '.')
  duplicates(editions, 'possible-editions', () => 'Matching title and authors. Compare editions before merging.')

  for (const members of series.values()) {
    const names = new Set<string>()
    const volumes = new Map<number, Set<string>>()
    for (const { id, additional: { series, seriesIndex } } of members) {
      names.add(series!)
      if (seriesIndex !== undefined && Number.isFinite(seriesIndex)) group(volumes, seriesIndex, id)
    }
    if (names.size > 1) findings.push({ category: 'series', code: 'series-variants', severity: 'suggestion',
      message: 'Possible series name variants: ' + variants(names), bookIds: [...members].map(book => book.id).sort() })
    const label = [...names].sort()[0]
    let previous: number | undefined
    for (const volume of [...volumes.keys()].sort((a, b) => a - b)) {
      const ids = volumes.get(volume)!
      if (ids.size > 1) findings.push({ category: 'series', code: 'series-conflict', severity: 'warning',
        message: label + ' has multiple records for volume ' + volume + '.', bookIds: [...ids].sort() })
      // Interludes, prequels and fractional indices do not imply missing books.
      if (!Number.isSafeInteger(volume) || volume < 1) continue
      if (previous !== undefined && volume - previous > 1) findings.push({ category: 'series', code: 'series-gap',
        severity: 'suggestion', message: label + ' skips from volume ' + previous + ' to ' + volume + '.',
        bookIds: [...volumes.get(previous)!, ...ids].sort() })
      previous = volume
    }
  }
  return findings
}
