import { maxEpubChapters } from './epub-reader.js'

export const booklaneProgressFormat = 'booklane-reading-progress'
export const booklaneProgressExtension = 'booklane-progress'
export const maxBooklanePositions = 500
export const maxBooklaneProgressBytes = 128 * 1024
const sha256Pattern = /^[a-f0-9]{64}$/

export interface BooklanePosition {
  sha256: string
  section: number
}

export interface BooklaneMatch extends BooklanePosition {
  id: string
  title: string
}

export interface BooklanePreview {
  matches: BooklaneMatch[]
  unmatched: number
}

export function parseBooklaneProgress(value: unknown): BooklanePosition[] {
  if (!value || typeof value !== 'object') throw new Error('Expected a Booklane reading progress file.')
  const { format, version, positions } = value as Record<string, unknown>
  if (format !== booklaneProgressFormat || version !== 1 || !Array.isArray(positions) || positions.length > maxBooklanePositions) {
    throw new Error('Unsupported Booklane reading progress file.')
  }
  const seen = new Set<string>()
  return Array.from(positions, item => {
    if (!item || typeof item !== 'object') throw new Error('Invalid Booklane reading position.')
    const { sha256, section } = item as Record<string, unknown>
    if (typeof sha256 !== 'string' || !sha256Pattern.test(sha256) || typeof section !== 'number' ||
        !Number.isInteger(section) || section < 0 || section >= maxEpubChapters || seen.has(sha256)) {
      throw new Error('Invalid or duplicate Booklane reading position.')
    }
    seen.add(sha256)
    return { sha256, section }
  })
}
