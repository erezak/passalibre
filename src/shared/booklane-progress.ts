import { maxEpubChapters } from './epub-reader.js'
import { normalizeIsbn } from './metadata-lookup.js'

export const booklaneProgressFormat = 'booklane-reading-progress'
export const booklaneProgressExtension = 'booklane-progress'
export const booklaneProgressVersion = 2
export const maxBooklanePositions = 500
export const maxBooklaneProgressBytes = 1024 * 1024
const sha256Pattern = /^[a-f0-9]{64}$/

export interface BooklaneBookIdentity {
  title?: string
  authors?: string[]
  isbn?: string[]
  edition?: string
  publisher?: string
  publicationYear?: string
}

export interface BooklanePosition {
  sha256: string
  section: number
  sectionSha256?: string
  book?: BooklaneBookIdentity
}

export interface BooklaneMatch {
  id: string
  title: string
  sha256: string
  section: number
  source: BooklanePosition
  method: 'isbn' | 'edition' | 'hash'
}

export interface BooklanePreview {
  matches: BooklaneMatch[]
  unmatched: number
}

function text(value: unknown) {
  if (value === undefined) return undefined
  if (typeof value !== 'string' || value.length > 500) throw new Error('Invalid Booklane book identity.')
  return value.trim() || undefined
}

function textList(value: unknown) {
  if (value === undefined) return undefined
  if (!Array.isArray(value) || value.length > 50) throw new Error('Invalid Booklane book identity.')
  return Array.from(value, text).filter((entry): entry is string => Boolean(entry))
}

export function canonicalBooklaneIsbn(value: string) {
  const isbn = normalizeIsbn(value)
  if (!isbn || isbn.length === 13) return isbn
  const stem = '978' + isbn.slice(0, 9)
  const sum = [...stem].reduce((total, digit, index) => total + Number(digit) * (index % 2 ? 3 : 1), 0)
  return stem + ((10 - sum % 10) % 10)
}

export function parseBooklaneIdentity(value: unknown): BooklaneBookIdentity | undefined {
  if (value === undefined) return undefined
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid Booklane book identity.')
  const { title, authors, isbn, edition, publisher, publicationYear } = value as Record<string, unknown>
  const year = text(publicationYear)
  if (year && !/^\d{4}$/.test(year)) throw new Error('Invalid Booklane publication year.')
  return {
    title: text(title), authors: textList(authors),
    isbn: [...new Set(textList(isbn)?.map(canonicalBooklaneIsbn).filter((entry): entry is string => Boolean(entry)))],
    edition: text(edition), publisher: text(publisher), publicationYear: year,
  }
}

export function parseBooklaneProgress(value: unknown): BooklanePosition[] {
  if (!value || typeof value !== 'object') throw new Error('Expected a Booklane reading progress file.')
  const { format, version, positions } = value as Record<string, unknown>
  if (format !== booklaneProgressFormat || (version !== 1 && version !== booklaneProgressVersion) ||
      !Array.isArray(positions) || positions.length > maxBooklanePositions) {
    throw new Error('Unsupported Booklane reading progress file.')
  }
  const seen = new Set<string>()
  return Array.from(positions, item => {
    if (!item || typeof item !== 'object') throw new Error('Invalid Booklane reading position.')
    const { sha256, section, sectionSha256, book } = item as Record<string, unknown>
    if (typeof sha256 !== 'string' || !sha256Pattern.test(sha256) || typeof section !== 'number' ||
        !Number.isInteger(section) || section < 0 || section >= maxEpubChapters || seen.has(sha256)) {
      throw new Error('Invalid or duplicate Booklane reading position.')
    }
    seen.add(sha256)
    if (version === 1) return { sha256, section }
    if (sectionSha256 !== undefined && (typeof sectionSha256 !== 'string' || !sha256Pattern.test(sectionSha256))) {
      throw new Error('Invalid Booklane section fingerprint.')
    }
    return {
      sha256, section,
      ...(sectionSha256 === undefined ? {} : { sectionSha256 }),
      ...(book === undefined ? {} : { book: parseBooklaneIdentity(book) }),
    }
  })
}
