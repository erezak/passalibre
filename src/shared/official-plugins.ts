export const officialPlugins = [
  { id: 'hardcover', name: 'Hardcover' },
  { id: 'android-folder-sync', name: 'Android Folder Sync' },
  { id: 'booklane', name: 'Booklane' },
] as const

export type OfficialPluginId = typeof officialPlugins[number]['id']

export interface OfficialPluginStatus {
  id: OfficialPluginId
  installed: boolean
  enabled: boolean
  version?: string
}

export function isOfficialPluginId(value: unknown): value is OfficialPluginId {
  return officialPlugins.some(plugin => plugin.id === value)
}
