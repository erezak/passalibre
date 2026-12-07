import { randomUUID } from 'node:crypto'
import type { BookDetails } from '../shared/contracts.js'
import type { ReadingEvent, ReadingService, ReadingServiceBook, ReadingServiceReview,
  ReadingSyncDirection, ReadingSyncPreview } from '../shared/reading-service.js'

type Provider = {
  load(): Promise<ReadingService>
  enabled(): boolean
  eventsAllowed?(): boolean
}

const previewLifetime = 5 * 60_000

export function readingServiceBook(book: BookDetails): ReadingServiceBook {
  return {
    id: book.id, title: book.title, authors: book.authors, identifiers: book.additional.identifiers ?? [],
    status: book.readingStatus ?? null, lastReadAt: book.lastReadAt,
  }
}

export function createReadingServices(providers: ReadonlyMap<string, Provider>, getBook: (id: string) => Promise<BookDetails | null>) {
  let pending: { service: string; token: string; expires: number; book: ReadingServiceBook; review: ReadingServiceReview } | undefined

  function requireProvider(service: string) {
    const provider = providers.get(service)
    if (!provider?.enabled()) throw new Error('Install and enable the reading service first.')
    return provider
  }

  return {
    hasEventSubscribers: () => [...providers.values()].some(provider => provider.enabled() && provider.eventsAllowed?.()),
    invalidate() { pending = undefined },
    async preview(service: string, id: string): Promise<ReadingSyncPreview> {
      pending = undefined
      const provider = requireProvider(service)
      const book = await getBook(id)
      if (!book) throw new Error('This book is no longer in the library.')
      const snapshot = readingServiceBook(book)
      const review = await (await provider.load()).preview(snapshot)
      const token = randomUUID()
      pending = { service, token, expires: Date.now() + previewLifetime, book: snapshot, review }
      return { token, localStatus: snapshot.status, remoteTitle: review.remoteTitle, remoteStatus: review.remoteStatus }
    },
    async apply(service: string, token: string, direction: ReadingSyncDirection) {
      requireProvider(service)
      const selection = pending
      if (!selection || selection.service !== service || selection.token !== token || selection.expires <= Date.now()) {
        throw new Error('Preview the reading status again.')
      }
      pending = undefined
      const book = await getBook(selection.book.id)
      if (!book || JSON.stringify(readingServiceBook(book)) !== JSON.stringify(selection.book)) {
        throw new Error('The local book changed. Preview its reading status again.')
      }
      const status = await selection.review.apply(direction)
      return { book, status }
    },
    async emit(event: ReadingEvent) {
      await Promise.allSettled([...providers].flatMap(([id, provider]) => {
        if (id === event.source || !provider.enabled() || !provider.eventsAllowed?.()) return []
        return [Promise.resolve().then(async () => {
          const service = await provider.load()
          if (provider.enabled() && provider.eventsAllowed?.()) {
            await service.onReadingEvent?.(structuredClone(event))
          }
        })]
      }))
    },
  }
}
