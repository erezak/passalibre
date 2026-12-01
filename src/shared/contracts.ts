export const bookIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
export const bookPageSize = 100
export const maxBookPageOffset = 1_000_000
export const maxBookQueryLength = 256
export const legacyLibraryMessage = 'This library uses an older storage layout. Back it up and create a new library.'
export const bookSorts = ['title-asc', 'title-desc', 'added-asc', 'added-desc'] as const
export type BookSort = typeof bookSorts[number]
export const defaultBookSort: BookSort = 'title-asc'
export const maxBookMetadataLength = 500
export const maxBookAuthors = 50
export type BookFormat = 'epub' | 'pdf'

export function isBookFormat(value: unknown): value is BookFormat {
  return value === 'epub' || value === 'pdf'
}

export function isBookSort(sort: unknown): sort is BookSort {
  return typeof sort === 'string' && (bookSorts as readonly string[]).includes(sort)
}

export function parseBookPageRequest(query: unknown, offset: unknown, sort: unknown = defaultBookSort) {
  if (typeof query !== 'string' || query.length > maxBookQueryLength) throw new Error('Invalid search query.')
  if (typeof offset !== 'number' || !Number.isSafeInteger(offset) || offset < 0 || offset > maxBookPageOffset) {
    throw new Error('Invalid book page offset.')
  }
  if (!isBookSort(sort)) throw new Error('Invalid book sort order.')
  return { query, offset, sort }
}

export interface BookMetadata {
  title: string
  authors: string[]
}

export function parseBookMetadata(value: unknown): BookMetadata {
  if (!value || typeof value !== 'object') throw new Error('Enter a book title and authors.')
  const { title, authors } = value as { title?: unknown; authors?: unknown }
  if (typeof title !== 'string' || !title.trim() || title.length > maxBookMetadataLength) {
    throw new Error(`Enter a title from 1 to ${maxBookMetadataLength} characters.`)
  }
  if (!Array.isArray(authors) || authors.length > maxBookAuthors || Array.from(authors).some(
    author => typeof author !== 'string' || !author.trim() || author.length > maxBookMetadataLength,
  )) {
    throw new Error(`Enter up to ${maxBookAuthors} authors with at most ${maxBookMetadataLength} characters each.`)
  }
  return { title: title.trim(), authors: authors.map(author => author.trim()) }
}

export function parseBookEditRequest(id: unknown, metadata: unknown) {
  if (typeof id !== 'string' || !bookIdPattern.test(id)) throw new Error('Invalid book ID.')
  return { id, metadata: parseBookMetadata(metadata) }
}

export interface Book extends BookMetadata {
  id: string
  importedAt: string
  hasCover: boolean
  formats: BookFormat[]
}

export interface BookPage {
  books: Book[]
  total: number
}

export const themeColorNames = ['bg', 'panel', 'surface', 'border', 'ink', 'muted', 'button', 'button-text', 'selection', 'error'] as const
export type ThemeColors = Partial<Record<typeof themeColorNames[number], string>>

export interface Theme {
  id: string
  name: string
  appearance: 'light' | 'dark'
  accent: string
  colors?: ThemeColors
  hasStylesheet?: true
}

export interface ExtensionCommand {
  id: string
  label: string
  action: 'focus-search' | 'clear-search'
}

export interface Workspace {
  bookCount: number
  themes: Theme[]
  themeId: string
  commands: ExtensionCommand[]
  extensionErrors: string[]
}

export interface ImportResult {
  imported: Book[]
  existing: Book[]
  failures: { name: string; reason: string }[]
}

export interface DesktopApi {
  workspace(): Promise<Workspace>
  bookPage(query: string, offset: number, sort?: BookSort): Promise<BookPage>
  bookDetails(id: string): Promise<Book | null>
  editBook(id: string, metadata: BookMetadata): Promise<Book>
  createBook(metadata: BookMetadata): Promise<Book>
  attachBookFile(id: string): Promise<Book | null>
  importBooks(): Promise<ImportResult>
  importFolder(recursive: boolean): Promise<ImportResult | null>
  openBook(id: string, format?: BookFormat): Promise<void>
  setTheme(id: string): Promise<void>
  openExtensionsFolder(): Promise<void>
}
