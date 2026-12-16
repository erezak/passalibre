import type { PluginGrouping } from './library-grouping.js'

export const officialPlugins = [
  { id: 'hardcover', name: 'Hardcover' },
  { id: 'google-books', name: 'Google Books' },
  { id: 'android-folder-sync', name: 'Android Folder Sync' },
  { id: 'booklane', name: 'Booklane' },
  { id: 'onedrive', name: 'OneDrive' },
  { id: 'copper-paper', name: 'Copper & Paper' },
  { id: 'lamp-lit-library', name: 'Lamp-lit Library' },
] as const

export type OfficialPluginId = typeof officialPlugins[number]['id']

export const officialThemeManifests = {
  'copper-paper': 'examples.copper',
  'lamp-lit-library': 'examples.lamp-lit',
} as const

export type OfficialThemePluginId = keyof typeof officialThemeManifests

export function isOfficialThemePluginId(id: OfficialPluginId): id is OfficialThemePluginId {
  return Object.hasOwn(officialThemeManifests, id)
}

export interface OfficialPluginStatus {
  id: OfficialPluginId
  installed: boolean
  enabled: boolean
  version?: string
  updateAvailable?: boolean
  groupBy?: PluginGrouping
  view?: { actionLabel: string; description: string }
}

export function isOfficialPluginId(value: unknown): value is OfficialPluginId {
  return officialPlugins.some(plugin => plugin.id === value)
}
