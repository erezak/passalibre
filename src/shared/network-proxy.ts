type ProxyMode = 'system' | 'direct' | 'custom'
export type NetworkProxy = { mode: Exclude<ProxyMode, 'custom'> } | { mode: 'custom'; url: string }

export function parseNetworkProxy(value: unknown): NetworkProxy {
  if (!value || typeof value !== 'object') throw new Error('Choose a proxy mode.')
  const { mode, url } = value as Record<string, unknown>
  if (mode === 'system' || mode === 'direct') return { mode }
  const invalid = 'Enter a proxy address such as http://127.0.0.1:9051, without credentials or a path.'
  if (mode !== 'custom' || typeof url !== 'string' || url.length > 512) throw new Error(invalid)
  const address = url.trim()
  if (!/^(?:https?|socks5):\/\/(?:[a-z0-9.-]+|\[[a-f0-9:.]+\])(?::\d{1,5})?\/?$/i.test(address)) {
    throw new Error(invalid)
  }
  let parsed: URL
  try { parsed = new URL(address) } catch { throw new Error(invalid) }
  if (!parsed.hostname || parsed.hostname === '.' || parsed.port === '0') throw new Error(invalid)
  return { mode, url: parsed.protocol + '//' + parsed.host.toLowerCase() }
}
