import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { extname } from 'node:path'
import type { AndroidSyncPreview, AndroidSyncResult } from '../../shared/android-sync.js'

export const maxSyncBooks = 1000
const maxDepth = 20

export function isPortablePath(path: string) {
  const parts = path.split('/')
  return Buffer.byteLength(path) <= 700 && parts.length <= maxDepth && parts.every(part =>
    part && part !== '.' && part !== '..' && Buffer.byteLength(part) <= 240 && !/[\x00-\x1f\x7f<>:"\\|?*]/u.test(part) &&
    !/[. ]$/u.test(part) && !/^(?:con|prn|aux|nul|conin\$|conout\$|com[1-9¹²³]|lpt[1-9¹²³])(?: *\.|$)/iu.test(part))
}

export function syncKey(path: string) {
  return path.normalize('NFC').toLowerCase()
}

export async function fileDigest(path: string) {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(path)) hash.update(chunk)
  return hash.digest('hex')
}

export interface SyncBook {
  path: string
  digest: string
}

interface CopyStep extends SyncBook {
  destination: 'android' | 'library'
}

function group(books: SyncBook[]) {
  const result = new Map<string, SyncBook[]>()
  for (const book of books) {
    const key = syncKey(book.path)
    const matches = result.get(key)
    if (matches) matches.push(book)
    else result.set(key, [book])
  }
  return result
}

function contentKey(book: SyncBook) {
  return extname(book.path).toLowerCase() + ':' + book.digest
}

export function planFolderSync(library: SyncBook[], android: SyncBook[], receive: boolean, trashFingerprints: string[] = []) {
  const sources = group(library)
  const destinations = group(android)
  const onDevice = new Set(android.map(contentKey))
  const inLibrary = new Set([...library.map(contentKey), ...trashFingerprints])
  const plannedImports = new Set<string>()
  const copies: CopyStep[] = []
  const conflicts: string[] = []
  let unchanged = 0
  for (const key of [...new Set([...sources.keys(), ...destinations.keys()])].sort()) {
    const left = sources.get(key) ?? []
    const right = destinations.get(key) ?? []
    if (!left.length && !receive) continue
    if (left.length > 1 || right.length > 1) {
      conflicts.push([...left, ...right].map(book => book.path).join(' / '))
    } else if (!left.length) {
      const content = contentKey(right[0])
      if (inLibrary.has(content) || plannedImports.has(content)) continue
      plannedImports.add(content)
      copies.push({ ...right[0], destination: 'library' })
    } else if (right.length && left[0].digest !== right[0].digest) {
      conflicts.push(left[0].path)
    } else if (onDevice.has(contentKey(left[0]))) {
      unchanged++
    } else {
      copies.push({ ...left[0], destination: 'android' })
    }
  }
  const preview: Omit<AndroidSyncPreview, 'token'> = {
    toAndroid: copies.filter(copy => copy.destination === 'android').map(copy => copy.path),
    toLibrary: copies.filter(copy => copy.destination === 'library').map(copy => copy.path),
    conflicts, unchanged,
  }
  return { copies, preview }
}

export async function applyFolderCopies(
  copies: CopyStep[],
  transfer: (copy: CopyStep) => Promise<'sent' | 'imported' | 'existing'>,
): Promise<AndroidSyncResult> {
  const result: AndroidSyncResult = { sent: 0, imported: 0, existing: 0, failures: [] }
  for (const copy of copies) {
    try {
      const status = await transfer(copy)
      result[status]++
    } catch (error) {
      result.failures.push({ path: copy.path, reason: error instanceof Error ? error.message : 'Could not copy this book.' })
    }
  }
  return result
}
