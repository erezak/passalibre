import { maxEpubChapters } from './epub-reader.js'
import { parseBooklaneIdentity, type BooklaneBookIdentity, type BooklaneMatch } from './booklane-progress.js'

export const booklaneSyncVersion = 1
export const maxBooklaneSyncBooks = 5_000
export const maxBooklaneSyncEpubBytes = 512 * 1024 * 1024
export const maxBooklaneSyncSnapshotBytes = 8 * 1024 * 1024

export interface BooklaneSyncProgress {
  section: number
  sectionSha256: string
}

export interface BooklaneSyncSavedPosition {
  id: string
  sha256: string
  section: number
}

export interface BooklaneSyncBook {
  id: string
  book: BooklaneBookIdentity & { title: string }
}

export interface BooklaneSyncFile extends BooklaneSyncBook {
  sha256: string
  byteLength: number
}

export type BooklaneSyncLocalBook = BooklaneSyncBook & {
  sha256?: string
  byteLength?: number
  epubInTrash?: boolean
}

export interface BooklaneSyncRemoteBook extends BooklaneSyncFile {
  progress: BooklaneSyncProgress | null
}

export interface BooklaneSyncProgressChoice {
  id: number
  direction: 'desktop' | 'booklane'
}

export interface BooklaneSyncPreview {
  token: string
  toDesktop: { id: number; title: string }[]
  toBooklane: { id: number; title: string }[]
  conflicts: string[]
  progress: {
    id: number
    title: string
    desktopBookId?: string
    desktopSection?: number
    booklaneSection?: number
    toDesktop: boolean
    toBooklane: boolean
  }[]
}

export type BooklaneSyncControl = 'pause' | 'resume' | 'stop'

export interface BooklaneSyncActivity {
  state: 'running' | 'pausing' | 'paused' | 'stopping'
  total: number
  current: number
  title?: string
  phase: 'checking' | 'sending' | 'receiving' | 'positions'
}

export interface BooklaneSyncResult {
  stopped?: true
  received: number
  attached: number
  sent: number
  progressSent: number
  desktopPositions: BooklaneMatch[]
  failures: { name: string; reason: string }[]
}

export function isBooklaneSyncDigest(value: unknown): value is string {
  return typeof value === 'string' && value.length === 64 && /^[a-f0-9]+$/.test(value)
}

export function isBooklaneSyncSection(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < maxEpubChapters
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Booklane returned an invalid library.')
  return value as Record<string, unknown>
}

export function parseBooklaneSyncSnapshot(value: unknown): BooklaneSyncRemoteBook[] {
  const { version, books } = record(value)
  if (version !== booklaneSyncVersion) throw new Error('Update Booklane to a compatible library sync version.')
  if (!Array.isArray(books) || books.length > maxBooklaneSyncBooks) {
    throw new Error('This Booklane library exceeds the 5,000 EPUB sync limit or could not be read.')
  }
  const ids = new Set<string>()
  return books.map(value => {
    const { id, sha256, byteLength, book: metadata, progress } = record(value)
    const book = parseBooklaneIdentity(metadata)
    if (typeof id !== 'string' || !id.length || id.length > 128 || /[^a-zA-Z0-9_-]/.test(id) || ids.has(id) ||
        !isBooklaneSyncDigest(sha256) || typeof byteLength !== 'number' || !Number.isSafeInteger(byteLength) ||
        byteLength <= 0 || byteLength > maxBooklaneSyncEpubBytes || !book?.title) {
      throw new Error('Booklane returned an invalid or duplicate EPUB record.')
    }
    ids.add(id)
    let position: BooklaneSyncProgress | null = null
    if (progress !== null) {
      const { section, sectionSha256 } = record(progress)
      if (!isBooklaneSyncSection(section) || !isBooklaneSyncDigest(sectionSha256)) {
        throw new Error('Booklane returned an invalid reading section.')
      }
      position = { section, sectionSha256 }
    }
    return { id, book: { ...book, title: book.title }, sha256, byteLength, progress: position }
  }).sort((left, right) => left.id.localeCompare(right.id))
}
