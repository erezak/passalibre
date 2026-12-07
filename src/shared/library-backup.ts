export const portableWorkspaceFile = 'workspace-state.json'
export const portableWorkspaceLimit = 512 * 1024
export const portableWorkspaceKeys = [
  'passalibre.workspace-tabs.v1',
  'passalibre.saved-library-views.v1',
  'passalibre.reader-positions.v1',
  'passalibre.reader-layout.v1',
] as const

export function parsePortableWorkspace(value: unknown): Record<string, string> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error('Invalid backup workspace state.')
  }
  const result: Record<string, string> = {}
  for (const [key, entry] of Object.entries(value)) {
    if (!(portableWorkspaceKeys as readonly string[]).includes(key) || typeof entry !== 'string' ||
        entry.length > portableWorkspaceLimit) {
      throw new Error('Invalid backup workspace entry.')
    }
    try { JSON.parse(entry) } catch { throw new Error('Invalid backup workspace entry.') }
    result[key] = entry
  }
  if (new TextEncoder().encode(JSON.stringify(result)).length > portableWorkspaceLimit) {
    throw new Error('The workspace state is too large to back up.')
  }
  return result
}
