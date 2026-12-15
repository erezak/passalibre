import type { OfficialPluginId } from './official-plugins.js'
import { isOfficialPluginId } from './official-plugins.js'

export const libraryGroups = {
  series: 'Series',
  'reading-status': 'Read status',
  author: 'Primary author',
} as const

export type BuiltInLibraryGroup = keyof typeof libraryGroups
export type LibraryGroup = BuiltInLibraryGroup | `plugin:${OfficialPluginId}`
export type CatalogGroup = BuiltInLibraryGroup | { identifier: string }

export function isBuiltInLibraryGroup(value: unknown): value is BuiltInLibraryGroup {
  return typeof value === 'string' && Object.hasOwn(libraryGroups, value)
}

export function groupingPlugin(value: string) {
  const id = value.startsWith('plugin:') ? value.slice(7) : undefined
  return isOfficialPluginId(id) ? id : undefined
}

export function isLibraryGroup(value: unknown): value is LibraryGroup {
  return isBuiltInLibraryGroup(value) || typeof value === 'string' && groupingPlugin(value) !== undefined
}

export function restoreLibraryGroup(value: unknown, legacySeries: unknown) {
  return isLibraryGroup(value) ? value : legacySeries === true ? 'series' : undefined
}
