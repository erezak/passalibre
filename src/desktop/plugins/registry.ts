import { parsePluginToken, type MetadataPluginId } from '../../shared/included-plugins.js'
import type { MetadataLookupRequest, MetadataMatch } from '../../shared/metadata-lookup.js'
import { createHardcoverPlugin } from './hardcover.js'

type MetadataPlugin = {
  lookup(request: MetadataLookupRequest, token: string): Promise<MetadataMatch[]>
  testConnection(token: string): Promise<void>
}

export function createIncludedPlugins(fetcher: typeof fetch) {
  // Only code shipped with the app can register a metadata plugin.
  const plugins: ReadonlyMap<unknown, MetadataPlugin> = new Map<MetadataPluginId, MetadataPlugin>([
    ['hardcover', createHardcoverPlugin(fetcher)],
  ])
  const credentials = new Map<MetadataPlugin, () => Promise<string>>()

  function get(id: unknown) {
    const plugin = plugins.get(id)
    if (!plugin) throw new Error('Unknown included plugin.')
    return plugin
  }

  return {
    connected(id: unknown) {
      return credentials.has(get(id))
    },
    async connect(id: unknown, value: unknown) {
      const plugin = get(id)
      const token = parsePluginToken(value)
      await plugin.testConnection(token)
      credentials.set(plugin, async () => token)
    },
    async connectWithBrowser(id: unknown, signIn: () => Promise<() => Promise<string>>) {
      const plugin = get(id)
      const accessToken = await signIn()
      credentials.set(plugin, accessToken)
    },
    disconnect(id: unknown) {
      credentials.delete(get(id))
    },
    async lookup(id: unknown, request: MetadataLookupRequest) {
      const plugin = get(id)
      const accessToken = credentials.get(plugin)
      if (!accessToken) throw new Error('Connect the plugin in Settings before searching.')
      return plugin.lookup(request, await accessToken())
    },
  }
}
