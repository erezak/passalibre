import { createHash, randomUUID } from 'node:crypto'
import { constants } from 'node:fs'
import { lstat, mkdir, open, rename, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { compileFunction } from 'node:vm'
import { isOfficialPluginId, isOfficialThemePluginId, officialPlugins, officialThemeManifests, type OfficialPluginId,
  type OfficialPluginStatus, type OfficialThemePluginId } from '../shared/official-plugins.js'
import { maxOfficialPluginBytes, officialPluginFormat, officialPluginModules, officialPluginPins, officialPluginRelease,
  officialThemeFiles, previousOfficialPluginPins, officialPluginRuntimes } from './official-plugin-catalog.js'

const releaseBase = 'https://github.com/erezak/passalibre/releases/download'
const builtins = new Set([
  'node:crypto', 'node:fs', 'node:fs/promises', 'node:http', 'node:os',
  'node:sqlite', 'node:path', 'node:stream', 'node:stream/promises', 'node:util', 'node:net', 'node:tls',
])

// Keys match the imports relative to the desktop plugin source files.
const hostModules = new Map([
  ['../android-tools.js', './android-tools.js'],
  ['../save-book-copy.js', './save-book-copy.js'],
  ['../library/book-storage.js', '../library/book-storage.js'],
  ['../shared/contracts.js', '../shared/contracts.js'],
  ['../../library/book-storage.js', '../library/book-storage.js'],
  ['../../library/booklane-editions.js', '../library/booklane-editions.js'],
  ['../../shared/booklane-progress.js', '../shared/booklane-progress.js'],
  ['../../shared/booklane-sync.js', '../shared/booklane-sync.js'],
  ['../../shared/comment-format.js', '../shared/comment-format.js'],
  ['../../shared/contracts.js', '../shared/contracts.js'],
  ['../../shared/included-plugins.js', '../shared/included-plugins.js'],
  ['../../shared/metadata-lookup.js', '../shared/metadata-lookup.js'],
])

function requirePluginId(id: OfficialPluginId) {
  if (!isOfficialPluginId(id)) throw new Error('Unknown official plugin.')
}

function verifiedPackage(bytes: Buffer, expectedId?: OfficialPluginId) {
  if (bytes.length > maxOfficialPluginBytes) throw new Error('The official plugin package is too large.')
  const digest = createHash('sha256').update(bytes).digest('hex')
  const id = expectedId ?? officialPlugins.find(plugin => officialPluginPins[plugin.id]?.sha256 === digest)?.id
  const pin = id && officialPluginPins[id]
  if (!id || !pin || bytes.length !== pin.bytes || digest !== pin.sha256) {
    throw new Error('The official plugin package does not match this Passalibre release.')
  }

  const { format, id: packageId, version, modules, files, view, groupBy } = JSON.parse(bytes.toString('utf8'))
  const isTheme = isOfficialThemePluginId(id)
  const renderer = officialPluginRuntimes[id]?.renderer
  const names = isTheme ? officialThemeFiles[id] : [...officialPluginModules[id], ...(renderer ? [renderer] : [])]
  const entries = isTheme ? files : modules
  if (format !== officialPluginFormat || packageId !== id || version !== officialPluginRelease(id) ||
      (isTheme ? modules : files) !== undefined || !entries || Array.isArray(entries) ||
      typeof entries !== 'object' || Object.keys(entries).length !== names.length ||
      !names.every(name => Object.hasOwn(entries, name) && typeof entries[name] === 'string')) {
    throw new Error('The official plugin package has an invalid manifest.')
  }
  const text = (value: unknown, limit: number): value is string =>
    typeof value === 'string' && value.length > 0 && value.length <= limit && !/[\x00-\x1f]/.test(value)
  if (officialPluginRuntimes[id]?.renderer
    ? !view || !text(view.actionLabel, 80) || !text(view.description, 240)
    : view !== undefined) {
    throw new Error('The official plugin package has an invalid workspace contribution.')
  }
  if (groupBy !== undefined && (isTheme || !groupBy || !text(groupBy.label, 80) ||
    typeof groupBy.identifier !== 'string' || !/^[a-z][a-z0-9_-]{0,31}$/.test(groupBy.identifier))) {
    throw new Error('The official plugin package has an invalid grouping contribution.')
  }
  return { id, groupBy: groupBy && { label: groupBy.label as string, identifier: groupBy.identifier as string },
    view: view ? { actionLabel: view.actionLabel as string, description: view.description as string } : undefined,
    entries: new Map<string, string>(names.map(name => [name, entries[name]])) }
}

async function readBoundedFile(file: string, limit: number) {
  const expected = await lstat(file)
  if (!expected.isFile() || expected.size > limit) throw new Error('Select a regular official plugin package within the size limit.')
  const handle = await open(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0))
  try {
    const actual = await handle.stat()
    if (!actual.isFile() || actual.ino !== expected.ino || actual.dev !== expected.dev || actual.size > limit) {
      throw new Error('The official plugin file changed while it was being opened.')
    }
    const bytes = Buffer.alloc(actual.size + 1)
    let offset = 0
    while (offset < bytes.length) {
      const { bytesRead } = await handle.read(bytes, offset, bytes.length - offset, offset)
      if (!bytesRead) break
      offset += bytesRead
    }
    if (offset !== actual.size) throw new Error('The official plugin file changed while it was being read.')
    return bytes.subarray(0, offset)
  } finally {
    await handle.close()
  }
}

