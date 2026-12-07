import type { BooklaneMatch, BooklanePosition } from '../shared/booklane-progress'
import { bookIdPattern } from '../shared/contracts'
import { maxEpubChapters } from '../shared/epub-reader'
import { validReaderAnchor, type ReaderAnchor } from './reader-layout'

export interface ReaderPosition {
  index: number
  sourceKey: string
  scrollTop: number
  anchor?: ReaderAnchor
}

interface SavedPosition extends ReaderPosition {
  id: string
}

const storageKey = 'passalibre.reader-positions.v1'
const maxPositions = 500
const maxStorageLength = 160_000
const maxScrollTop = 10_000_000

function validPosition(value: unknown): value is SavedPosition {
  if (!value || typeof value !== 'object') return false
  const { id, index, sourceKey, scrollTop, anchor } = value as SavedPosition
  return typeof id === 'string' && bookIdPattern.test(id) &&
    Number.isInteger(index) && index >= 0 && index < maxEpubChapters &&
    typeof sourceKey === 'string' && /^[a-f0-9]{64}$/.test(sourceKey) &&
    Number.isInteger(scrollTop) && scrollTop >= 0 && scrollTop <= maxScrollTop &&
    (anchor === undefined || validReaderAnchor(anchor))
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

export function snapshotReaderPositions() {
  const positions = loadPositions()
  const byId = new Map(positions.map(position => [position.id, position]))
  function unchanged(id: string, current: Map<string, SavedPosition>) {
    const before = byId.get(id)
    const after = current.get(id)
    return before?.sourceKey === after?.sourceKey && before?.index === after?.index && before?.scrollTop === after?.scrollTop &&
      before?.anchor?.block === after?.anchor?.block && before?.anchor?.fraction === after?.anchor?.fraction
  }
  return {
    positions: positions.map(({ id, sourceKey, index }) => ({ id, sha256: sourceKey, section: index })),
    unchangedIds(ids: string[]) {
      const current = new Map(loadPositions().map(position => [position.id, position]))
      return ids.every(id => unchanged(id, current))
    },
    unchangedMatches(matches: BooklaneMatch[]) {
      const current = new Map(loadPositions().map(position => [position.id, position]))
      return matches.filter(({ id }) => unchanged(id, current))
    },
  }
}

export function exportReaderPositions(): BooklanePosition[] {
  const positions = new Map<string, BooklanePosition>()
  for (const { sourceKey, index } of loadPositions()) {
    if (!positions.has(sourceKey)) positions.set(sourceKey, { sha256: sourceKey, section: index })
  }
  return [...positions.values()]
}

export function applyBooklanePositions(matches: BooklaneMatch[]) {
  const existing = loadPositions()
  const updates: SavedPosition[] = matches.flatMap(({ id, sha256, section }) => {
    if (existing.some(position => position.id === id && position.sourceKey === sha256 && position.index === section)) return []
    return [{ id, sourceKey: sha256, index: section, scrollTop: 0 }]
  })
  if (!updates.length) return 0
  const ids = new Set(updates.map(position => position.id))
  const combined = [...updates, ...existing.filter(position => !ids.has(position.id))]
  const serialized = JSON.stringify(combined)
  if (combined.length > maxPositions || serialized.length > maxStorageLength) {
    throw new Error('Saved reading positions are full. Try applying fewer new positions at a time.')
  }
  window.localStorage.setItem(storageKey, serialized)
  return updates.length
}

export function saveReaderPosition(id: string, index: number, sourceKey: string, top: number, anchor?: ReaderAnchor) {
  const scrollTop = Math.max(0, Math.min(maxScrollTop, Math.round(top)))
  const position = { id, index, sourceKey, scrollTop, anchor }
  if (!validPosition(position)) return
  try {
    const positions = loadPositions().filter(saved => saved.id !== id)
      .slice(0, maxPositions - 1)
      .map(({ id, index, sourceKey, scrollTop, anchor }) => ({ id, index, sourceKey, scrollTop, anchor }))
    window.localStorage.setItem(storageKey, JSON.stringify([position, ...positions]))
  } catch {
    // Reading remains available when workspace storage is unavailable.
  }
}
