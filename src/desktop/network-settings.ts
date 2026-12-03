import { randomUUID } from 'node:crypto'
import { constants } from 'node:fs'
import { lstat, mkdir, open, rename, unlink } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { ProxyConfig, Session } from 'electron'
import type { BookDetails } from '../shared/contracts.js'
import type { MetadataLookupRequest } from '../shared/metadata-lookup.js'
import { parseNetworkProxy, type NetworkProxy } from '../shared/network-proxy.js'
import { findBookCovers } from './cover-download.js'
import { createOpenLibraryLookup } from './open-library.js'
import { createHardcoverOAuth } from './plugins/hardcover-oauth.js'
import { createIncludedPlugins } from './plugins/registry.js'

const settingsFile = 'network-proxy.json'
const settingsLimit = 4096
const defaultProxy: NetworkProxy = { mode: 'system' }
const busy = 'Wait for the current network action to finish.'
const unavailable = 'Passalibre networking is unavailable. Check and save your proxy settings.'

async function readProxy(file: string): Promise<NetworkProxy> {
  const initial = await lstat(file, { bigint: true }).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== 'ENOENT') throw error
  })
  if (!initial) return defaultProxy
  if (!initial.isFile()) throw new Error('Invalid proxy settings file.')
  const input = await open(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0))
  try {
    const fileInfo = await input.stat({ bigint: true })
    if (!fileInfo.isFile() || fileInfo.dev !== initial.dev || fileInfo.ino !== initial.ino || fileInfo.size > BigInt(settingsLimit)) {
      throw new Error('Invalid proxy settings file.')
    }
    const bytes = Buffer.alloc(settingsLimit + 1)
    let size = 0
    while (size < bytes.length) {
      const { bytesRead } = await input.read(bytes, size, bytes.length - size, size)
      if (!bytesRead) break
      size += bytesRead
    }
    if (size > settingsLimit) throw new Error('Invalid proxy settings file.')
    const settings = new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, size))
    return parseNetworkProxy(JSON.parse(settings))
  } finally {
    await input.close()
  }
}

async function writeProxy(file: string, proxy: NetworkProxy) {
  const directory = dirname(file)
  await mkdir(directory, { recursive: true })
  const staged = join(directory, `.network-proxy-${randomUUID()}.tmp`)
  const output = await open(staged, 'wx', 0o600)
  try {
    try {
      await output.writeFile(JSON.stringify(proxy) + '\n', 'utf8')
      await output.sync()
    } finally {
      await output.close()
    }
    await rename(staged, file)
  } finally {
    await unlink(staged).catch(() => {})
  }
}

function proxyConfig(proxy: NetworkProxy): ProxyConfig {
  return proxy.mode === 'custom'
    ? { mode: 'fixed_servers', proxyRules: proxy.url, proxyBypassRules: '<-loopback>' }
    : { mode: proxy.mode }
}

type SessionProxy = Pick<Session, 'setProxy' | 'closeAllConnections'>
type AppProxyTargets = {
  sessions?: SessionProxy[]
  setRuntimeProxy?: (config: ProxyConfig) => Promise<void>
  hardcoverOAuth?: {
    clientId: string
    openExternal: (url: string) => Promise<void>
    useCustomCallback: () => boolean
  }
  fetchCoverRedirect?: (url: URL, init?: RequestInit) => Promise<Response>
}

