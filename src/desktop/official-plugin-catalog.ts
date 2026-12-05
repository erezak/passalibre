import type { OfficialPluginId } from '../shared/official-plugins.js'

export const officialPluginRelease = 'v0.1.0-preview.4'
export const officialPluginFormat = 'passalibre-official-plugin'
export const maxOfficialPluginBytes = 1024 * 1024

export const officialPluginModules: Record<OfficialPluginId, readonly string[]> = {
  hardcover: ['hardcover.js', 'hardcover-oauth.js', 'hardcover-credentials.js'],
  'android-folder-sync': ['android-folder-sync.js', 'folder-sync.js'],
  booklane: ['booklane-library-sync.js', 'booklane-transport.js', 'booklane-progress.js', 'booklane-discovery.js'],
}

interface OfficialPluginPin {
  bytes: number
  sha256: string
}

// The plugin packaging step injects the release pins into this compiled module.
export const officialPluginPins: Partial<Record<OfficialPluginId, OfficialPluginPin>> = {}
