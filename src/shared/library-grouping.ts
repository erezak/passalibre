import type { OfficialPluginId } from './official-plugins.js'
import { isOfficialPluginId } from './official-plugins.js'

export const libraryGroups = {
  series: 'Series',
  'reading-status': 'Read status',
  author: 'Primary author',
} as const

export type BuiltInLibraryGroup = keyof typeof libraryGroups
export type CommunityPluginId = `community:${string}`
export type LibraryGroup = BuiltInLibraryGroup | `plugin:${OfficialPluginId | CommunityPluginId}`
export type PluginGrouping = { label: string } & ({ field: string } | { identifier: string })
export type CatalogGroup = BuiltInLibraryGroup | { identifier: string } | { pluginId: string; field: string }

export const pluginFieldPattern = /^[a-z][a-z0-9_-]{0,31}$/

export function isCommunityPluginId(value: unknown): value is CommunityPluginId {
  return typeof value === 'string' && /^community:[0-9a-f]{64}:[a-z0-9][a-z0-9.-]{0,63}$/.test(value)
}

export function parsePluginGrouping(value: unknown): PluginGrouping {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid plugin grouping contribution.')
  const { label, field, identifier } = value as Record<string, unknown>
  if (typeof label !== 'string' || !label.trim() || label.length > 80 || /[\p{C}\p{Zl}\p{Zp}]/u.test(label)) {
    throw new Error('Invalid plugin grouping label.')
  }
  if (typeof field === 'string' && pluginFieldPattern.test(field) && identifier === undefined) return { label, field }
  if (typeof identifier === 'string' && pluginFieldPattern.test(identifier) && field === undefined) return { label, identifier }
  throw new Error('Invalid plugin grouping field.')
}

export function isBuiltInLibraryGroup(value: unknown): value is BuiltInLibraryGroup {
  return typeof value === 'string' && Object.hasOwn(libraryGroups, value)
}

export function groupingPlugin(value: string) {
  const id = value.startsWith('plugin:') ? value.slice(7) : undefined
  return isOfficialPluginId(id) || isCommunityPluginId(id) ? id : undefined
}

export function isLibraryGroup(value: unknown): value is LibraryGroup {
  return isBuiltInLibraryGroup(value) || typeof value === 'string' && groupingPlugin(value) !== undefined
}

export function restoreLibraryGroup(value: unknown, legacySeries: unknown) {
  return isLibraryGroup(value) ? value : legacySeries === true ? 'series' : undefined
}
