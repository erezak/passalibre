import type { OfficialPluginId, OfficialThemePluginId } from '../shared/official-plugins.js'

export function officialPluginRelease(id: OfficialPluginId) {
  if (id === 'booklane') return 'v0.1.6'
  if (id === 'onedrive') return 'onedrive-v5'
  if (id === 'hardcover') return 'hardcover-v13'
  if (id === 'google-books') return 'v0.1.2'
  return id === 'lamp-lit-library' ? 'v0.1.0-preview.6' : 'v0.1.0-preview.5'
}
export const officialPluginFormat = 'passalibre-official-plugin'
export const maxOfficialPluginBytes = 1024 * 1024

export const officialPluginModules = {
  onedrive: ['onedrive-plugin.js', 'onedrive-credentials.js', 'onedrive-oauth.js', 'onedrive-graph.js',
    'onedrive-calibre.js', 'onedrive-migration.js', 'onedrive-job-store.js'],
  'google-books': ['google-books.js'],
  hardcover: ['hardcover.js', 'hardcover-oauth.js', 'hardcover-credentials.js', 'hardcover-background.js'],
  'android-folder-sync': ['android-folder-sync.js', 'folder-sync.js'],
  booklane: ['booklane-library-sync.js', 'booklane-transport.js', 'booklane-progress.js', 'booklane-discovery.js'],
} satisfies Record<Exclude<OfficialPluginId, OfficialThemePluginId>, readonly string[]>

export const officialPluginRuntimes: Partial<Record<OfficialPluginId, { desktop?: string; renderer: string }>> = {
  booklane: { renderer: 'ui.js' },
  hardcover: { desktop: 'hardcover-background.js', renderer: 'ui.js' },
  onedrive: { desktop: 'onedrive-plugin.js', renderer: 'ui.js' },
}

export const officialThemeFiles: Record<OfficialThemePluginId, readonly string[]> = {
  'copper-paper': ['manifest.json'],
  'lamp-lit-library': ['manifest.json', 'lamp-lit.css', 'paper.png'],
}

interface OfficialPluginPin {
  bytes: number
  sha256: string
}

// Recognize this published package only to preserve local preferences on replacement.
export const previousOfficialPluginPins: Partial<Record<OfficialPluginId, (OfficialPluginPin & { version: string })[]>> = {
  booklane: [
    { version: 'v0.1.5', bytes: 75060, sha256: '8d31d3779e694336d1f4ea6ef7fb8468e704da2e51c92f7380bf5abc1f89924c' },
    { version: 'v0.1.4', bytes: 72144, sha256: 'a5150f8aada8edb13974c7699350e5f61d65cb702a45f31d07fe82c5934a5650' },
    { version: 'v0.1.0-preview.5', bytes: 42286, sha256: '2c78eed0b40cd1e76298f34a73a5c03aecf89e8906b9dd87c6c325fc72784418' },
  ],
  onedrive: [
    { version: 'onedrive-v4', bytes: 89941, sha256: '15cda8066519538512dce0b8432d6766553285c95bfd8ecaaf4f6734e5ad3f19' },
    { version: 'onedrive-v3', bytes: 89988, sha256: '52f4ad1560d762a2e14b6376ed82998c7a10739a94c781c81993fc8f41b3cdfb' },
    {
      version: 'onedrive-v2',
      bytes: 88127,
      sha256: 'ecb016743e126f81ba202f7b5e4001675971fb16c9fe71a3fbe3a63691fdd654',
    },
    {
      version: 'onedrive-v1',
      bytes: 65670,
      sha256: '9b1d7838f474c7cc64dd66af8bae41c18a84d9ee13120e7c61d80605f8f0111c',
    },
  ],
  hardcover: [
    { version: 'hardcover-v12', bytes: 79962, sha256: '1bc63e471fc24d95380a2f30f0783817eac9cc954ad5ba7dfc5fcea23ec0ef0b' },
    { version: 'hardcover-v11', bytes: 76755, sha256: '1b1f70cf377e7c716631b78d453f36d1f7e63c1bcd18105e5a84fc3d476b53cb' },
    { version: 'hardcover-v10', bytes: 76692, sha256: '32056354b12d8d1c4e1db0ebfbbfcba213f1ade79cef5f7dbeb8c84879ad1022' },
    { version: 'hardcover-v9', bytes: 76226, sha256: 'a2c6c13c2188712bdbbc1f98c9e42cac2087345e6d672ae25c94ba4105183c0f' },
    { version: 'hardcover-v8', bytes: 76252, sha256: '684fa601e84294c1af9e818df6375427bb0270be2796f033e4fdf58b424754b6' },
    { version: 'hardcover-v7', bytes: 74778, sha256: 'f6aca4b1122c32d1b2528df93a3d14a59ab868d337b26c5f2e0495b0dd10bcf8' },
    { version: 'hardcover-v6', bytes: 71949, sha256: '8cfebd7b9fa20f683139e88ec445cd74d6647f0c4966982646cdb25059760e81' },
    { version: 'hardcover-v5', bytes: 71224, sha256: '0c0879539d16a977ddadf31b1b92f339e581337ecb08c2424d04e8fdd151365c' },
    { version: 'hardcover-v4', bytes: 70026, sha256: '6f67439fd6cce87f922cc48047f7575932076a9c7a746dd093857f455bc1673c' },
    { version: 'hardcover-v3', bytes: 66571, sha256: 'b7bf74bc5f819400be93b11b073685e079a091231a5684ec4441ff0d88e2fdc6' },
    { version: 'hardcover-v2', bytes: 39968, sha256: 'f6a4115a0d5a55b632b6d26865cd2492cd3bc2609678b3f83176f6b485a37f9e' },
    {
      version: 'v0.1.0-preview.7',
      bytes: 39909,
      sha256: 'ffd8956a92cdcd7266eeb8e0078759f07b67c4bc3a77b2e7238cb122ec9d7ed9',
    },
    {
      version: 'v0.1.0-preview.5',
      bytes: 30436,
      sha256: '5eb11163687a0006090a4bd4fa2400fc52512bac0e70b58620b007a91d085160',
    },
  ],
  'lamp-lit-library': [{
    version: 'v0.1.0-preview.5',
    bytes: 1973,
    sha256: 'd7bebf030320b1a06fcae95d1df94e1dc387f8b164712263bd86f600faf0a692',
  }],
}

// The plugin packaging step injects the release pins into this compiled module.
export const officialPluginPins: Partial<Record<OfficialPluginId, OfficialPluginPin>> = {}
