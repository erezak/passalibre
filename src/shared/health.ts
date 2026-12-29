import type { AdditionalBookMetadata, Book, BookFormat } from './contracts.js'

export interface HealthBook extends Book {
  recordId: number
  lastModified: string
  additional: AdditionalBookMetadata
  hashes: Partial<Record<BookFormat, string>>
}
export const categories = {
  files: 'File integrity', duplicates: 'Duplicates', metadata: 'Metadata',
  covers: 'Covers', series: 'Series', integrations: 'Integrations',
}
export const severities = { error: 'Errors', warning: 'Warnings', suggestion: 'Suggestions' }
export interface HealthFinding {
  category: keyof typeof categories
  severity: keyof typeof severities
  code: string
  message: string
  bookIds: string[]
}
export interface HealthResult extends HealthFinding { key: string; dismissed: boolean }
export interface HealthReport {
  books: HealthBook[]
  findings: HealthResult[]
}
export interface HealthStatus {
  revision: number
  fullScan?: string
  updated?: string
  error?: string
  progress?: { full: boolean; completed: number; total: number; title?: string }
}

/** An official plugin publishes local evidence through its own bookFields namespace. */
export interface HealthCheckProvider {
  publish(bookId: string, finding: Pick<HealthFinding, 'code' | 'severity' | 'message'> | null): Promise<void>
}
