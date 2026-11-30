export const bookIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

export interface Book {
  id: string
  title: string
  authors: string[]
  importedAt: string
  hasCover: boolean
}

export interface Theme {
  id: string
  name: string
  appearance: 'light' | 'dark'
  accent: string
}

export interface ExtensionCommand {
  id: string
  label: string
  action: 'focus-search' | 'clear-search'
}

export interface Workspace {
  books: Book[]
  themes: Theme[]
  themeId: string
  commands: ExtensionCommand[]
  extensionErrors: string[]
}

export interface ImportResult {
  imported: Book[]
  failures: { name: string; reason: string }[]
}

export interface DesktopApi {
  workspace(): Promise<Workspace>
  books(query: string): Promise<Book[]>
  importBooks(): Promise<ImportResult>
  openBook(id: string): Promise<void>
  setTheme(id: string): Promise<void>
  openExtensionsFolder(): Promise<void>
}