async function downloadPackage(fetcher: typeof fetch, id: OfficialPluginId) {
  const pin = officialPluginPins[id]
  if (!pin || pin.bytes > maxOfficialPluginBytes) throw new Error('This build has no package for the selected official plugin.')
  const response = await fetcher(`${releaseBase}/${officialPluginRelease(id)}/${id}.passalibre-plugin.json`, {
    credentials: 'omit',
    signal: AbortSignal.timeout(30_000),
  })
  if (!response.ok || !response.body) {
    await response.body?.cancel().catch(() => {})
    throw new Error('The official plugin package could not be downloaded.')
  }
  const reader = response.body.getReader()
  const bytes = Buffer.alloc(pin.bytes)
  let offset = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      if (offset + value.byteLength > bytes.length) throw new Error('The official plugin download exceeded its expected size.')
      bytes.set(value, offset)
      offset += value.byteLength
    }
  } finally {
    await reader.cancel().catch(() => {})
  }
  return bytes.subarray(0, offset)
}

function evaluatePluginModule(modules: Map<string, string>, filename: string): unknown {
  const loaded = new Map<string, { exports: unknown }>()
  function evaluate(name: string): unknown {
    const source = modules.get(name)
    if (source === undefined) throw new Error('Unknown official plugin module.')
    const cached = loaded.get(name)
    if (cached) return cached.exports

    const module = { exports: {} }
    loaded.set(name, module)
    const loadDependency = (specifier: string): unknown => {
      if (specifier.startsWith('./') && modules.has(specifier.slice(2))) return evaluate(specifier.slice(2))
      const hostModule = hostModules.get(specifier)
      if (hostModule) return require(hostModule)
      if (specifier === 'multicast-dns') return require(specifier)
      if (builtins.has(specifier)) return require(specifier)
      throw new Error(`Unsupported official plugin dependency: ${specifier}`)
    }
    compileFunction(source, ['exports', 'require', 'module'], { filename: name })(module.exports, loadDependency, module)
    return module.exports
  }
  return evaluate(filename)
}

