import { parsePluginGrouping } from '../shared/library-grouping.js'
import { createHash, createPublicKey, randomUUID, verify } from 'node:crypto'
import { lookup } from 'node:dns/promises'
import { constants } from 'node:fs'
import { mkdir, open, rename, rm } from 'node:fs/promises'
import { request } from 'node:https'
import { BlockList, isIP } from 'node:net'
import { join } from 'node:path'
import { Worker } from 'node:worker_threads'
import type { CommunityPluginSettings, CommunityPluginStatus } from '../shared/community-plugins.js'
import { readingServiceApiVersion, type ReadingEvent } from '../shared/reading-service.js'

const packageLimit = 400_000
const pluginLimit = 12
const events = ['book-opened', 'status-changed'] as const
const fields = ['title', 'authors', 'identifiers', 'status', 'lastReadAt'] as const
type Installation = { bytes: string; enabled: boolean }
type Profile = { enabled: boolean; plugins: Installation[] }

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid community plugin data.')
  return value as Record<string, unknown>
}

function base64(value: unknown, limit: number) {
  if (typeof value !== 'string' || !value.length || value.length > Math.ceil(limit / 3) * 4) {
    throw new Error('Invalid community plugin encoding.')
  }
  const bytes = Buffer.from(value, 'base64')
  if (bytes.length > limit || bytes.toString('base64') !== value) throw new Error('Invalid community plugin encoding.')
  return bytes
}

function choices<T extends string>(value: unknown, allowed: readonly T[]): T[] {
  if (!Array.isArray(value) || !value.length || value.length > allowed.length || new Set(value).size !== value.length ||
    !value.every(choice => allowed.includes(choice))) throw new Error('Invalid community plugin permissions.')
  return value
}

function parsePackage(bytes: Buffer) {
  if (bytes.length > packageLimit) throw new Error('The community plugin package is too large.')
  const envelope = record(JSON.parse(bytes.toString('utf8')))
  const key = base64(envelope.publicKey, 64)
  const payload = base64(envelope.payload, 280_000)
  const signature = base64(envelope.signature, 64)
  const publicKey = createPublicKey({ key, type: 'spki', format: 'der' })
  if (publicKey.asymmetricKeyType !== 'ed25519' || !verify(null, payload, publicKey, signature)) {
    throw new Error('The community plugin signature could not be verified.')
  }
  const data = record(JSON.parse(payload.toString('utf8')))
  if (data.version !== 1 || typeof data.id !== 'string' || !/^[a-z0-9][a-z0-9.-]{0,63}$/.test(data.id) ||
    typeof data.name !== 'string' || !/^[^\p{C}\p{Zl}\p{Zp}]{1,80}$/u.test(data.name) ||
    typeof data.release !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9.-]{0,39}$/.test(data.release) ||
    typeof data.endpoint !== 'string' || data.endpoint.length > 512) throw new Error('Invalid community plugin manifest.')
  const endpoint = new URL(data.endpoint)
  if (endpoint.protocol !== 'https:' || endpoint.username || endpoint.password || endpoint.port || endpoint.hash ||
    endpoint.search || !endpoint.hostname.includes('.') || isIP(endpoint.hostname) ||
    !/^[a-z0-9.-]+$/.test(endpoint.hostname) || endpoint.hostname.endsWith('.')) {
    throw new Error('A community plugin needs a public HTTPS endpoint.')
  }
  const wasm = base64(data.wasm, 190_000)
  const publisher = createHash('sha256').update(publicKey.export({ type: 'spki', format: 'der' })).digest('hex')
  const status: Omit<CommunityPluginStatus, 'enabled'> = {
    id: `community:${publisher}:${data.id}`, name: data.name, version: data.release, publisher,
    endpoint: endpoint.href, events: choices(data.events, events), fields: choices(data.fields, fields),
    ...(data.groupBy !== undefined && { groupBy: parsePluginGrouping(data.groupBy) }),
    revision: createHash('sha256').update(payload).digest('hex'),
  }
  return { status, wasm }
}

async function readBounded(file: string, limit: number) {
  const handle = await open(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0))
  try {
    const stat = await handle.stat()
    if (!stat.isFile() || stat.size > limit) throw new Error('Invalid community plugin file.')
    const bytes = Buffer.alloc(stat.size + 1)
    let bytesRead = 0
    while (bytesRead < bytes.length) {
      const chunk = await handle.read(bytes, bytesRead, bytes.length - bytesRead)
      if (!chunk.bytesRead) break
      bytesRead += chunk.bytesRead
    }
    if (bytesRead !== stat.size) throw new Error('The community plugin file changed or could not be read.')
    return bytes.subarray(0, bytesRead)
  } finally {
    await handle.close()
  }
}

