import { maxBookMetadataLength, type AdditionalBookMetadata } from './contracts.js'

export type MetadataLookupRequest =
  | { kind: 'isbn'; isbn: string }
  | { kind: 'title'; title: string; author?: string }

export interface MetadataMatch {
  title: string
  authors?: string[]
  firstPublished?: number
  openLibraryId?: string
  additional: AdditionalBookMetadata
}

export function parseOpenLibraryId(value: unknown) {
  if (typeof value !== 'string' || !/^OL\d{1,16}[WM]$/.test(value)) throw new Error('Invalid Open Library match.')
  return value
}

export function isIsbnType(type: string) {
  return /^isbn(?:[-_ ]?1[03])?$/i.test(type)
}

export function isBookIsbn({ type, value }: { type: string; value: string }) {
  return isIsbnType(type) || (type === 'identifier' && Boolean(normalizeIsbn(value)))
}

export function normalizeIsbn(value: string) {
  const isbn = value.replace(/[\s\p{Pd}]/gu, '').toUpperCase()
  if (/^\d{9}[0-9X]$/.test(isbn)) {
    const sum = [...isbn].reduce((total, digit, index) => total + (digit === 'X' ? 10 : Number(digit)) * (10 - index), 0)
    if (sum % 11 === 0) return isbn
  } else if (/^97[89]\d{10}$/.test(isbn)) {
    const sum = [...isbn].reduce((total, digit, index) => total + Number(digit) * (index % 2 === 0 ? 1 : 3), 0)
    if (sum % 10 === 0) return isbn
  }
}

export function parseMetadataLookupRequest(value: unknown): MetadataLookupRequest {
  if (!value || typeof value !== 'object') throw new Error('Enter an ISBN or a title to search.')
  const { kind, isbn, title, author } = value as Record<string, unknown>
  if (kind === 'isbn') {
    const normalized = typeof isbn === 'string' && isbn.length <= maxBookMetadataLength && normalizeIsbn(isbn)
    if (!normalized) throw new Error('Enter a valid ISBN-10 or ISBN-13.')
    return { kind, isbn: normalized }
  }
  if (kind !== 'title' || typeof title !== 'string' || !title.trim() || title.length > maxBookMetadataLength ||
      (author !== undefined && (typeof author !== 'string' || author.length > maxBookMetadataLength))) {
    throw new Error('Enter a title and, optionally, an author to search.')
  }
  return { kind, title: title.trim(), author: typeof author === 'string' ? author.trim() || undefined : undefined }
}
