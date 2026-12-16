import { restoreLibraryGroup } from '../shared/library-grouping'
import { isBookSort, maxBookQueryLength, parseBookFilters } from '../shared/contracts'
import type { LibraryTab } from './workspace-tabs'

export type SavedLibraryView = Pick<LibraryTab, 'name' | 'query' | 'filters' | 'groupBy'> & Required<Pick<LibraryTab, 'view' | 'sort'>>
export const maxSavedViewName = 48
export const maxSavedViews = 20
const storageKey = 'passalibre.saved-library-views.v1'

export function savedViewNameKey(name: string) {
  return name.normalize('NFKC').toLowerCase()
}

export function loadSavedViews(): SavedLibraryView[] {
  try {
    const records: unknown = JSON.parse(window.localStorage.getItem(storageKey) ?? 'null')
    if (!Array.isArray(records)) return []
    const views: SavedLibraryView[] = []
    const names = new Set<string>()
    for (const record of records) {
      if (!record || typeof record.name !== 'string' || record.name.length > maxSavedViewName ||
        typeof record.query !== 'string' || record.query.length > maxBookQueryLength ||
        !isBookSort(record.sort) || record.sort === 'series' || (record.view !== 'covers' && record.view !== 'list')) continue
      const name = record.name.trim()
      const key = savedViewNameKey(name)
      if (!name || names.has(key)) continue
      try {
        const filters = parseBookFilters(record.filters)
        const groupBy = restoreLibraryGroup(record.groupBy, record.groupBySeries)
        views.push({ name, query: record.query, filters: Object.keys(filters).length ? filters : undefined,
          view: record.view, sort: record.sort, ...(groupBy && { groupBy }) })
        names.add(key)
      } catch {
        continue
      }
      if (views.length === maxSavedViews) break
    }
    return views
  } catch {
    return []
  }
}

export function saveSavedViews(views: SavedLibraryView[]) {
  window.localStorage.setItem(storageKey, JSON.stringify(views))
}
