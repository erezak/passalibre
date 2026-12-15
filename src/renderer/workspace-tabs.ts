import { restoreLibraryGroup, type LibraryGroup } from '../shared/library-grouping'
import { defaultBookSort, isBookSort, parseBookFilters, type BookFilters, type BookSort } from '../shared/contracts'

export type LibraryView = 'covers' | 'list'

export interface LibraryTab {
  id: number
  name: string
  query: string
  selected?: string
  view?: LibraryView
  groupBy?: LibraryGroup
  sort?: BookSort
  filters?: BookFilters
}

export interface TabSession {
  tabs: LibraryTab[]
  active: number
  closed: LibraryTab[]
  nextId: number
}

const storageKey = 'passalibre.workspace-tabs.v1'
const maxTabs = 20
const maxClosed = 10

function newTab(id: number, name: string): LibraryTab {
  return { id, name, query: '' }
}

type SavedTab = Omit<LibraryTab, 'view' | 'sort' | 'filters' | 'groupBy'> & { view?: unknown; sort?: unknown; filters?: unknown; groupBy?: unknown; groupBySeries?: unknown }

function validTab(value: unknown): value is SavedTab {
  if (!value || typeof value !== 'object') return false
  const tab = value as SavedTab
  return Number.isSafeInteger(tab.id) && tab.id >= 0 &&
    typeof tab.name === 'string' && tab.name.trim().length > 0 && tab.name.length <= 48 &&
    typeof tab.query === 'string' && tab.query.length <= 256 &&
    (tab.selected === undefined || typeof tab.selected === 'string' && tab.selected.length <= 64)
}

function restoreTabOptions({ view, sort, filters, groupBy, groupBySeries, ...tab }: SavedTab): LibraryTab {
  const grouping = restoreLibraryGroup(groupBy, groupBySeries)
  const restored = { ...tab, view: view === 'list' ? 'list' as const : 'covers' as const,
    ...(grouping && { groupBy: grouping }),
    sort: isBookSort(sort) && sort !== 'series' ? sort : defaultBookSort }
  try {
    return { ...restored, filters: filters === undefined ? undefined : parseBookFilters(filters) }
  } catch {
    return restored
  }
}

export function loadTabSession(): { session: TabSession; scroll: Record<number, number> } {
  const initial = { session: { tabs: [newTab(0, 'All Books')], active: 0, closed: [], nextId: 1 }, scroll: {} }
  try {
    const saved = JSON.parse(window.localStorage.getItem(storageKey) ?? 'null')
    if (!saved || !Array.isArray(saved.tabs) || !Array.isArray(saved.closed)) return initial
    const ids = new Set<number>()
    function uniqueTab(value: unknown): value is SavedTab {
      if (!validTab(value) || ids.has(value.id)) return false
      ids.add(value.id)
      return true
    }
    const tabs = (saved.tabs as unknown[]).filter(uniqueTab).filter(tab => tab.id !== 0).slice(0, maxTabs - 1).map(restoreTabOptions)
    const home = (saved.tabs as unknown[]).find((tab): tab is SavedTab => validTab(tab) && tab.id === 0)
    tabs.unshift({ ...(home ? restoreTabOptions(home) : initial.session.tabs[0]), id: 0, name: 'All Books' })
    const closed = (saved.closed as unknown[]).filter(uniqueTab).filter(tab => tab.id !== 0).slice(0, maxClosed).map(restoreTabOptions)
    const active = tabs.some(tab => tab.id === saved.active) ? saved.active as number : 0
    const nextId = Math.max(0, ...tabs.map(tab => tab.id), ...closed.map(tab => tab.id)) + 1
    if (!Number.isSafeInteger(nextId)) return initial
    const scroll: Record<number, number> = {}
    for (const { id } of [...tabs, ...closed]) {
      const top = saved.scroll?.[id]
      if (Number.isFinite(top) && top > 0) scroll[id] = top
    }
    return { session: { tabs, active, closed, nextId }, scroll }
  } catch {
    return initial
  }
}

export function saveTabSession(session: TabSession, scroll: Record<number, number>) {
  try {
    const positions = Object.fromEntries([...session.tabs, ...session.closed].map(({ id }) => [id, scroll[id] ?? 0]))
    window.localStorage.setItem(storageKey, JSON.stringify({ ...session, scroll: positions }))
  } catch {
    // Tabs are still available when workspace storage is unavailable.
  }
}

export function hasTabSpace(session: TabSession) {
  return session.tabs.length < maxTabs
}

export function addTab(session: TabSession, source?: Omit<LibraryTab, 'id'>): TabSession {
  if (!hasTabSpace(session)) return session
  const id = session.nextId
  const tab = source ? { ...source, id } : newTab(id, `Library ${id}`)
  return { ...session, tabs: [...session.tabs, tab], active: id, nextId: id + 1 }
}

export function closeTab(session: TabSession, id: number): TabSession {
  const index = session.tabs.findIndex(tab => tab.id === id)
  if (index < 1) return session
  const tabs = session.tabs.filter(tab => tab.id !== id)
  const active = session.active === id ? tabs[Math.min(index, tabs.length - 1)].id : session.active
  return { ...session, tabs, active, closed: [session.tabs[index], ...session.closed].slice(0, maxClosed) }
}

export function restoreTab(session: TabSession): TabSession {
  const [tab, ...closed] = session.closed
  if (!tab || !hasTabSpace(session)) return session
  return { ...session, tabs: [...session.tabs, tab], active: tab.id, closed }
}

export function moveTab(session: TabSession, direction: 1 | -1): TabSession {
  const index = session.tabs.findIndex(tab => tab.id === session.active)
  const to = index + direction
  if (index < 1 || to < 1 || to >= session.tabs.length) return session
  const tabs = [...session.tabs]
  tabs[index] = session.tabs[to]
  tabs[to] = session.tabs[index]
  return { ...session, tabs }
}
