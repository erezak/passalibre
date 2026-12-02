import { bookIdPattern } from '../shared/contracts'
import { maxEpubChapters } from '../shared/epub-reader'

export interface ReaderPosition {
  index: number
  sourceKey: string
  scrollTop: number
}

interface SavedPosition extends ReaderPosition {
  id: string
}

const storageKey = 'passalibre.reader-positions.v1'
const maxPositions = 500
const maxStorageLength = 100_000
const maxScrollTop = 10_000_000

function validPosition(value: unknown): value is SavedPosition {
  if (!value || typeof value !== 'object') return false
  const { id, index, sourceKey, scrollTop } = value as SavedPosition
  return typeof id === 'string' && bookIdPattern.test(id) &&
    Number.isInteger(index) && index >= 0 && index < maxEpubChapters &&
    typeof sourceKey === 'string' && /^[a-f0-9]{64}$/.test(sourceKey) &&
    Number.isInteger(scrollTop) && scrollTop >= 0 && scrollTop <= maxScrollTop
}

function loadPositions(): SavedPosition[] {
  try {
    const raw = window.localStorage.getItem(storageKey)
    if (!raw || raw.length > maxStorageLength) return []
    const positions: unknown = JSON.parse(raw)
    return Array.isArray(positions) ? positions.slice(0, maxPositions).filter(validPosition) : []
  } catch {
    return []
  }
}

export function loadReaderPosition(id: string): ReaderPosition | undefined {
  return loadPositions().find(position => position.id === id)
}

export function saveReaderPosition(id: string, index: number, sourceKey: string, top: number) {
  const scrollTop = Math.max(0, Math.min(maxScrollTop, Math.round(top)))
  const position = { id, index, sourceKey, scrollTop }
  if (!validPosition(position)) return
  try {
    const positions = loadPositions().filter(saved => saved.id !== id)
      .slice(0, maxPositions - 1)
      .map(({ id, index, sourceKey, scrollTop }) => ({ id, index, sourceKey, scrollTop }))
    window.localStorage.setItem(storageKey, JSON.stringify([position, ...positions]))
  } catch {
    // Reading remains available when workspace storage is unavailable.
  }
}
