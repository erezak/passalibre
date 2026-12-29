import { createHash } from 'node:crypto'
import { constants } from 'node:fs'
import { lstat, open } from 'node:fs/promises'
import { imageSize } from 'image-size'
import type { BookFormat } from '../shared/contracts.js'
import type { HealthBook, HealthFinding } from '../shared/health.js'
import { validateCoverImage, withEpubPackage } from './epub.js'

const maxBytes = 512 * 1024 * 1024

// Check the managed copy, never the user's import source. Bound the stream even
// when a file grows during the scan, and refuse links, devices and named pipes.
async function inspectFile(path: string, format: BookFormat) {
  const initial = await lstat(path, { bigint: true })
  if (!initial.isFile()) throw new Error('Not a regular file.')
  const file = await open(path, constants.O_RDONLY | (constants.O_NONBLOCK ?? 0) | (constants.O_NOFOLLOW ?? 0))
  try {
    const stat = await file.stat({ bigint: true })
    if (!stat.isFile() || stat.dev !== initial.dev || stat.ino !== initial.ino || stat.size > maxBytes) {
      throw new Error('Cannot safely inspect this file.')
    }
    const hash = createHash('sha256')
    const header = Buffer.alloc(1024)
    let size = 0
    for await (const chunk of file.createReadStream({ autoClose: false })) {
      if (format === 'pdf' && size < header.length) chunk.copy(header, size)
      size += chunk.length
      if (size > maxBytes) throw new Error('File exceeds the size limit.')
      hash.update(chunk)
    }
    return { hash: hash.digest('hex'), invalidPdf: format === 'pdf' && !/%PDF-\d\.\d/.test(header.toString('latin1')) }
  } finally {
    await file.close()
  }
}

function entries(value: unknown): Record<string, string>[] {
  return value == null ? [] : Array.isArray(value) ? value : [value as Record<string, string>]
}

function inspectPackage(path: string) {
  return withEpubPackage(path, ({ book, resolve }) => {
    const items = entries(book.manifest?.item)
    const spine = entries(book.spine?.itemref)
    if (!book.metadata || !items.length || !spine.length) throw new Error('Incomplete EPUB package.')
    const ids = new Set<string>()
    let broken = 0
    for (const item of items) {
      const id = item?.['@_id']?.trim()
      const href = item?.['@_href']?.trim()
      if (id) ids.add(id)
      // Only resolve local references against the ZIP directory. Remote
      // resources are legal in EPUB 3 and must never trigger network access.
      if (!href || (!/^(?:https?:|\/\/|data:)/i.test(href) && !resolve(href))) broken++
    }
    for (const item of spine) {
      if (!ids.has(item?.['@_idref']?.trim())) broken++
    }
    return broken
  }, true)
}

export async function fileFindings(
  book: HealthBook, paths: Partial<Record<BookFormat, string>>, cover: Buffer | null,
): Promise<HealthFinding[]> {
  const findings: HealthFinding[] = []
  function report(category: 'files' | 'covers', severity: HealthFinding['severity'], code: string, message: string) {
    findings.push({ category, severity, code, message, bookIds: [book.id] })
  }

  for (const format of book.formats) {
    const path = paths[format]
    const label = format.toUpperCase()
    const file = path && await inspectFile(path, format).catch(() => null)
    if (!file) {
      report('files', 'error', `unavailable-${format}`, `Managed ${label} is missing, unreadable or exceeds 512 MiB.`)
      continue
    }
    if (book.hashes[format] && file.hash !== book.hashes[format]) {
      report('files', 'warning', `changed-${format}`, `${label} contents differ from the copy recorded by Passalibre.`)
    }
    if (file.invalidPdf) report('files', 'error', 'invalid-pdf', 'The managed file has no valid PDF header.')
    if (format === 'epub') {
      try {
        const broken = await inspectPackage(path)
        if (broken) report('files', 'warning', 'broken-references',
          `EPUB manifest or reading order contains ${broken} unresolved reference${broken === 1 ? '' : 's'}.`)
      } catch {
        report('files', 'error', 'invalid-epub', 'EPUB archive or package is unreadable, incomplete or unsupported.')
      }
    }
  }

  if (!cover) {
    report('covers', 'suggestion', 'missing-cover', 'No cover saved for this book.')
  } else {
    try {
      validateCoverImage(cover)
      const { width, height } = imageSize(cover)
      if (width < 300 || height < 400) {
        report('covers', 'suggestion', 'small-cover', `Small cover (${width} × ${height} px). Consider a larger image.`)
      }
    } catch {
      report('covers', 'warning', 'invalid-cover', 'Saved cover is unreadable or outside supported image limits.')
    }
  }
  return findings
}
