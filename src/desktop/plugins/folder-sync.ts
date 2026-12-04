import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { lstat, readdir, realpath } from 'node:fs/promises'
import { isAbsolute, join, relative, sep } from 'node:path'
import type { AndroidSyncPreview, AndroidSyncResult } from '../../shared/android-sync.js'

export const maxSyncBooks = 1000
const maxDepth = 20
const maxVisited = 20_000

export function isInside(root: string, path: string) {
  const difference = relative(root, path)
  return difference === '' || (!isAbsolute(difference) && difference !== '..' && !difference.startsWith('..' + sep))
}

export function isPortablePath(path: string) {
  const parts = path.split('/')
  return Buffer.byteLength(path) <= 700 && parts.length <= maxDepth && parts.every(part =>
    part && part !== '.' && part !== '..' && Buffer.byteLength(part) <= 240 && !/[\x00-\x1f\x7f<>:"\\|?*]/u.test(part) &&
    !/[. ]$/u.test(part) && !/^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/iu.test(part))
}

export function isSyncBook(path: string) {
  return /\.(?:epub|pdf)$/iu.test(path)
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
  destination: 'android' | 'desktop'
}

export async function localInventory(root: string): Promise<SyncBook[]> {
  const books: SyncBook[] = []
  let visited = 0
  async function scan(folder: string, prefix: string) {
    const entries = await readdir(folder, { withFileTypes: true })
    visited += entries.length
    if (visited > maxVisited) throw new Error('Choose a smaller desktop folder to sync.')
    for (const entry of entries) {
      const path = prefix + entry.name
      if (entry.isSymbolicLink()) continue
      const full = join(folder, entry.name)
      if (entry.isDirectory()) {
        if (path.split('/').length < maxDepth && isPortablePath(path)) await scan(full, path + '/')
      } else if (entry.isFile() && isSyncBook(path) && isPortablePath(path)) {
        if (books.length >= maxSyncBooks) throw new Error('Choose a folder with at most 1,000 EPUBs and PDFs.')
        if (!isInside(root, await realpath(full)) || !(await lstat(full)).isFile()) {
          throw new Error('The desktop folder changed while it was being scanned.')
        }
        books.push({ path, digest: await fileDigest(full) })
      }
    }
  }
  await scan(root, '')
  return books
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

export function planFolderSync(desktop: SyncBook[], android: SyncBook[]) {
  const local = group(desktop)
  const remote = group(android)
  const copies: CopyStep[] = []
  const conflicts: string[] = []
  let unchanged = 0
  for (const key of [...new Set([...local.keys(), ...remote.keys()])].sort()) {
    const left = local.get(key) ?? []
    const right = remote.get(key) ?? []
    if (left.length > 1 || right.length > 1) {
      conflicts.push([...left, ...right].map(book => book.path).join(' / '))
    } else if (!left.length) {
      copies.push({ ...right[0], destination: 'desktop' })
    } else if (!right.length) {
      copies.push({ ...left[0], destination: 'android' })
    } else if (left[0].digest === right[0].digest) {
      unchanged++
    } else {
      conflicts.push(left[0].path)
    }
  }
  const preview: Omit<AndroidSyncPreview, 'token'> = {
    toAndroid: copies.filter(copy => copy.destination === 'android').map(copy => copy.path),
    toDesktop: copies.filter(copy => copy.destination === 'desktop').map(copy => copy.path),
    conflicts, unchanged,
  }
  return { copies, preview }
}

export async function applyFolderCopies(
  copies: CopyStep[],
  transfer: (copy: CopyStep) => Promise<void>,
): Promise<AndroidSyncResult> {
  const result: AndroidSyncResult = { copied: 0, failures: [] }
  for (const copy of copies) {
    try {
      await transfer(copy)
      result.copied++
    } catch (error) {
      result.failures.push({ path: copy.path, reason: error instanceof Error ? error.message : 'Could not copy this book.' })
    }
  }
  return result
}
