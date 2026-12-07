import { useEffect, useState, type ReactNode } from 'react'
import { bookPageSize, type Book, type BookPage, type DesktopApi, type ReadingShelf, type ReadingStatus } from '../shared/contracts'
import { snapshotReaderPositions } from './reader-position'
import { WorkspaceDialog } from './workspace-dialog'

export const readingStatusLabels: Record<ReadingStatus, string> = {
  'want-to-read': 'Want to Read',
  reading: 'Reading',
  finished: 'Finished',
}

const shelfLabels: Record<ReadingShelf, string> = { continue: 'Continue Reading', ...readingStatusLabels }

const emptyMessages: Record<ReadingShelf, string> = {
  continue: 'Open an EPUB in Passalibre to start reading.',
  'want-to-read': 'Mark a book Want to Read to add it here.',
  reading: 'Books you’re reading will appear here.',
  finished: 'Mark a book Finished to add it here.',
}

export function ReadingStatusSelect({ status, change }: {
  status?: ReadingStatus
  change: (status: ReadingStatus | null) => Promise<void>
}) {
  const [saving, setSaving] = useState(false)
  return <label className="reading-status">Reading status
    <select className="outline" value={status ?? ''} disabled={saving} onChange={async event => {
      const value = event.currentTarget.value as ReadingStatus | ''
      setSaving(true)
      try { await change(value || null) } finally { setSaving(false) }
    }}>
      <option value="">No status</option>
      {Object.entries(readingStatusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
    </select>
  </label>
}

export function ReadingDashboard({ load, cover, open, close }: {
  load: DesktopApi['readingShelf']
  cover: (book: Book) => ReactNode
  open: (book: Book) => void
  close: () => void
}) {
  const [shelf, setShelf] = useState<ReadingShelf>('continue')
  const [offset, setOffset] = useState(0)
  const [retry, setRetry] = useState(0)
  const [page, setPage] = useState<BookPage>()
  const [failed, setFailed] = useState(false)
  const [savedPositions] = useState(() => snapshotReaderPositions().positions)
  useEffect(() => {
    let active = true
    setPage(undefined)
    setFailed(false)
    void load(shelf, offset, shelf === 'continue' ? savedPositions.map(({ id }) => id) : undefined).then(result => {
      if (!active) return
      if (offset > 0 && result.total <= offset) setOffset(Math.floor(Math.max(0, result.total - 1) / bookPageSize) * bookPageSize)
      else setPage(result)
    }).catch(() => { if (active) setFailed(true) })
    return () => { active = false }
  }, [load, offset, retry, savedPositions, shelf])

  return <WorkspaceDialog title="Reading dashboard" className="reading-dashboard" close={close}
    actions={<>
      {page && page.total > bookPageSize && <>
        <button type="button" className="outline" disabled={offset === 0}
          onClick={() => setOffset(value => value - bookPageSize)}>Previous page</button>
        <span className="reading-dashboard-range">{offset + 1}–{offset + page.books.length} of {page.total}</span>
        <button type="button" className="outline" disabled={offset + bookPageSize >= page.total}
          onClick={() => setOffset(value => value + bookPageSize)}>Next page</button>
      </>}
      <button type="button" className="primary" onClick={close}>Close</button>
    </>}>
    <div className="reading-shelves" role="group" aria-label="Reading shelves">
      {(Object.keys(shelfLabels) as ReadingShelf[]).map(key => <button key={key} type="button" className="outline"
        aria-pressed={shelf === key} onClick={() => { setShelf(key); setOffset(0) }}>{shelfLabels[key]}</button>)}
    </div>
    {failed ? <><p role="alert">Could not load this shelf.</p>
      <button className="outline" onClick={() => setRetry(value => value + 1)}>Retry</button></> :
      !page ? <p role="status">Loading books…</p> : !page.total ? <p>{emptyMessages[shelf]}</p> :
        <ul className="reading-shelf-results" aria-label={shelfLabels[shelf]}>
          {page.books.map(book => <li key={book.id}>
            <button type="button" className="outline reading-shelf-book" onClick={() => open(book)}>
              {cover(book)}
              <span><strong dir="auto">{book.title}</strong>
                <small dir="auto">{book.authors.join(', ')}</small>
                <span>{book.formats.includes('epub') ?
                  (shelf === 'continue' || (book.readingStatus === 'reading' && savedPositions.some(({ id }) => id === book.id)) ? 'Resume reading' : 'Read EPUB')
                  : 'Book details'}</span>
              </span>
            </button>
          </li>)}
        </ul>}
  </WorkspaceDialog>
}
