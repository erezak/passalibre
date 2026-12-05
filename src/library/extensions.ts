import { readdir, readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { themeColorNames, type ExtensionCommand, type Theme, type ThemeColors } from '../shared/contracts.js'
import { officialThemeManifests } from '../shared/official-plugins.js'
import { inspectEpub } from './epub.js'
import { loadThemeStyles, readThemeFile, type ReadThemeFile, type ThemeResources } from './theme-styles.js'

const identifier = /^[a-z0-9]+(?:[.-][a-z0-9]+)*$/
const hexColor = /^#[0-9a-f]{6}$/i
const colorNames = new Set<string>(themeColorNames)
const officialRoots = Object.values(officialThemeManifests)

export interface OfficialThemePackage {
  manifestId: string
  files: Record<string, string>
}

type Contribution = { id: string; name: string } & (
  | ({ kind: 'theme'; resources?: ThemeResources } & Theme)
  | { kind: 'command'; action: ExtensionCommand['action'] }
  | { kind: 'format'; extension: string; inspect: typeof inspectEpub }
)

const builtIns: Contribution[] = [
  { id: 'passalibre.light', name: 'Parchment', kind: 'theme', appearance: 'light', accent: '#1b624c' },
  { id: 'passalibre.dark', name: 'Evergreen', kind: 'theme', appearance: 'dark', accent: '#a9d4b5' },
  { id: 'passalibre.epub', name: 'EPUB', kind: 'format', extension: 'epub', inspect: inspectEpub },
]

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Expected a manifest object.')
  return value as Record<string, unknown>
}

function identity({ id, name }: Record<string, unknown>) {
  if (typeof id !== 'string' || id.length > 80 || !identifier.test(id) ||
      typeof name !== 'string' || !name.trim() || name.length > 60) {
    throw new Error('Invalid extension ID or name.')
  }
  return { id, name: name.trim() }
}

function colors(value: unknown): ThemeColors | undefined {
  if (value === undefined) return undefined
  const entries = Object.entries(record(value))
  for (const [key, color] of entries) {
    if (!colorNames.has(key) || typeof color !== 'string' || !hexColor.test(color)) {
      throw new Error('Invalid theme color token.')
    }
  }
  return Object.fromEntries(entries)
}

async function contribution(readThemeFile: ReadThemeFile, extensionId: string, data: Record<string, unknown>, id: string, name: string): Promise<Contribution> {
  const { kind, appearance, accent, action } = data
  if (kind === 'theme' && (appearance === 'light' || appearance === 'dark') &&
      typeof accent === 'string' && hexColor.test(accent)) {
    const palette = colors(data.colors)
    const resources = await loadThemeStyles(readThemeFile, extensionId, id, data.stylesheet, data.assets)
    return { id, name, kind, appearance, accent, ...(palette ? { colors: palette } : {}), resources }
  }
  if (kind === 'command' && (action === 'focus-search' || action === 'clear-search')) {
    return { id, name, kind, action }
  }
  throw new Error('Unsupported or invalid extension contribution.')
}

async function parseManifest(value: unknown, resources: (id: string) => ReadThemeFile) {
  const data = record(value)
  if (data.apiVersion !== 1) throw new Error('Unsupported extension API version.')
  const { id, name } = identity(data)
  const readThemeFile = resources(id)
  if (data.contributions === undefined) return { id, items: [await contribution(readThemeFile, id, data, id, name)] }
  if (data.kind !== undefined || !Array.isArray(data.contributions) || !data.contributions.length ||
      data.contributions.length > 20) {
    throw new Error('Expected one to twenty contributions.')
  }
  const items: Contribution[] = []
  for (const value of data.contributions) {
    const entry = record(value)
    const child = identity(entry)
    const qualified = `${id}.${child.id}`
    if (qualified.length > 80) throw new Error('Qualified contribution ID exceeds 80 characters.')
    items.push(await contribution(readThemeFile, id, entry, qualified, child.name))
  }
  return { id, items }
}

function reservedOfficialId(id: string) {
  return officialRoots.some(root => id === root || id.startsWith(root + '.'))
}

