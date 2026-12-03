export const includedMetadataPlugins = [{ id: 'hardcover', name: 'Hardcover' }] as const

export type MetadataPluginId = typeof includedMetadataPlugins[number]['id']

export function parsePluginToken(value: unknown) {
  if (typeof value !== 'string' || value.length > 4096) throw new Error('Enter a valid API token.')
  const token = value.trim().replace(/^Bearer +/i, '')
  if (!/^[A-Za-z0-9._~+/-]+=*$/.test(token)) throw new Error('Enter a valid API token.')
  return token
}
