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

export const epubContentTags = [
  'a', 'abbr', 'address', 'article', 'aside', 'b', 'bdi', 'bdo', 'blockquote', 'br',
  'caption', 'cite', 'code', 'dd', 'del', 'div', 'dl', 'dt', 'em', 'figcaption', 'figure', 'footer',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'header', 'hr', 'i', 'kbd', 'li', 'main', 'mark', 'ol', 'p',
  'pre', 'q', 'rp', 'rt', 'ruby', 's', 'samp', 'section', 'small', 'span', 'strong', 'sub', 'sup',
  'table', 'tbody', 'td', 'tfoot', 'th', 'thead', 'time', 'tr', 'u', 'ul', 'var', 'wbr',
] as const
export type EpubContentTag = typeof epubContentTags[number]

export interface EpubLinkTarget {
  index: number
  anchor?: string
}

export interface EpubContentsEntry {
  label: string
  target: EpubLinkTarget
  depth: number
}

export type EpubContentNode =
  | { kind: 'text'; text: string }
  | { kind: 'element'; tag: EpubContentTag; children: EpubContentNode[]; anchor?: string;
      align?: 'left' | 'right' | 'center' | 'justify'; direction?: 'ltr' | 'rtl' | 'auto';
      fontStyle?: 'normal' | 'italic' | 'oblique'; fontWeight?: 'normal' | 'bold'; target?: EpubLinkTarget }
  | { kind: 'image'; src: string; alt: string; width: number; height: number; anchor?: string }

export interface EpubChapter {
  index: number
  total: number
  sourceKey?: string
  title?: string
  blocks: string[]
  content?: EpubContentNode[]
  contents?: EpubContentsEntry[]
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
