export const bookIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
export const bookPageSize = 100
export const maxBookPageOffset = 1_000_000
export const maxBookQueryLength = 256
export const legacyLibraryMessage = 'This library uses an older storage layout. Back it up and create a new library.'

export function parseBookPageRequest(query: unknown, offset: unknown) {
  if (typeof query !== 'string' || query.length > maxBookQueryLength) throw new Error('Invalid search query.')
  if (typeof offset !== 'number' || !Number.isSafeInteger(offset) || offset < 0 || offset > maxBookPageOffset) {
    throw new Error('Invalid book page offset.')
  }
  return { query, offset }
}

export interface Book {
  id: string
  title: string
  authors: string[]
  importedAt: string
  hasCover: boolean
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
  bookPage(query: string, offset: number): Promise<BookPage>
  bookDetails(id: string): Promise<Book | null>
  importBooks(): Promise<ImportResult>
  importFolder(recursive: boolean): Promise<ImportResult | null>
  openBook(id: string): Promise<void>
  setTheme(id: string): Promise<void>
  openExtensionsFolder(): Promise<void>
}
