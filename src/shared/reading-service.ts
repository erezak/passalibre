import type { ReadingStatus } from './contracts.js'

export const readingServiceApiVersion = 1

export interface ReadingServiceBook {
  id: string
  title: string
  authors: readonly string[]
  identifiers: readonly { type: string; value: string }[]
  status: ReadingStatus | null
  lastReadAt?: string
}

export interface ReadingEvent {
  kind: 'book-opened' | 'status-changed'
  book: ReadingServiceBook
  previousStatus: ReadingStatus | null
  source: 'local' | string
}

export type ReadingSyncDirection = 'push' | 'pull'
export type RemoteReadingStatus = ReadingStatus | 'unsupported' | null

export interface ReadingServiceReview {
  remoteTitle: string
  remoteStatus: RemoteReadingStatus
  apply(direction: ReadingSyncDirection): Promise<ReadingStatus | null>
}

export interface ReadingService {
  preview(book: ReadingServiceBook): Promise<ReadingServiceReview>
  onReadingEvent?(event: ReadingEvent): void | Promise<void>
}

export interface ReadingSyncPreview {
  token: string
  localStatus: ReadingStatus | null
  remoteTitle: string
  remoteStatus: RemoteReadingStatus
}