const special = new BlockList()
for (const [address, prefix] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16],
  ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24],
  ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 3],
] as const) special.addSubnet(address, prefix)

export async function deliverCommunityEvent(endpoint: string, body: string, signal: AbortSignal) {
  const target = new URL(endpoint)
  const addresses = await lookup(target.hostname, { family: 4, all: true })
  signal.throwIfAborted()
  const address = addresses[0]?.address
  if (!address || addresses.some(item => special.check(item.address))) throw new Error('Community endpoints must resolve to public addresses.')
  await new Promise<void>((resolve, reject) => {
    const outgoing = request(target, {
      method: 'POST', agent: false, signal, family: 4,
      lookup: (_hostname, _options, callback) => callback(null, address, 4),
      headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) },
    }, response => {
      response.destroy()
      if (response.statusCode && response.statusCode >= 200 && response.statusCode < 300) resolve()
      else reject(new Error('The community endpoint rejected the event.'))
    })
    outgoing.once('error', reject)
    outgoing.end(body)
  })
}

function runAdapter(workerFile: string, wasm: Buffer, input: Buffer, signal: AbortSignal) {
  signal.throwIfAborted()
  const worker = new Worker(workerFile, {
    workerData: { wasm, input },
    resourceLimits: { maxOldGenerationSizeMb: 24, maxYoungGenerationSizeMb: 8, stackSizeMb: 1 },
  })
  let abort: (() => void) | undefined
  let timeout: NodeJS.Timeout | undefined
  return new Promise<string | null>((resolve, reject) => {
    abort = () => reject(signal.reason)
    signal.addEventListener('abort', abort, { once: true })
    timeout = setTimeout(() => reject(new Error('The community adapter timed out.')), 1000)
    worker.once('message', resolve)
    worker.once('error', reject)
    worker.once('exit', () => reject(new Error('The community adapter stopped.')))
  }).finally(() => {
    clearTimeout(timeout)
    if (abort) signal.removeEventListener('abort', abort)
    void worker.terminate().catch(() => {})
  })
}