function registerManifest(registered: Contribution[], ids: Set<string>, manifest: Awaited<ReturnType<typeof parseManifest>>, manual = false) {
  const contributionIds = manifest.items.map(item => item.id)
  const claims = new Set([manifest.id, ...contributionIds])
  if (manual && [...claims].some(reservedOfficialId)) throw new Error('Reserved official extension ID.')
  if (new Set(contributionIds).size !== contributionIds.length || [...claims].some(id => ids.has(id))) {
    throw new Error('Duplicate extension ID.')
  }
  for (const id of claims) ids.add(id)
  registered.push(...manifest.items)
}

function registry(registered: Contribution[], errors: string[]) {
  const themes: Theme[] = []
  const commands: ExtensionCommand[] = []
  const formats = new Map<string, typeof inspectEpub>()
  const themeResources = new Map<string, ThemeResources>()
  for (const item of registered) {
    if (item.kind === 'theme') {
      const { kind, resources, ...theme } = item
      themes.push(resources ? { ...theme, hasStylesheet: true } : theme)
      if (resources) themeResources.set(item.id, resources)
    } else if (item.kind === 'command') {
      commands.push({ id: item.id, label: item.name, action: item.action })
    } else {
      formats.set(item.extension, item.inspect)
    }
  }
  return { themes, commands, formats, themeResources, errors }
}

export async function loadExtensions(folder: string) {
  const registered = [...builtIns]
  const ids = new Set(builtIns.map(item => item.id))
  const errors: string[] = []
  const entries = await readdir(folder, { withFileTypes: true })
  for (const entry of entries.sort((left, right) => left.name.localeCompare(right.name))) {
    if (!entry.isFile() || !entry.name.endsWith('.json')) continue
    const file = join(folder, entry.name)
    try {
      if ((await stat(file)).size > 16_384) throw new Error('Manifest exceeds 16 KiB.')
      const data = record(JSON.parse(await readFile(file, 'utf8')))
      if (officialRoots.some(root => root === data.id)) continue
      const manifest = await parseManifest(data, id => (name, limit) => readThemeFile(join(folder, id), name, limit))
      registerManifest(registered, ids, manifest, true)
    } catch (error) {
      const reason = error instanceof SyntaxError ? 'Invalid JSON.' : (error as Error).message
      errors.push(`${entry.name}: ${reason}`)
    }
  }
  return registry(registered, errors)
}

function bundledFiles(source: Record<string, unknown>): ReadThemeFile {
  const files = { ...source }
  const validated = new Map<string, Buffer>()
  return async (name, limit) => {
    const cached = validated.get(name)
    if (cached && cached.length <= limit) return Buffer.from(cached)
    const value = Object.hasOwn(files, name) ? files[name] : undefined
    if (typeof value !== 'string') throw new Error(`Missing official theme file "${name}".`)
    const stylesheet = name.endsWith('.css')
    const maxLength = stylesheet ? limit : 4 * Math.ceil(limit / 3)
    if (value.length <= maxLength) {
      const bytes = Buffer.from(value, stylesheet ? 'utf8' : 'base64')
      if (bytes.length <= limit && (stylesheet || bytes.toString('base64') === value)) {
        validated.set(name, bytes)
        return Buffer.from(bytes)
      }
    }
    throw new Error(`Invalid or oversized official theme file "${name}".`)
  }
}

export async function withOfficialThemes(base: ReturnType<typeof registry>, packages: OfficialThemePackage[]) {
  if (!Array.isArray(packages) || packages.length > officialRoots.length) {
    throw new Error('Invalid official theme list.')
  }
  const registered: Contribution[] = []
  const ids = new Set<string>()
  for (const { manifestId, files } of packages) {
    if (!officialRoots.some(id => id === manifestId)) throw new Error('Unknown official theme manifest.')
    const fileContents = record(files)
    const manifestJson = Object.hasOwn(fileContents, 'manifest.json') ? fileContents['manifest.json'] : undefined
    if (typeof manifestJson !== 'string' || Buffer.byteLength(manifestJson) > 16_384) {
      throw new Error('Official theme manifest must be at most 16 KiB.')
    }
    const data = record(JSON.parse(manifestJson))
    if (data.id !== manifestId) throw new Error('Official theme manifest ID mismatch.')
    const readFiles = bundledFiles(fileContents)
    registerManifest(registered, ids, await parseManifest(data, () => readFiles))
  }
  const official = registry(registered, [])
  return {
    ...base,
    themes: [...base.themes, ...official.themes],
    commands: [...base.commands, ...official.commands],
    themeResources: new Map([...base.themeResources, ...official.themeResources]),
  }
}
