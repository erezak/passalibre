import { randomUUID } from 'node:crypto'
import { constants, type BigIntStats } from 'node:fs'
import { copyFile, link, lstat, mkdir, open, realpath, stat, unlink, type FileHandle } from 'node:fs/promises'
import { basename, dirname, isAbsolute, join, relative, sep } from 'node:path'

import { writeUpdatedEpub } from '../library/updated-epub.js'
import type { Cover } from '../library/epub.js'
import type { BookMetadata } from '../shared/contracts.js'

const insideLibrary = 'Choose a save location outside the Passalibre library.'
const existingFile = 'A file already exists at that location. Choose a new file name.'
const unsupportedLink = new Set(['ENOSYS', 'ENOTSUP', 'EOPNOTSUPP', 'EPERM'])

function sameFile(first: BigIntStats, second: BigIntStats) {
  return first.dev === second.dev && first.ino === second.ino
}

async function publishCopy(staged: string, target: string) {
  try {
    try {
      // A link publishes the completed file in a single operation and checks that the target is free.
      await link(staged, target)
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code
      if (!code || !unsupportedLink.has(code)) throw error
      // Node attempts to remove a destination it opened if the copy fails. An abrupt stop can leave a partial copy.
      await copyFile(staged, target, constants.COPYFILE_EXCL)
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') throw new Error(existingFile)
    throw error
  }
}

async function outsideLibrary(parent: string, library: string) {
  const fromLibrary = relative(library, parent)
  if (!fromLibrary || (!isAbsolute(fromLibrary) && fromLibrary !== '..' && !fromLibrary.startsWith('..' + sep))) {
    throw new Error(insideLibrary)
  }
  // Directory identities also catch aliases on case-insensitive and normalization-insensitive volumes.
  const libraryDirectory = await stat(library, { bigint: true })
  let directory = parent
  while (true) {
    const entry = await stat(directory, { bigint: true })
    if (sameFile(entry, libraryDirectory)) throw new Error(insideLibrary)
    const ancestor = dirname(directory)
    if (ancestor === directory) return
    directory = ancestor
  }
}

async function checkedExportDirectory(destination: string, libraryFolder: string) {
  const path = await realpath(destination)
  const identity = await stat(path, { bigint: true })
  if (!identity.isDirectory()) throw new Error('Choose an existing folder for the book copy.')
  await outsideLibrary(path, await realpath(libraryFolder))
  return { path, identity }
}

export async function bookExportDestination(destination: string, libraryFolder: string): Promise<string> {
  return (await checkedExportDirectory(destination, libraryFolder)).path
}

export async function createBookExportDirectory(destination: string, leaf: string, libraryFolder: string): Promise<string> {
  if (!leaf || /[<>:"/\\|?*\u0000-\u001f]|[. ]$/u.test(leaf) || /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(leaf)) {
    throw new Error('Choose a safe folder name for the book export.')
  }
  const parent = await checkedExportDirectory(destination, libraryFolder)
  const target = join(parent.path, leaf)
  await mkdir(target, { mode: 0o700 })
  const freshParent = await checkedExportDirectory(destination, libraryFolder)
  const created = await lstat(target, { bigint: true })
  const current = await checkedExportDirectory(target, libraryFolder)
  if (!sameFile(parent.identity, freshParent.identity) || freshParent.path !== parent.path ||
      !created.isDirectory() || !sameFile(created, current.identity)) {
    throw new Error('The destination folder changed while preparing the export. Choose a save location again.')
  }
  return current.path
}

async function copyBytes(source: FileHandle, destination: FileHandle, size: number) {
  const buffer = Buffer.allocUnsafe(256 * 1024)
  for (let remaining = size; remaining > 0;) {
    const { bytesRead } = await source.read(buffer, 0, Math.min(buffer.length, remaining), null)
    if (!bytesRead) throw new Error('The source book file changed while it was being copied.')
    let offset = 0
    while (offset < bytesRead) {
      const { bytesWritten } = await destination.write(buffer, offset, bytesRead - offset, null)
      if (!bytesWritten) throw new Error('Could not write the book copy.')
      offset += bytesWritten
    }
    remaining -= bytesRead
  }
}

async function saveStagedFile(destination: string, libraryFolder: string, write: (output: FileHandle) => Promise<void>) {
  const name = basename(destination)
  if (!name || name === '.' || name === '..' || (process.platform === 'win32' && name.includes(':'))) {
    throw new Error('Choose a file name for the book copy.')
  }

  const parent = await checkedExportDirectory(dirname(destination), libraryFolder)
  const target = join(parent.path, name)
  const existing = await lstat(target).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== 'ENOENT') throw error
  })
  if (existing) throw new Error(existingFile)

  const staged = join(parent.path, `.passalibre-copy-${randomUUID()}.tmp`)
  let stageIdentity: BigIntStats | undefined
  try {
    let written: BigIntStats
    const output = await open(staged, 'wx', 0o600)
    try {
      stageIdentity = await output.stat({ bigint: true })
      await write(output)
      await output.sync()
      written = await output.stat({ bigint: true })
    } finally {
      await output.close()
    }

    const currentParent = await checkedExportDirectory(dirname(destination), libraryFolder)
    if (!sameFile(parent.identity, currentParent.identity) || currentParent.path !== parent.path) {
      throw new Error('The destination folder changed while copying. Choose a save location again.')
    }
    const completed = await lstat(staged, { bigint: true })
    if (!completed.isFile() || !sameFile(written, completed) || completed.size !== written.size ||
        completed.mtimeNs !== written.mtimeNs) {
      throw new Error('Could not finish the book copy.')
    }
    await publishCopy(staged, target)
  } finally {
    if (stageIdentity) {
      const remaining = await lstat(staged, { bigint: true }).catch(() => undefined)
      if (remaining?.isFile() && sameFile(stageIdentity, remaining)) await unlink(staged).catch(() => {})
    }
  }
}

export async function saveBookCopy(source: string, destination: string, libraryFolder: string): Promise<void> {
  await saveStagedFile(destination, libraryFolder, async output => {
    const initial = await lstat(source, { bigint: true })
    if (!initial.isFile()) throw new Error('The source book must be a regular file.')
    const input = await open(source, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0))
    try {
      const opened = await input.stat({ bigint: true })
      if (!opened.isFile() || !sameFile(initial, opened) || opened.size > BigInt(Number.MAX_SAFE_INTEGER)) {
        throw new Error('The source book must be a regular file.')
      }
      await copyBytes(input, output, Number(opened.size))
      const copied = await input.stat({ bigint: true })
      if (copied.size !== opened.size || copied.mtimeNs !== opened.mtimeNs || copied.ctimeNs !== opened.ctimeNs) {
        throw new Error('The source book file changed while it was being copied.')
      }
    } finally {
      await input.close()
    }
  })
}

export async function saveBookSidecar(bytes: Uint8Array, destination: string, libraryFolder: string): Promise<void> {
  await saveStagedFile(destination, libraryFolder, output => output.writeFile(bytes))
}

export async function saveUpdatedEpub(source: string, book: BookMetadata, cover: Cover | undefined,
  destination: string, libraryFolder: string): Promise<void> {
  await saveStagedFile(destination, libraryFolder, output => writeUpdatedEpub(source, output, book, cover))
}
