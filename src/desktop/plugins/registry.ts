import type { MetadataPluginId } from '../../shared/included-plugins.js'
import type { MetadataLookupRequest } from '../../shared/metadata-lookup.js'
import { createHardcoverPlugin } from './hardcover.js'

export function createIncludedPlugins(fetcher: typeof fetch) {
  // Only code shipped with the app can register a metadata plugin.
  const plugins: ReadonlyMap<unknown, ReturnType<typeof createHardcoverPlugin>> = new Map<MetadataPluginId, ReturnType<typeof createHardcoverPlugin>>([
    ['hardcover', createHardcoverPlugin(fetcher)],
  ])
  return {
    lookup(id: unknown, request: MetadataLookupRequest, token: string) {
      const plugin = plugins.get(id)
      if (!plugin) throw new Error('Unknown included plugin.')
      return plugin.lookup(request, token)
    },
  }
}
