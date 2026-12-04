import { constants } from 'node:fs'
import { lstat, open } from 'node:fs/promises'
import { booklaneProgressFormat, maxBooklaneProgressBytes, parseBooklaneProgress,
  type BooklanePosition, type BooklanePreview } from '../../shared/booklane-progress.js'
import type { LibraryClient } from '../library-client.js'
import { saveBookSidecar } from '../save-book-copy.js'

async function readProgress(file: string) {
  const initial = await lstat(file)
  if (!initial.isFile() || initial.size > maxBooklaneProgressBytes) {
    throw new Error('Choose a regular Booklane progress file of up to 128 KiB.')
  }
  const input = await open(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0))
  try {
    const entry = await input.stat()
    if (!entry.isFile() || entry.ino !== initial.ino || entry.dev !== initial.dev || entry.size > maxBooklaneProgressBytes) {
      throw new Error('The Booklane progress file changed. Choose it again.')
    }
    const bytes = Buffer.alloc(maxBooklaneProgressBytes + 1)
    let length = 0
    while (length < bytes.length) {
      const { bytesRead } = await input.read(bytes, length, bytes.length - length, null)
      if (!bytesRead) break
      length += bytesRead
    }
    if (length > maxBooklaneProgressBytes) throw new Error('The Booklane progress file exceeds 128 KiB.')
    let parsed: unknown
    try {
      parsed = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, length)))
    } catch {
      throw new Error('The Booklane progress file does not contain valid UTF-8 JSON.')
    }
    return parseBooklaneProgress(parsed)
  } finally {
    await input.close()
  }
}

export async function matchBooklaneProgress(client: Pick<LibraryClient, 'call'>, positions: BooklanePosition[]): Promise<BooklanePreview> {
  const matches = await client.call('matchBooklaneProgress', positions)
  return { matches, unmatched: positions.length - matches.length }
}

export async function previewBooklaneProgress(client: Pick<LibraryClient, 'call'>, file: string) {
  return matchBooklaneProgress(client, await readProgress(file))
}

export async function writeBooklaneProgress(positions: BooklanePosition[], file: string, libraryFolder: string) {
  const document = { format: booklaneProgressFormat, version: 1, positions }
  await saveBookSidecar(Buffer.from(JSON.stringify(document, null, 2) + '\n'), file, libraryFolder)
}
