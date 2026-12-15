import type * as ReactAPI from 'react'
import type { OfficialPluginViewProps } from '../../shared/official-plugin-runtime'
import type { WorkspaceDialog } from '../workspace-dialog'

interface SyncStatus {
  retryAt: number
  nextAutomaticAt?: number
  phase: 'waiting' | 'idle' | 'working' | 'disconnected' | 'error'
  currentBook?: { title: string; action: 'checking' | 'importing' }
  loadingShelves: boolean
  shelfProgress?: { booksLoaded: number; pagesLoaded: number; activePage: number }
  processed: number
  total: number
  revision: number
  lastSuccess?: string
  failures: string[]
  reviews: { id: string; title: string; candidates: { bookId: number; title: string; authors: string[]; isbns: string[] }[] }[]
}

export function createPluginView(React: typeof ReactAPI, Dialog: typeof WorkspaceDialog) {
  return function HardcoverSync({ open, show, close, call, refreshLibrary }: OfficialPluginViewProps) {
    const [status, setStatus] = React.useState<SyncStatus>()
    const [error, setError] = React.useState(false)
    const revision = React.useRef<number | undefined>(undefined)
    React.useEffect(() => {
      let mounted = true
      let timer: ReturnType<typeof setTimeout>
      async function update() {
        try {
          const next = await call('status') as SyncStatus
          if (!mounted) return
          if (next.revision !== (revision.current ?? 0)) refreshLibrary()
          revision.current = next.revision
          setStatus(next)
        } catch {
          if (mounted) setStatus(undefined)
        } finally {
          if (mounted) timer = setTimeout(() => void update(), 1500)
        }
      }
      void update()
      return () => { mounted = false; clearTimeout(timer) }
    }, [call, refreshLibrary])
    async function action(name: string, ...args: string[]) {
      setError(false)
      try { await call(name, ...args) } catch { setError(true) }
    }
    const coolingDown = status?.phase === 'waiting' && status.retryAt > Date.now()
    const shelf = status?.loadingShelves ? status.shelfProgress : undefined
    const pending = status?.reviews.length ?? 0
    const book = status?.phase === 'working' ? status.currentBook : undefined
    const label = status?.phase === 'working' ? 'Hardcover syncing…'
      : status?.phase === 'waiting' ? 'Hardcover · waiting to retry'
      : status?.phase === 'error' ? 'Hardcover sync issues'
      : pending ? `Hardcover · ${pending} to review` : 'Hardcover sync'
    return <>
      {status && status.phase !== 'disconnected' &&
        <button type="button" className="quiet-control" onClick={show}>{label}</button>}
      {open && <Dialog title="Hardcover sync" close={close} actions={<>
        <button type="button" className="outline" onClick={close}>Close</button>
        <button type="button" className="primary" disabled={status?.phase === 'working' || status?.phase === 'disconnected' || coolingDown}
          onClick={() => void action('retry')}>Sync now and retry matches</button>
      </>}>
        <p role="status">{status?.phase === 'disconnected' ? 'Sign in with reading access in Hardcover settings to start syncing.'
          : status?.phase === 'waiting' ? coolingDown
            ? `Hardcover rate limit reached. Manual sync is available after ${new Date(status.retryAt).toLocaleString()}.`
            : 'Manual sync is available again.'
          : status?.phase === 'working' ? status.loadingShelves ? shelf ? `Fetching Hardcover shelf page ${shelf.activePage.toLocaleString()}…` : 'Connecting to Hardcover…'
            : book?.action === 'importing' ? 'Importing books from Hardcover…'
            : status.total ? `Checking books · ${status.processed} of ${status.total}` : 'Checking the local library…'
          : label}</p>
        {status?.phase === 'working' && status.loadingShelves && <progress aria-label="Loading Hardcover shelves" />}
        {shelf && <p>{shelf.booksLoaded.toLocaleString()} {shelf.booksLoaded === 1 ? 'book' : 'books'} loaded
          {' · '}{shelf.pagesLoaded.toLocaleString()} {shelf.pagesLoaded === 1 ? 'page' : 'pages'} completed</p>}
        {book && <p dir="auto">{book.title}</p>}
        {status?.nextAutomaticAt && status.phase !== 'working' && status.phase !== 'disconnected' &&
          <p>Next automatic sync {new Date(status.nextAutomaticAt).toLocaleString()}</p>}
        {status?.lastSuccess && <p>Last successful sync {new Date(status.lastSuccess).toLocaleString()}</p>}
        {error && <p role="alert">Could not apply that sync action.</p>}
        {!!status?.failures.length && <details><summary>{status.failures.length} sync {status.failures.length === 1 ? 'issue' : 'issues'}</summary>
          <ul>{status.failures.map((failure, index) => <li key={index}>{failure}</li>)}</ul>
        </details>}
        {status?.reviews.map(review => <section key={review.id}>
          <h3>{review.title}</h3>
          <ul>{review.candidates.map(candidate => <li key={candidate.bookId}>
            <button type="button" className="outline"
              onClick={() => void action('choose', review.id, String(candidate.bookId))}>
              {candidate.title}{candidate.authors.length ? ` · ${candidate.authors.join(', ')}` : ''}
              {candidate.isbns.length ? ` · ${candidate.isbns.join(', ')}` : ` · Hardcover ID ${candidate.bookId}`}
            </button>
          </li>)}</ul>
        </section>)}
      </Dialog>}
    </>
  }
}