export function createOfficialPluginStore(profile: string, fetcher: typeof fetch = fetch) {
  const root = join(profile, 'official-plugins')
  const pathFor = (id: OfficialPluginId) => join(root, `${id}.plugin`)
  let pending: Promise<unknown> = Promise.resolve()

  function mutate<T>(operation: () => Promise<T>): Promise<T> {
    const attempt = pending.then(operation)
    pending = attempt.catch(() => {})
    return attempt
  }

  async function checkDirectory() {
    if (!(await lstat(root)).isDirectory()) throw new Error('The official plugin directory must be a regular directory.')
  }

  async function readInstallationFile(id: OfficialPluginId) {
    await checkDirectory()
    const bytes = await readBoundedFile(pathFor(id), maxOfficialPluginBytes + 1)
    const flag = bytes[0]
    if (flag !== 0 && flag !== 1) throw new Error('The official plugin installation is invalid.')
    return { payload: bytes.subarray(1), enabled: flag === 1 }
  }

  async function readInstallation(id: OfficialPluginId) {
    const installation = await readInstallationFile(id)
    return { ...installation, package: verifiedPackage(installation.payload, id) }
  }

  const absent = (id: OfficialPluginId): OfficialPluginStatus => ({ id, installed: false, enabled: false })
  const installed = (id: OfficialPluginId, enabled: boolean): OfficialPluginStatus =>
    ({ id, installed: true, enabled, version: officialPluginRelease(id) })

  async function status(id: OfficialPluginId): Promise<OfficialPluginStatus> {
    try {
      const { payload, enabled } = await readInstallationFile(id)
      const candidates = previousOfficialPluginPins[id]?.filter(pin => pin.bytes === payload.length)
      const previous = candidates?.length
        ? candidates.find(pin => pin.sha256 === createHash('sha256').update(payload).digest('hex'))
        : undefined
      if (previous) {
        return { id, installed: true, enabled, version: previous.version, updateAvailable: true }
      }
      const { view, groupBy } = verifiedPackage(payload, id)
      return { ...installed(id, enabled), ...(view && { view }), ...(enabled && groupBy && { groupBy }) }
    } catch {
      return absent(id)
    }
  }

  async function writeInstallation(id: OfficialPluginId, payload: Buffer, enabled: boolean) {
    await mkdir(root, { recursive: true, mode: 0o700 })
    await checkDirectory()
    const temporary = join(root, `.${randomUUID()}.tmp`)
    const handle = await open(temporary, 'wx', 0o600)
    try {
      try {
        await handle.writeFile(Buffer.concat([Buffer.from([Number(enabled)]), payload]))
        await handle.sync()
      } finally {
        await handle.close()
      }
      await rename(temporary, pathFor(id))
    } finally {
      await rm(temporary, { force: true })
    }
    return installed(id, enabled)
  }

  async function installPackage(payload: Buffer, expectedId?: OfficialPluginId) {
    const { id, view, groupBy } = verifiedPackage(payload, expectedId)
    const previous = await status(id)
    const enabled = previous.installed ? previous.enabled : true
    return { ...await writeInstallation(id, payload, enabled), ...(view && { view }), ...(enabled && groupBy && { groupBy }) }
  }

  return {
    status,
    list: () => Promise.all(officialPlugins.map(plugin => status(plugin.id))),
    async install(id: OfficialPluginId) {
      requirePluginId(id)
      return mutate(async () => installPackage(await downloadPackage(fetcher, id), id))
    },
    installFile(file: string) {
      return mutate(async () => installPackage(await readBoundedFile(file, maxOfficialPluginBytes)))
    },
    installBundled(id: OfficialPluginId, bytes: Buffer) {
      requirePluginId(id)
      return mutate(async () => installPackage(bytes, id))
    },
    async setEnabled(id: OfficialPluginId, enabled: boolean) {
      requirePluginId(id)
      return mutate(async () => {
        const installation = await readInstallation(id)
        const { view, groupBy } = installation.package
        return { ...await writeInstallation(id, installation.payload, enabled), ...(view && { view }), ...(enabled && groupBy && { groupBy }) }
      })
    },
    async remove(id: OfficialPluginId) {
      requirePluginId(id)
      return mutate(async () => {
        try {
          await checkDirectory()
          await rm(pathFor(id), { force: true })
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
        }
        return absent(id)
      })
    },
    async load<T>(id: OfficialPluginId, filename: string): Promise<T> {
      requirePluginId(id)
      if (filename === officialPluginRuntimes[id]?.renderer) throw new Error('Renderer modules cannot run in the desktop process.')
      if (isOfficialThemePluginId(id)) throw new Error('Theme plugins do not contain executable modules.')
      const installation = await readInstallation(id)
      if (!installation.enabled) throw new Error('Enable the official plugin before using it.')
      const { entries } = installation.package
      const renderer = officialPluginRuntimes[id]?.renderer
      if (renderer) entries.delete(renderer)
      return evaluatePluginModule(entries, filename) as T
    },
    async readRenderer(id: OfficialPluginId, version: string) {
      const entry = officialPluginRuntimes[id]?.renderer
      if (!entry || version !== officialPluginRelease(id)) return undefined
      const installation = await readInstallation(id)
      if (!installation.enabled) return undefined
      return installation.package.entries.get(entry)
    },
    async loadTheme(id: OfficialThemePluginId) {
      const installation = await readInstallation(id)
      if (!installation.enabled) throw new Error('Enable the official plugin before using it.')
      return { manifestId: officialThemeManifests[id], files: Object.fromEntries(installation.package.entries) }
    },
  }
}