export function createMetadataNetwork(profile: string, metadataSession: Pick<Session, 'setProxy' | 'closeAllConnections' | 'fetch'>,
  now = () => performance.now(), targets: AppProxyTargets = {}) {
  const file = join(profile, settingsFile)
  let current = defaultProxy
  let configured = false
  let active = false
  const request = (url: URL | RequestInfo, init?: RequestInit) => metadataSession.fetch(String(url), {
    ...init,
    cache: 'no-store',
    referrerPolicy: 'no-referrer',
    bypassCustomProtocolHandlers: true,
  })
  const lookup = createOpenLibraryLookup(request, now)
  const plugins = createIncludedPlugins(request)
  const oauth = targets.hardcoverOAuth
  const hardcover = oauth && createHardcoverOAuth({ ...oauth, fetcher: request })

  async function apply(proxy: NetworkProxy) {
    const config = proxyConfig(proxy)
    const sessions = [metadataSession, ...targets.sessions ?? []]
    const applied = await Promise.allSettled([
      ...sessions.map(async target => {
        await target.setProxy(config)
        await target.closeAllConnections()
      }),
      targets.setRuntimeProxy?.(config),
    ])
    if (applied.some(result => result.status === 'rejected')) throw new Error(unavailable)
    lookup.clearCache()
  }

  const ready = (async () => {
    try {
      current = await readProxy(file)
      await apply(current)
      configured = true
    } catch {
      // A configured proxy that cannot be read or applied must not silently send traffic via another route.
    }
  })()

  async function run<T>(operation: () => Promise<T>) {
    await ready
    if (active) throw new Error(busy)
    active = true
    try {
      return await operation()
    } finally {
      active = false
    }
  }

  return {
    ready,
    isConfigured: () => configured,
    async getNetworkProxy() {
      await ready
      return { ...current }
    },

    setNetworkProxy(value: unknown) {
      const next = parseNetworkProxy(value)
      return run(async () => {
        const previouslyConfigured = configured
        if (configured && next.mode === current.mode &&
            (next.mode !== 'custom' || (current.mode === 'custom' && current.url === next.url))) return { ...current }

        configured = false
        try {
          await apply(next)
          await writeProxy(file, next)
          current = next
          configured = true
          return { ...current }
        } catch {
          if (previouslyConfigured) {
            try {
              await apply(current)
              configured = true
            } catch {
              // Keep requests unavailable until the user can successfully apply a proxy setting.
            }
          }
          throw new Error('Could not save the proxy settings.')
        }
      })
    },

    isMetadataPluginConnected: plugins.connected,
    isMetadataPluginBrowserSignInAvailable: (id: unknown) => id === 'hardcover' && Boolean(hardcover),
    connectMetadataPluginWithBrowser(id: unknown) {
      if (id !== 'hardcover' || !oauth || !hardcover) throw new Error('Browser sign-in is unavailable for this plugin.')
      return run(async () => {
        if (!configured) throw new Error(unavailable)
        await plugins.connectWithBrowser(id, () => hardcover.signIn(oauth.useCustomCallback()))
      })
    },
    cancelMetadataPluginSignIn(id: unknown) {
      if (id === 'hardcover') hardcover?.cancel()
    },
    acceptHardcoverCallback: (url: string) => hardcover?.acceptDeepLink(url) ?? false,
    connectMetadataPlugin(id: unknown, token: unknown) {
      return run(async () => {
        if (!configured) throw new Error(unavailable)
        await plugins.connect(id, token)
      })
    },
    disconnectMetadataPlugin(id: unknown) {
      return run(async () => plugins.disconnect(id))
    },
    lookupPluginMetadata(id: unknown, request: MetadataLookupRequest) {
      return run(async () => {
        if (!configured) throw new Error(unavailable)
        return plugins.lookup(id, request)
      })
    },

    lookupBookMetadata(request: MetadataLookupRequest) {
      return run(async () => {
        if (!configured) throw new Error(unavailable)
        return lookup(request)
      })
    },

    loadMetadataMatch(id: string) {
      return run(async () => {
        if (!configured) throw new Error(unavailable)
        return lookup.loadMatch(id)
      })
    },

    findBookCovers(book: Pick<BookDetails, 'title' | 'authors' | 'additional'>) {
      return run(async () => {
        if (!configured) throw new Error(unavailable)
        return findBookCovers((url, init) => init?.redirect === 'manual' && targets.fetchCoverRedirect
          ? targets.fetchCoverRedirect(url, init) : request(url, init), book)
      })
    },

    testMetadataConnection() {
      return run(async () => {
        if (!configured) throw new Error(unavailable)
        return lookup.testConnection()
      })
    },
  }
}
