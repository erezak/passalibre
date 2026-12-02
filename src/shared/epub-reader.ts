export const maxEpubChapters = 10_000

export interface EpubChapter {
  index: number
  total: number
  sourceKey?: string
  title?: string
  blocks: string[]
  truncated: boolean
}

export function parseEpubChapterIndex(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value >= maxEpubChapters) {
    throw new Error('Invalid EPUB chapter index.')
  }
  return value
}
