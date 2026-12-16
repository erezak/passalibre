import { randomUUID } from 'node:crypto'
import { constants } from 'node:fs'
import { lstat, mkdir, open, rename, unlink } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { ProxyConfig, Session } from 'electron'
import type { BookDetails } from '../shared/contracts.js'
import type { MetadataLookupRequest } from '../shared/metadata-lookup.js'
import { parseNetworkProxy, type NetworkProxy } from '../shared/network-proxy.js'
import type { CoverProviderFactory, CoverProviderRegistration } from '../shared/cover-download.js'
import { findBookCovers } from './cover-download.js'
import { createOpenLibraryLookup } from './open-library.js'
import type { createHardcoverOAuth } from './plugins/hardcover-oauth.js'
import type { createHardcoverCoverProvider, createHardcoverPlugin } from './plugins/hardcover.js'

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
  hardcover?: (fetcher: typeof fetch) => Promise<{
    oauth: ReturnType<typeof createHardcoverOAuth>
    lookup: ReturnType<typeof createHardcoverPlugin>
    covers: ReturnType<typeof createHardcoverCoverProvider>
    checkStorage?: () => Promise<void>
    useCustomCallback: () => boolean
  }>
  fetchCoverRedirect?: (url: URL, init?: RequestInit) => Promise<Response>
}

export function createMetadataNetwork(profile: string, metadataSession: Pick<Session, 'setProxy' | 'closeAllConnections' | 'fetch'>,
  now = () => performance.now(), targets: AppProxyTargets = {}) {
  const file = join(profile, settingsFile)
  let current = defaultProxy
  let configured = false
  let active = false
  let signInAttempt: AbortController | undefined
  const request = (url: URL | RequestInfo, init?: RequestInit) => metadataSession.fetch(String(url), {
    ...init,
    cache: 'no-store',
    referrerPolicy: 'no-referrer',
    bypassCustomProtocolHandlers: true,
  })
  const lookup = createOpenLibraryLookup(request, now)
  type Hardcover = Awaited<ReturnType<NonNullable<AppProxyTargets['hardcover']>>>
  let hardcover: Hardcover | undefined
  async function getHardcover() {
    if (!targets.hardcover) throw new Error('Install and enable Hardcover in Settings.')
    return hardcover ??= await targets.hardcover(request)
  }

  async function getReadingToken() {
    const connection = await getHardcover()
    const credential = await connection.oauth.getReadingStatusCredential()
    if (!credential) throw new Error('Authorize reading status sync in Hardcover settings first.')
    return credential()
  }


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

    async isMetadataPluginConnected(id: unknown) {
      if (id !== 'hardcover') return false
      return run(async () => Boolean(await (await getHardcover()).oauth.getCredential()))
    },
    connectMetadataPluginWithBrowser(id: unknown, authorizeReading = false) {
      if (id !== 'hardcover') throw new Error('Browser sign-in is unavailable for this plugin.')
      return run(async () => {
        if (!configured) throw new Error(unavailable)
        const attempt = new AbortController()
        signInAttempt = attempt
        try {
          const plugin = await getHardcover()
          if (attempt.signal.aborted) throw new Error('Hardcover sign-in was cancelled.')
          await plugin.checkStorage?.()
          if (attempt.signal.aborted) throw new Error('Hardcover sign-in was cancelled.')
          await plugin.oauth.signIn(plugin.useCustomCallback(), authorizeReading)
        } finally {
          signInAttempt = undefined
        }
      })
    },
    isHardcoverReadingAuthorized() {
      return run(async () => Boolean(await (await getHardcover()).oauth.getReadingStatusCredential()))
    },
    hardcoverReadingService() {
      return run(async () => {
        if (!configured) throw new Error(unavailable)
        const service = (await getHardcover()).lookup.readingService(getReadingToken)
        return {
          preview: (book: Parameters<typeof service.preview>[0]) => run(async () => {
            if (!configured) throw new Error(unavailable)
            const review = await service.preview(book)
            return { ...review, apply: (direction: Parameters<typeof review.apply>[0]) => run(async () => {
              if (!configured) throw new Error(unavailable)
              return review.apply(direction)
            }) }
          }),
        }
      })
    },

    hardcoverLibraryService() {
      return run(async () => {
        if (!configured) throw new Error(unavailable)
        const service = (await getHardcover()).lookup.libraryService(getReadingToken)
        const invoke = <Args extends unknown[], Result>(operation: (...args: Args) => Promise<Result>) =>
          (...args: Args) => run(async () => {
            if (!configured) throw new Error(unavailable)
            return operation(...args)
          })
        return {
          list: invoke(service.list),
          candidates: invoke(service.candidates),
          put: invoke(service.put),
        }
      })
    },

    cancelMetadataPluginSignIn(id: unknown) {
      if (id !== 'hardcover') return
      signInAttempt?.abort()
      hardcover?.oauth.cancel()
    },
    acceptHardcoverCallback: (url: string) => hardcover?.oauth.acceptDeepLink(url) ?? false,
    resetHardcover() { hardcover = undefined },
    disconnectMetadataPlugin(id: unknown) {
      if (id !== 'hardcover') throw new Error('Browser sign-in is unavailable for this plugin.')
      return run(async () => (await getHardcover()).oauth.disconnect())
    },
    lookupPluginMetadata(id: unknown, request: MetadataLookupRequest) {
      return run(async () => {
        if (!configured) throw new Error(unavailable)
        if (id !== 'hardcover') throw new Error('Unknown metadata plugin.')
        const plugin = await getHardcover()
        const accessToken = await plugin.oauth.getCredential()
        if (!accessToken) throw new Error('Sign in to Hardcover in Settings before searching.')
        return plugin.lookup.lookup(request, await accessToken())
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

    hardcoverCoverProvider: (async () => (await getHardcover()).covers) satisfies CoverProviderFactory,

    findBookCovers(book: Pick<BookDetails, 'title' | 'authors' | 'additional'>, providers: CoverProviderRegistration[] = []) {
      return run(async () => {
        if (!configured) throw new Error(unavailable)
        return findBookCovers((url, init) => init?.redirect === 'manual' && targets.fetchCoverRedirect
          ? targets.fetchCoverRedirect(url, init) : request(url, init), book, providers)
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
