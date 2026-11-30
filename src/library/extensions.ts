import { readdir, readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { themeColorNames, type ExtensionCommand, type Theme, type ThemeColors } from '../shared/contracts.js'
import { inspectEpub } from './epub.js'
import { loadThemeStyles, type ThemeResources } from './theme-styles.js'

const identifier = /^[a-z0-9]+(?:[.-][a-z0-9]+)*$/
const hexColor = /^#[0-9a-f]{6}$/i
const colorNames = new Set<string>(themeColorNames)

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

async function contribution(folder: string, extensionId: string, data: Record<string, unknown>, id: string, name: string): Promise<Contribution> {
  const { kind, appearance, accent, action } = data
  if (kind === 'theme' && (appearance === 'light' || appearance === 'dark') &&
      typeof accent === 'string' && hexColor.test(accent)) {
    const palette = colors(data.colors)
    const resources = await loadThemeStyles(folder, extensionId, id, data.stylesheet, data.assets)
    return { id, name, kind, appearance, accent, ...(palette ? { colors: palette } : {}), resources }
  }
  if (kind === 'command' && (action === 'focus-search' || action === 'clear-search')) {
    return { id, name, kind, action }
  }
  throw new Error('Unsupported or invalid extension contribution.')
}

async function parseManifest(folder: string, value: unknown) {
  const data = record(value)
  if (data.apiVersion !== 1) throw new Error('Unsupported extension API version.')
  const { id, name } = identity(data)
  if (data.contributions === undefined) return { id, items: [await contribution(folder, id, data, id, name)] }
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
    items.push(await contribution(folder, id, entry, qualified, child.name))
  }
  return { id, items }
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
      const manifest = await parseManifest(folder, JSON.parse(await readFile(file, 'utf8')))
      const contributionIds = manifest.items.map(item => item.id)
      const claims = new Set([manifest.id, ...contributionIds])
      if (new Set(contributionIds).size !== contributionIds.length || [...claims].some(id => ids.has(id))) {
        throw new Error('Duplicate extension ID.')
      }
      for (const id of claims) ids.add(id)
      registered.push(...manifest.items)
    } catch (error) {
      const reason = error instanceof SyntaxError ? 'Invalid JSON.' : (error as Error).message
      errors.push(`${entry.name}: ${reason}`)
    }
  }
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
