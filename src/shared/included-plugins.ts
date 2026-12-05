export const includedMetadataPlugins = [{ id: 'hardcover', name: 'Hardcover' }] as const

export type MetadataPluginId = typeof includedMetadataPlugins[number]['id']

export const hardcoverOAuthScheme = 'dev.booklane.passalibre'
