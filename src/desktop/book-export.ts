import { basename, join } from 'node:path'
import { bookExportStem } from '../library/book-storage.js'
import type { BookExportOptions, BookExportResult, BookFormat } from '../shared/contracts.js'
import type { LibraryClient } from './library-client.js'
import { bookExportDestination, createBookExportDirectory, saveBookCopy, saveBookSidecar } from './save-book-copy.js'
import { bookMetadataOpf } from './book-export-metadata.js'

const preferredFormats: BookFormat[] = ['epub', 'pdf']
const coverExtensions = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/gif': '.gif', 'image/webp': '.webp' } as const

function selectedFormats(formats: BookFormat[], choice: BookExportOptions['format']): BookFormat[] {
  if (choice === 'all') return formats
  if (choice === 'preferred') return preferredFormats.filter(format => formats.includes(format)).slice(0, 1)
  return formats.includes(choice) ? [choice] : []
}

function reason(error: unknown, fallback: string) {
  if ((error as NodeJS.ErrnoException | undefined)?.code === 'EEXIST') return 'An export folder already exists for this book.'
  return error instanceof Error && !(error as NodeJS.ErrnoException).code ? error.message : fallback
}

export async function exportSelectedBooks(
  client: Pick<LibraryClient, 'call'>,
  ids: string[],
  options: BookExportOptions,
  destination: string,
  libraryFolder: string,
): Promise<BookExportResult> {
  const root = await bookExportDestination(destination, libraryFolder)
  const result: BookExportResult = { books: 0, files: 0, failures: [] }
  for (const id of ids) {
    const before = result.files
    let title = 'Selected book'
    try {
      const book = await client.call('bookDetails', id)
      if (!book) throw new Error('This book is no longer in the active library.')
      title = book.title
      const formats = selectedFormats(book.formats, options.format)
      if (!formats.length) {
        const missing = 'No active file matches the export format.'
        if (!options.includeMetadata && !options.includeCover) throw new Error(missing)
        if (options.format === 'epub' || options.format === 'pdf') result.failures.push({ name: title, reason: missing })
        if (!options.includeMetadata && !book.hasCover) throw new Error('No catalog cover is available.')
      }
      const stem = bookExportStem(title, book.recordId)
      const folder = options.layout === 'folders' ? await createBookExportDirectory(root, stem, libraryFolder) : root
      const path = (suffix: string) => join(folder, stem + suffix)
      async function write(label: string, job: () => Promise<void>) {
        try {
          await job()
          result.files++
        } catch (error) {
          result.failures.push({ name: title + ' · ' + label, reason: reason(error, 'Could not copy this file.') })
        }
      }
      for (const format of formats) {
        await write(format.toUpperCase(), async () => {
          const source = await client.call('original', id, format)
          await saveBookCopy(source, path('.' + format), libraryFolder)
        })
      }
      let coverName: string | undefined
      if (options.includeCover) {
        await write('Cover', async () => {
          const cover = book.hasCover ? await client.call('cover', id, book.coverRevision ?? 0) : undefined
          if (!cover) throw new Error('No catalog cover is available.')
          const extension = coverExtensions[cover.mime]
          if (!extension) throw new Error('The catalog cover type is unsupported.')
          const target = path(extension)
          await saveBookSidecar(cover.bytes, target, libraryFolder)
          coverName = basename(target)
        })
      }
      if (options.includeMetadata) {
        await write('OPF metadata', () => saveBookSidecar(bookMetadataOpf(book, coverName), path('.opf'), libraryFolder))
      }
    } catch (error) {
      result.failures.push({ name: title, reason: reason(error, 'Could not prepare this book for export.') })
    }
    if (result.files > before) result.books++
  }
  return result
}
