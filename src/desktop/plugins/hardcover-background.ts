import { readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import type { BookDetails, BookMetadata, ReadingStatus } from '../../shared/contracts.js'
import { isBookIsbn, normalizeIsbn } from '../../shared/metadata-lookup.js'
import type { HardcoverLibraryCandidate, HardcoverLibraryEntry, HardcoverShelfProgress } from './hardcover.js'

export interface HardcoverBackgroundHost {
  authorized(): Promise<boolean>
  remote(): Promise<{
    list(onProgress?: (progress: HardcoverShelfProgress) => void): Promise<{ accountId: number; books: HardcoverLibraryEntry[] }>
    candidates(book: { title: string; authors: string[]; identifiers: { type: string; value: string }[] }): Promise<HardcoverLibraryCandidate[]>
    put(accountId: number, bookId: number, status: ReadingStatus, expected: { userBookId: number | null; statusId: number | null }): Promise<number>
  }>
  inventory(): Promise<{ book: BookDetails; trashed: boolean; fields: Record<string, string> }[]>
  fields(bookId: string, values: Record<string, string | null>): Promise<void>
  create(metadata: BookMetadata): Promise<BookDetails>
  apply(book: BookDetails, status: ReadingStatus | null): Promise<void>
  current(book: BookDetails): Promise<boolean>
}

interface Checkpoint {
  bookId?: number
  local?: ReadingStatus | null
  remote?: number | null
  fingerprint?: string
  missing?: boolean
  removed?: boolean
  adding?: ReadingStatus
}

interface MatchReview {
  id: string
  title: string
  candidates: HardcoverLibraryCandidate[]
  account: number
  fingerprint: string
}

function checkpoint(value?: string): Checkpoint {
  try { return value ? JSON.parse(value) ?? {} : {} } catch { return {} }
}

function fingerprint(book: BookDetails) {
  return createHash('sha256').update(JSON.stringify([book.title, book.authors, book.additional.identifiers ?? []])).digest('hex')
}

function titleKey(value: string) {
  return value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
}

function identifier(book: BookDetails) {
  const value = book.additional.identifiers?.find(item => item.type.toLowerCase() === 'hardcover')?.value
  const id = Number(value)
  return Number.isSafeInteger(id) && id > 0 ? id : undefined
}

const automaticInterval = 24 * 60 * 60_000

export function createHardcoverBackground(host: HardcoverBackgroundHost, cadence?: {
  load(): Promise<{ attempt: number; retryAt: number }>
  save(attempt: number, retryAt: number): Promise<void>
}) {
  let lastAttempt = 0
  let nextAuthorizationCheck = 0
  let retryAt = 0
  const cadenceReady = cadence?.load().then(saved => {
    if (Number.isSafeInteger(saved.attempt) && saved.attempt > 0) lastAttempt = Math.min(saved.attempt, Date.now())
    if (Number.isSafeInteger(saved.retryAt) && saved.retryAt > Date.now()) {
      retryAt = saved.retryAt
      phase = 'waiting'
    }
  })
  let active = false
  let run: Promise<void> | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let lastSuccess: string | undefined
  let revision = 0
  let phase: 'waiting' | 'idle' | 'working' | 'disconnected' | 'error' = 'idle'
  let currentBook: { title: string; action: 'checking' | 'importing' } | undefined
  let shelfProgress: HardcoverShelfProgress | undefined
  let loadingShelves = false
  let processed = 0
  let total = 0
  let failures: string[] = []
  let reviews: MatchReview[] = []
  const choices = new Map<string, { id: number; account: number; fingerprint: string }>()
  let rerun = false
  let retryMisses = false
  const candidateCache = new Map<string, { expires: number; candidates: HardcoverLibraryCandidate[] }>()

  function status() {
    return { phase, currentBook, shelfProgress, loadingShelves, processed, total, failures: [...failures], reviews: [...reviews], lastSuccess, revision, retryAt,
      nextAutomaticAt: lastAttempt ? Math.max(lastAttempt + automaticInterval, retryAt) : undefined }
  }

  async function sync() {
    if (Date.now() < retryAt) return
    if (!await host.authorized()) {
      nextAuthorizationCheck = Date.now() + automaticInterval
      phase = 'disconnected'
      return
    }
    nextAuthorizationCheck = 0
    lastAttempt = Date.now()
    await cadence?.save(lastAttempt, 0)
    phase = 'working'
    processed = 0
    total = 0
    failures = []
    shelfProgress = undefined
    loadingShelves = true
    const remote = await host.remote()
    const { accountId, books } = await remote.list(progress => { shelfProgress = progress })
    loadingShelves = false
    shelfProgress = undefined
    if (!active) return
    const stateField = `sync-${accountId}`
    const local = await host.inventory()
    const retry = retryMisses
    retryMisses = false
    total = local.length
    const shelf = new Map(books.map(book => [book.bookId, book]))
    const byIsbn = new Map<string, Set<HardcoverLibraryEntry>>()
    const byTitle = new Map<string, HardcoverLibraryEntry[]>()
    for (const entry of shelf.values()) {
      const title = titleKey(entry.title)
      const sameTitle = byTitle.get(title) ?? []
      sameTitle.push(entry)
      byTitle.set(title, sameTitle)
      for (const isbn of entry.isbns) {
        const matches = byIsbn.get(isbn) ?? new Set<HardcoverLibraryEntry>()
        matches.add(entry)
        byIsbn.set(isbn, matches)
      }
    }
    const claimed = new Map<number, string>()
    const reserved = new Set<number>()
    const pending: MatchReview[] = []
    let incompleteMatching = false

    for (const { book, fields, trashed } of local) {
      const id = checkpoint(fields[stateField]).bookId ?? identifier(book)
      if (!id) continue
      if (trashed) reserved.add(id)
      else if (!claimed.has(id)) claimed.set(id, book.id)
    }
    for (const { book, trashed, fields } of local) {
      const isbnMatches = [...new Set((book.additional.identifiers ?? []).filter(isBookIsbn)
        .flatMap(({ value }) => [...(byIsbn.get(normalizeIsbn(value) ?? '') ?? [])]))]
      const localAuthors = new Set(book.authors.map(titleKey))
      const titleMatches = (byTitle.get(titleKey(book.title)) ?? [])
        .filter(candidate => candidate.authors.some(author => localAuthors.has(titleKey(author))))
      const shelfMatches = isbnMatches.length ? isbnMatches : titleMatches
      if (!active) return
      if (!trashed) currentBook = { title: book.title, action: 'checking' }
      const saved = checkpoint(fields[stateField])
      const localStatus = book.readingStatus ?? null
      let id = saved.bookId ?? identifier(book)
      try {
        if (trashed) {
          for (const candidate of shelfMatches) reserved.add(candidate.bookId)
          continue
        }
        if (!id) {
          const key = fingerprint(book)
          if (saved.missing && saved.fingerprint === key && !retry && !shelfMatches.length) continue
          let candidates: HardcoverLibraryCandidate[]
          try {
            const cached = candidateCache.get(key)
            if (isbnMatches.length === 1) candidates = isbnMatches
            else if (!retry && cached && cached.expires > Date.now()) candidates = cached.candidates
            else {
              candidates = await remote.candidates({ title: book.title, authors: book.authors, identifiers: book.additional.identifiers ?? [] })
              if (candidates.length > 1) {
                if (candidateCache.size >= 2000) candidateCache.clear()
                candidateCache.set(key, { expires: Date.now() + 10 * 60_000, candidates })
              }
            }
          } catch (error) {
            incompleteMatching = true
            throw error
          }
          if (!candidates.length) candidates = shelfMatches
          if (!active || !await host.current(book) || !active) { incompleteMatching = true; continue }
          const choice = choices.get(book.id)
          const selectedId = choice?.account === accountId && choice.fingerprint === key ? choice.id : undefined
          const preferred = candidates.filter(candidate => shelf.has(candidate.bookId))
          id = candidates.find(candidate => candidate.bookId === selectedId)?.bookId ??
            (preferred.length === 1 ? preferred[0].bookId : candidates.length === 1 ? candidates[0].bookId : undefined)
          if (!id) {
            if (candidates.length) {
              for (const candidate of candidates) reserved.add(candidate.bookId)
              pending.push({ id: book.id, title: book.title, candidates, account: accountId, fingerprint: key })
              if (fields['match-status'] !== 'Needs review') {
                await host.fields(book.id, { 'match-status': 'Needs review', 'duplicate-book-id': null })
                revision++
              }
            } else {
              await host.fields(book.id, { 'match-status': 'Not found', 'duplicate-book-id': null, [stateField]: JSON.stringify({ missing: true, fingerprint: key }) })
              revision++
            }
            continue
          }
        }
        const claimant = claimed.get(id)
        if (claimant && claimant !== book.id) {
          if (fields['match-status'] !== 'Duplicate match' || fields['duplicate-book-id'] !== claimant) {
            await host.fields(book.id, { 'match-status': 'Duplicate match', 'duplicate-book-id': claimant })
            revision++
          }
          failures.push(`${book.title}: another local entry is already linked to this Hardcover book.`)
          continue
        }
        claimed.set(id, book.id)
        const entry = shelf.get(id)
        if (!active || !await host.current(book) || !active) continue
        if (!saved.bookId) {
          await host.fields(book.id, { 'match-status': 'Matched', 'duplicate-book-id': null, [stateField]: JSON.stringify({ bookId: id }) })
        }
        choices.delete(book.id)
        if (!entry && saved.remote === undefined && !saved.removed) {
          const adding = localStatus ?? 'want-to-read'
          await host.fields(book.id, { 'match-status': 'Matched', 'duplicate-book-id': null, [stateField]: JSON.stringify({ bookId: id, local: localStatus, adding }) })
          if (!active) return
          const remoteStatusId = await remote.put(accountId, id, adding, { userBookId: null, statusId: null })
          await host.fields(book.id, { 'match-status': 'Matched', 'duplicate-book-id': null,
            [stateField]: JSON.stringify({ bookId: id, local: localStatus, remote: remoteStatusId }) })
          revision++
          continue
        }
        if (!entry) {
          if (!saved.removed) {
            await host.fields(book.id, { 'match-status': 'Removed from Hardcover', 'duplicate-book-id': null,
              [stateField]: JSON.stringify({ bookId: id, local: localStatus, remote: null, removed: true }) })
            revision++
          }
          continue
        }
        const pull = saved.removed || saved.remote === undefined || saved.remote !== entry.statusId
        let resultingStatus = localStatus
        let remoteStatusId: number | null = entry.statusId
        if (pull && saved.adding !== entry.status) {
          resultingStatus = entry.status === 'unsupported' ? null : entry.status
          if (localStatus !== resultingStatus) {
            await host.apply(book, resultingStatus)
            revision++
          }
        } else if (entry.status !== 'unsupported' && localStatus && saved.local !== localStatus) {
          remoteStatusId = await remote.put(accountId, id, localStatus, entry)
        }
        const next = JSON.stringify({ bookId: id, local: resultingStatus, remote: remoteStatusId })
        if (fields[stateField] !== next || fields['match-status'] !== 'Matched') {
          await host.fields(book.id, { 'match-status': 'Matched', 'duplicate-book-id': null, [stateField]: next })
          revision++
        }
      } catch (error) {
        if (error instanceof Error && error.name === 'HardcoverRateLimit') throw error
        const reason = error instanceof Error ? error.message : 'could not sync'
        failures.push(`${book.title}: ${reason}`)
        if (/temporarily busy|Could not reach Hardcover|could not authenticate|current network action/.test(reason)) {
          incompleteMatching = true
          break
        }
      } finally {
        currentBook = undefined
        processed++
      }
    }
    if (!incompleteMatching) {
      for (const entry of shelf.values()) {
        if (!active) return
        if (claimed.has(entry.bookId) || reserved.has(entry.bookId)) continue
        if (entry.missingTitle) {
          failures.push(`Hardcover book ${entry.bookId} has no usable title and could not be imported. Shelf entry ID ${entry.userBookId} · Account ID ${accountId}.`)
          continue
        }
        currentBook = { title: entry.title, action: 'importing' }
        try {
          const book = await host.create({
            title: entry.title, authors: entry.authors,
            additional: { identifiers: [{ type: 'hardcover', value: String(entry.bookId) },
              ...entry.isbns.slice(0, 49).map(value => ({ type: 'isbn', value }))] },
          })
          revision++
          const localStatus = entry.status === 'unsupported' ? null : entry.status
          if (localStatus) await host.apply(book, localStatus)
          await host.fields(book.id, { 'match-status': 'Matched', 'duplicate-book-id': null,
            [stateField]: JSON.stringify({ bookId: entry.bookId, local: localStatus, remote: entry.statusId }) })
        } catch (error) {
          failures.push(`${entry.title}: ${error instanceof Error ? error.message : 'could not import'}`)
        } finally {
          currentBook = undefined
        }
      }
    }
    reviews = pending
    if (!failures.length) lastSuccess = new Date().toISOString()
    phase = failures.length ? 'error' : 'idle'
  }

  function schedule(manual = false) {
    if (!active) return
    if (run) {
      if (manual) rerun = true
      return
    }
    clearTimeout(timer)
    timer = setTimeout(() => {
      run = sync().catch(async error => {
        if (error instanceof Error && error.name === 'HardcoverRateLimit' &&
          'retryAt' in error && typeof error.retryAt === 'number') {
          retryAt = error.retryAt
          phase = 'waiting'
          try {
            await cadence?.save(lastAttempt, retryAt)
          } catch {
            failures = ['Could not save the Hardcover retry time.']
          }
        } else {
          phase = 'error'
          failures = [error instanceof Error ? error.message : 'Could not sync with Hardcover.']
        }
      }).finally(() => {
        run = undefined
        const requested = rerun
        rerun = false
        schedule(requested || !lastAttempt && phase === 'waiting')
      })
    }, Math.min(2_147_483_647, Math.max(0, (manual ? 0 : lastAttempt + automaticInterval) - Date.now(), retryAt - Date.now(),
      manual ? 0 : nextAuthorizationCheck - Date.now(),
      !manual && !lastAttempt && phase === 'error' ? automaticInterval : 0)))
    timer.unref()
  }

  return {
    start() {
      active = true
      nextAuthorizationCheck = 0
      if (!cadenceReady) { schedule(); return }
      void cadenceReady.then(() => schedule(!lastAttempt)).catch(() => {
        if (active) {
          phase = 'error'
          failures = ['Could not load the Hardcover sync schedule.']
        }
      })
    },
    async stop() { active = false; clearTimeout(timer); await run },
    status,
    choose(bookId: string, bookIdRaw: string) {
      const review = reviews.find(item => item.id === bookId)
      const candidate = review?.candidates.find(item => String(item.bookId) === bookIdRaw)
      if (!review || !candidate) throw new Error('This match is no longer available.')
      choices.set(bookId, { id: candidate.bookId, account: review.account, fingerprint: review.fingerprint })
      schedule(true)
    },
    retry() {
      if (Date.now() < retryAt) return
      retryMisses = true
      schedule(true)
    },
  }
}

export function createDesktopPlugin(host: import('../official-plugin-runtime.js').OfficialPluginHost) {
  if (!host.hardcoverBackground) throw new Error('Hardcover sync is unavailable.')
  const file = join(host.profile, 'hardcover-sync-attempt')
  const sync = createHardcoverBackground(host.hardcoverBackground, {
    async load() {
      try {
        return JSON.parse(await readFile(file, 'utf8')) as { attempt: number; retryAt: number }
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { attempt: 0, retryAt: 0 }
        throw error
      }
    },
    async save(attempt, retryAt) {
      const temporary = file + '.tmp'
      await writeFile(temporary, JSON.stringify({ attempt, retryAt }), { mode: 0o600 })
      await rename(temporary, file)
    },
  })
  return {
    start: sync.start,
    stop: sync.stop,
    call(action: string, args: unknown[]) {
      switch (action) {
        case 'status': return sync.status()
        case 'retry': return sync.retry()
        case 'choose':
          if (typeof args[0] === 'string' && typeof args[1] === 'string') return sync.choose(args[0], args[1])
      }
      throw new Error('Unknown Hardcover sync action.')
    },
  }
}
