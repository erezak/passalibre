export const maxEpubChapters = 10_000

export const epubAccessibilityLabels = {
  accessibilitysummary: 'Summary',
  accessibilityhazard: 'Potential hazards',
  accessmode: 'Access modes',
  accessmodesufficient: 'Sufficient access modes',
  accessibilityfeature: 'Accessibility features',
  conformsto: 'Declared conformance',
} as const

export type EpubAccessibilityField = keyof typeof epubAccessibilityLabels
export type EpubAccessibility = Partial<Record<EpubAccessibilityField, string[]>>

export interface EpubChapter {
  index: number
  total: number
  sourceKey?: string
  title?: string
  blocks: string[]
  truncated: boolean
  accessibility?: EpubAccessibility
}

export interface EpubReadingTarget {
  chapter: EpubChapter
  fraction: number
}

export function parseEpubPercentage(value: unknown) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 100) {
    throw new Error('Enter a percentage from 0 to 100.')
  }
  return value
}

export function parseEpubChapterIndex(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value >= maxEpubChapters) {
    throw new Error('Invalid EPUB chapter index.')
  }
  return value
}
