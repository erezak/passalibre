import { readdir, readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import type { ExtensionCommand, Theme } from '../shared/contracts.js'
import { inspectEpub } from './epub.js'

const identifier = /^[a-z0-9]+(?:[.-][a-z0-9]+)*$/
type Manifest = { id: string; name: string; apiVersion: 1 } & (
  | { kind: 'theme'; appearance: Theme['appearance']; accent: string }
  | { kind: 'command'; action: ExtensionCommand['action'] }
  | { kind: 'format'; extension: string; inspect: typeof inspectEpub }
)

const builtIns: Manifest[] = [
  { apiVersion: 1, id: 'passalibre.light', name: 'Parchment', kind: 'theme', appearance: 'light', accent: '#1b624c' },
  { apiVersion: 1, id: 'passalibre.dark', name: 'Evergreen', kind: 'theme', appearance: 'dark', accent: '#a9d4b5' },
  { apiVersion: 1, id: 'passalibre.epub', name: 'EPUB', kind: 'format', extension: 'epub', inspect: inspectEpub },
]

function parseManifest(value: unknown): Manifest {
  if (!value || typeof value !== 'object') throw new Error('Expected a manifest object.')
  const data = value as Record<string, unknown>
  const { id, name, kind, apiVersion, appearance, accent, action } = data
  if (apiVersion !== 1) throw new Error('Unsupported extension API version.')
  if (typeof id !== 'string' || id.length > 80 || !identifier.test(id) ||
      typeof name !== 'string' || !name.trim() || name.length > 60) {
    throw new Error('Invalid extension ID or name.')
  }
  const base = { id, name: name.trim(), apiVersion: 1 as const }
  if (kind === 'theme' && (appearance === 'light' || appearance === 'dark') &&
      typeof accent === 'string' && /^#[0-9a-f]{6}$/i.test(accent)) {
    return { ...base, kind, appearance, accent }
  }
  if (kind === 'command' && (action === 'focus-search' || action === 'clear-search')) {
    return { ...base, kind, action }
  }
  throw new Error('Unsupported or invalid extension contribution.')
}

export async function loadExtensions(folder: string) {
  const manifests = new Map(builtIns.map(manifest => [manifest.id, manifest]))
  const errors: string[] = []
  const entries = await readdir(folder, { withFileTypes: true })
  for (const entry of entries.sort((left, right) => left.name.localeCompare(right.name))) {
    if (!entry.isFile() || !entry.name.endsWith('.json')) continue
    const file = join(folder, entry.name)
    try {
      if ((await stat(file)).size > 16_384) throw new Error('Manifest exceeds 16 KiB.')
      const manifest = parseManifest(JSON.parse(await readFile(file, 'utf8')))
      if (manifests.has(manifest.id)) throw new Error('Duplicate extension ID.')
      manifests.set(manifest.id, manifest)
    } catch (error) {
      const reason = error instanceof SyntaxError ? 'Invalid JSON.' : (error as Error).message
      errors.push(`${entry.name}: ${reason}`)
    }
  }
  const themes: Theme[] = []
  const commands: ExtensionCommand[] = []
  const formats = new Map<string, typeof inspectEpub>()
  for (const manifest of manifests.values()) {
    if (manifest.kind === 'theme') {
      const { id, name, appearance, accent } = manifest
      themes.push({ id, name, appearance, accent })
    } else if (manifest.kind === 'command') {
      commands.push({ id: manifest.id, label: manifest.name, action: manifest.action })
    } else {
      formats.set(manifest.extension, manifest.inspect)
    }
  }
  return { themes, commands, formats, errors }
}
