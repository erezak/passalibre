export interface ReaderAnchor {
  block: number
  fraction: number
}

export interface ReaderPreferences {
  size: 'small' | 'medium' | 'large' | 'extra-large'
  spacing: 'compact' | 'comfortable' | 'wide'
  theme: 'app' | 'paper' | 'night'
}

const key = 'passalibre.reader-layout.v1'
const defaults: ReaderPreferences = { size: 'medium', spacing: 'comfortable', theme: 'app' }

export function loadReaderPreferences(): ReaderPreferences {
  try {
    const stored = JSON.parse(window.localStorage.getItem(key) ?? 'null')
    return {
      size: ['small', 'medium', 'large', 'extra-large'].includes(stored?.size) ? stored.size : defaults.size,
      spacing: ['compact', 'comfortable', 'wide'].includes(stored?.spacing) ? stored.spacing : defaults.spacing,
      theme: ['app', 'paper', 'night'].includes(stored?.theme) ? stored.theme : defaults.theme,
    }
  } catch {
    return defaults
  }
}

export function saveReaderPreferences(preferences: ReaderPreferences) {
  try {
    window.localStorage.setItem(key, JSON.stringify(preferences))
  } catch {
    // Preferences still apply for the open reader.
  }
}

export function validReaderAnchor(anchor: unknown): anchor is ReaderAnchor {
  if (!anchor || typeof anchor !== 'object') return false
  const { block, fraction } = anchor as ReaderAnchor
  return Number.isSafeInteger(block) && block >= 0 && block <= 100_000 &&
    Number.isFinite(fraction) && fraction >= 0 && fraction <= 1
}

const blockSelector = 'p,h1,h2,h3,h4,h5,h6,li,table,figcaption,img,pre,dt,dd'

export function readingBlocks(article: HTMLElement): HTMLElement[] {
  return Array.from(article.querySelectorAll<HTMLElement>(blockSelector))
    .filter(element => element.matches('table') || (!element.closest('table') && !element.querySelector(blockSelector)))
}

export function findReaderAnchor(container: HTMLElement, blocks: HTMLElement[]): ReaderAnchor | undefined {
  const y = container.getBoundingClientRect().top
  let low = 0
  let high = blocks.length
  while (low < high) {
    const middle = Math.floor((low + high) / 2)
    if (blocks[middle].getBoundingClientRect().bottom <= y) low = middle + 1
    else high = middle
  }
  const block = Math.min(low, blocks.length - 1)
  const rect = blocks[block]?.getBoundingClientRect()
  if (!rect || rect.height <= 0) return
  return { block, fraction: Math.min(1, Math.max(0, (y - rect.top) / Math.max(1, rect.height))) }
}

export function restoreReaderAnchor(container: HTMLElement, blocks: HTMLElement[], anchor: ReaderAnchor) {
  const rect = blocks[anchor.block]?.getBoundingClientRect()
  if (!rect) return false
  container.scrollTop += rect.top - container.getBoundingClientRect().top + rect.height * anchor.fraction
  return true
}
