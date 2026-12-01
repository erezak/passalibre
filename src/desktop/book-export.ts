import { join } from 'node:path'
import { bookExportStem } from '../library/book-storage.js'
import type { BookExportOptions, BookExportResult, BookFormat } from '../shared/contracts.js'
import type { LibraryClient } from './library-client.js'
import { bookExportDestination, createBookExportDirectory, saveBookCopy } from './save-book-copy.js'

const preferredFormats: BookFormat[] = ['epub', 'pdf']

function selectedFormats(formats: BookFormat[], choice: BookExportOptions['format']): BookFormat[] {
  if (choice === 'all') return formats
  if (choice === 'preferred') return preferredFormats.filter(format => formats.includes(format)).slice(0, 1)
  return formats.includes(choice) ? [choice] : []
}

function reason(error: unknown, fallback: string) {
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
      if (!formats.length) throw new Error('No active file matches the export format.')
      const stem = bookExportStem(title, book.recordId)
      const folder = options.layout === 'folders' ? await createBookExportDirectory(root, stem, libraryFolder) : root
      const path = (suffix: string) => join(folder, stem + suffix)
      for (const format of formats) {
        try {
          const source = await client.call('original', id, format)
          await saveBookCopy(source, path('.' + format), libraryFolder)
          result.files++
        } catch (error) {
          result.failures.push({ name: title + ' · ' + format.toUpperCase(), reason: reason(error, 'Could not copy this file.') })
        }
      }
    } catch (error) {
      result.failures.push({ name: title, reason: reason(error, 'Could not prepare this book for export.') })
    }
    if (result.files > before) result.books++
  }
  return result
}