export function createCommunityPlugins(profile: string, send: typeof deliverCommunityEvent,
  workerFile = join(__dirname, 'community-worker.js'),
  writeField?: (pluginId: string, bookId: string, field: string, value: string | null) => Promise<void>) {
  const file = join(profile, 'community-plugins.json')
  let state: Profile = { enabled: false, plugins: [] }
  const active = new Map<string, AbortController>()
  const suspended = new Set<string>()
  const queues = new Map<string, ReadingEvent[]>()
  let paused = false

  function stop(id: string) {
    queues.delete(id)
    active.get(id)?.abort()
  }
  let pending: Promise<unknown> = Promise.resolve()
  const ready = readBounded(file, packageLimit * pluginLimit * 2).then(bytes => {
    const value = record(JSON.parse(bytes.toString('utf8')))
    if (typeof value.enabled !== 'boolean' || !Array.isArray(value.plugins) || value.plugins.length > pluginLimit) {
      throw new Error('Invalid community plugin settings.')
    }
    const ids = new Set<string>()
    const plugins = value.plugins.map((value: unknown) => {
      const item = record(value)
      const bytes = base64(item.bytes, packageLimit)
      const { status } = parsePackage(bytes)
      if (ids.has(status.id) || typeof item.enabled !== 'boolean') throw new Error('Invalid community plugin installation.')
      ids.add(status.id)
      return { bytes: bytes.toString('base64'), enabled: item.enabled }
    })
    state = { enabled: value.enabled, plugins }
  }).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== 'ENOENT') return error
  })

  function parsed(item: Installation) { return parsePackage(Buffer.from(item.bytes, 'base64')) }
  async function checkReady() {
    if (await ready) throw new Error('Could not load community plugin settings.')
  }
  function update(change: (current: Profile) => Profile) {
    const operation = pending.then(async () => {
      await checkReady()
      const next = change(state)
      await mkdir(profile, { recursive: true })
      const staged = file + '.' + randomUUID() + '.tmp'
      try {
        const handle = await open(staged, 'wx', 0o600)
        try {
          await handle.writeFile(JSON.stringify(next))
          await handle.sync()
        } finally {
          await handle.close()
        }
        await rename(staged, file)
      } finally {
        await rm(staged, { force: true }).catch(() => {})
      }
      state = next
    })
    pending = operation.catch(() => {})
    return operation
  }

  async function drain(id: string) {
    const controller = new AbortController()
    active.set(id, controller)
    try {
      while (!paused && state.enabled && !suspended.has(id) && !controller.signal.aborted) {
        const event = queues.get(id)?.shift()
        if (!event) break
        const item = state.plugins.find(item => item.enabled && parsed(item).status.id === id)
        if (!item) break
        const { status, wasm } = parsed(item)
        if (!status.events.includes(event.kind)) continue
        const input = Buffer.from(JSON.stringify({
          version: readingServiceApiVersion, kind: event.kind,
          book: Object.fromEntries(status.fields.map(field => [field, event.book[field]])),
          ...(status.fields.includes('status') && { previousStatus: event.previousStatus }),
        }))
        if (input.length > 32768) continue
        const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)])
        try {
          const output = await runAdapter(workerFile, wasm, input, signal)
          if (output !== null && !paused && !suspended.has(id) && state.enabled && state.plugins.includes(item)) {
            signal.throwIfAborted()
            const result: unknown = JSON.parse(output)
            const grouping = status.groupBy
            if (grouping && 'field' in grouping && result && typeof result === 'object' &&
                Object.hasOwn(result, 'customFields')) {
              const envelope = record(result)
              const customFields = record(envelope.customFields)
              const value = customFields[grouping.field]
              if (Object.keys(customFields).length !== 1 || (value !== null && typeof value !== 'string')) {
                throw new Error('Invalid community custom field output.')
              }
              await writeField?.(status.id, event.book.id, grouping.field, value)
              if (Object.hasOwn(envelope, 'payload')) await send(status.endpoint, JSON.stringify(envelope.payload), signal)
            } else {
              await send(status.endpoint, JSON.stringify(result), signal)
            }
          }
        } catch {
          // Delivery is best effort. Do not keep or replay a reading history.
        }
      }
    } finally {
      active.delete(id)
      if (queues.get(id)?.length && !paused && state.enabled && !suspended.has(id)) void drain(id)
    }
  }

  return {
    async list(): Promise<CommunityPluginSettings> {
      await checkReady()
      return { enabled: state.enabled, plugins: state.plugins.map(item => ({ ...parsed(item).status, enabled: item.enabled })) }
    },
    async setGlobal(enabled: boolean) {
      if (!enabled) {
        paused = true
        for (const id of active.keys()) stop(id)
      }
      try {
        await update(current => ({ ...current, enabled }))
      } finally {
        if (enabled || state.enabled) paused = false
      }
    },
    async install(file: string) {
      const bytes = await readBounded(file, packageLimit)
      const { status } = parsePackage(bytes)
      return update(current => {
        if (!current.enabled) throw new Error('Turn on community plugins first.')
        const existing = current.plugins.find(item => parsed(item).status.id === status.id)
        if (!existing && current.plugins.length >= pluginLimit) throw new Error('The community plugin limit was reached.')
        const previous = existing && parsed(existing).status
        const enabled = Boolean(existing?.enabled && previous && previous.endpoint === status.endpoint &&
          JSON.stringify(previous.groupBy) === JSON.stringify(status.groupBy) &&
          status.fields.every(field => previous.fields.includes(field)) &&
          status.events.every(event => previous.events.includes(event)))
        stop(status.id)
        return { ...current, plugins: [...current.plugins.filter(item => item !== existing), { bytes: bytes.toString('base64'), enabled }] }
      })
    },
    async setPlugin(id: string, revision: string, enabled: boolean) {
      if (!enabled) {
        suspended.add(id)
        stop(id)
      }
      try {
        await update(current => {
          if (!current.enabled && enabled) throw new Error('Turn on community plugins first.')
          const plugin = current.plugins.find(item => parsed(item).status.id === id)
          if (!plugin || parsed(plugin).status.revision !== revision) throw new Error('Review the current plugin permissions.')
          return { ...current, plugins: current.plugins.map(item => item === plugin ? { ...item, enabled } : item) }
        })
      } finally {
        suspended.delete(id)
      }
    },
    async remove(id: string) {
      suspended.add(id)
      stop(id)
      try {
        await update(current => ({ ...current, plugins: current.plugins.filter(item => parsed(item).status.id !== id) }))
      } finally {
        suspended.delete(id)
      }
    },
    cancelDeliveries() {
      for (const id of active.keys()) stop(id)
    },
    hasSubscribers() { return !paused && state.enabled && state.plugins.some(item => item.enabled) },
    async emit(event: ReadingEvent) {
      if (!state.enabled || paused) return
      for (const item of state.plugins) {
        if (!item.enabled) continue
        const { status } = parsed(item)
        if (suspended.has(status.id) || !status.events.includes(event.kind)) continue
        const queue = queues.get(status.id) ?? []
        if (queue.length >= 8) queue.shift()
        queue.push(event)
        queues.set(status.id, queue)
        if (!active.has(status.id)) void drain(status.id)
      }
    },
  }
}
