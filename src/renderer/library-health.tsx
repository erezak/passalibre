import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { maxTrashBatch, type Book, type BookDetails, type DesktopApi } from '../shared/contracts'
import { categories, severities, type HealthBook, type HealthReport, type HealthResult, type HealthStatus } from '../shared/health'
import { MetadataDetails } from './metadata-editor'
import { WorkspaceDialog } from './workspace-dialog'

export function useHealth(api: DesktopApi) {
  const [open, show] = useState(false)
  const [status, set] = useState<HealthStatus>({ revision: 0 })
  useEffect(() => {
    if (!api.healthStatus) return
    let active = true
    let timer: number
    async function poll() {
      const next = await api.healthStatus().catch(() => undefined)
      if (!active) return
      set(previous => {
        if (!next) return previous.error ? previous : { ...previous, progress: undefined, error: 'Library Health is unavailable.' }
        return JSON.stringify(previous) === JSON.stringify(next) ? previous : next
      })
      timer = window.setTimeout(poll, open || next?.progress ? 450 : 2500)
    }
    void poll()
    return () => { active = false; window.clearTimeout(timer) }
  }, [api, open])
  return { open, show, status, start: async () => {
    try { set(await api.scanHealth()) }
    catch { set(previous => ({ ...previous, error: 'Could not start the scan.' })) }
  } }
}

const pageSize = 24
const rank = { error: 0, warning: 1, suggestion: 2 }
const checkName = (code: string) => code.replace(/-/g, ' ').replace(/^./, c => c.toUpperCase())

export function LibraryHealth({ api, status, close, start, replace, edit, lookup, covers, merge, bulk, order, cover }: {
  api: DesktopApi; status: HealthStatus; close(): void; start(): Promise<void>
  replace(id: string, format: Book['formats'][number]): Promise<void>; edit(book: BookDetails): void; lookup(book: BookDetails): void; covers(book: BookDetails): void
  merge(ids: string[]): Promise<boolean>; bulk(books: HealthBook[]): void; order(series: string): void; cover(book: Book): ReactNode
}) {
  const [report, setReport] = useState<HealthReport>()
  const [review, setReview] = useState<BookDetails>()
  const [error, setError] = useState('')
  const [category, setCategory] = useState('')
  const [severity, setSeverity] = useState('')
  const [check, setCheck] = useState('')
  const [dismissed, setDismissed] = useState(false)
  const [offsets, setOffsets] = useState<Record<string, number>>({})
  const [page, setPage] = useState(0)
  const [selected, select] = useState(new Set<string>())
  const [reload, refresh] = useState(0)
  const list = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let live = true
    void api.healthReport().then(result => {
      if (live) { setReport(result); setError('') }
    }).catch(() => { if (live) setError('Unable to load results. Try again.') })
    return () => { live = false }
  }, [api, status.revision, reload])
  const books = useMemo(() => new Map(report?.books.map(book => [book.id, book])), [report])
  const findings = useMemo(() => report?.findings.filter(item => item.dismissed === dismissed)
    .sort((a, b) => rank[a.severity] - rank[b.severity] || a.code.localeCompare(b.code)) ?? [], [report, dismissed])
  const matching = findings.filter(item => (!category || item.category === category) && (!severity || item.severity === severity))
  const checks = new Map<string, number>()
  for (const item of matching) checks.set(item.code, (checks.get(item.code) ?? 0) + 1)
  const filtered = check ? matching.filter(item => item.code === check) : matching
  const last = Math.max(0, Math.ceil(filtered.length / pageSize) - 1)
  const index = Math.min(page, last)
  const visible = filtered.slice(index * pageSize, (index + 1) * pageSize)
  const pageIds = new Set(visible.flatMap(item => {
    const offset = offsets[item.key] ?? 0
    return item.bookIds.slice(offset, offset + pageSize)
  }))
  const ids = new Set(filtered.flatMap(item => item.bookIds))
  const chosen = [...selected].filter(id => ids.has(id))
  function reset() {
    setPage(0); setCheck(''); select(new Set()); list.current?.scrollTo?.(0, 0)
  }
  function toggle(id: string) {
    const next = new Set(chosen)
    if (!next.delete(id) && next.size < maxTrashBatch) next.add(id)
    select(next)
  }
  async function load(book: Book, action: (book: BookDetails) => void) {
    const current = await api.bookDetails(book.id).catch(() => null)
    if (current) action(current)
    else setError('Book unavailable. Refresh the results.')
  }
  async function dismiss(item: HealthResult) {
    try { await api.dismissHealth(item.key, !dismissed); refresh(n => n + 1) }
    catch { setError('Could not change this finding. Refresh the results.') }
  }
  const { progress } = status
  const timestamp = status.fullScan ? 'Last full scan ' + new Date(status.fullScan).toLocaleString() : 'Run a full scan to verify all files'
  return <WorkspaceDialog title="Library Health" className="health" close={close}
    description={report ? report.books.length.toLocaleString() + ' active books · ' + timestamp : 'Loading library…'}
    actions={<>
      <button className="outline" aria-pressed={dismissed} onClick={() => {
        reset(); setCategory(''); setSeverity(''); setDismissed(!dismissed)
      }}>{dismissed ? 'Show active' : 'Dismissed (' + (report?.findings.filter(item => item.dismissed).length ?? 0) + ')'}</button>
      <button className="primary" disabled={!!progress} onClick={start}>Run full scan</button>
      <button className="outline" onClick={close}>{progress ? 'Run in background' : 'Close'}</button>
    </>}>
    {progress && <div className="health-progress" role="status">
      <strong>{progress.full ? 'Full scan' : 'Checking changes'} · {progress.completed} of {progress.total}</strong>
      <progress value={progress.completed} max={progress.total || 1} />
      <span dir="auto">{progress.title}</span>
    </div>}
    {(error || status.error) && <div role="alert">{error || status.error}
      {error && <button className="outline" onClick={() => refresh(n => n + 1)}>Refresh</button>}</div>}
    <div className="health-summary">
      {Object.entries(categories).map(([key, label]) => {
        const count = findings.filter(item => item.category === key).length
        if (key === 'integrations' && !count && category !== key) return null
        return <button key={key} aria-pressed={key === category} onClick={() => {
          reset(); setSeverity(''); setCategory(key === category ? '' : key)
        }}>{label}<strong>{count.toLocaleString()}</strong></button>
      })}
    </div>
    <div className="health-tools">
      {Object.entries({ '': 'All', ...severities }).map(([key, label]) =>
        <button key={key} className="quiet-control" data-level={key} aria-pressed={severity === key}
          onClick={() => { reset(); setSeverity(key) }}>
          {label} {findings.filter(item => (!category || category === item.category) && (!key || key === item.severity)).length}
        </button>)}
      <select aria-label="Filter by check" value={check} onChange={event => { reset(); setCheck(event.target.value) }}>
        <option value="">All checks</option>
        {check && !checks.has(check) && <option value={check}>{checkName(check)} (0)</option>}
        {[...checks].map(([code, count]) => <option key={code} value={code}>{checkName(code)} ({count})</option>)}
      </select>
    </div>
    <div className="health-tools">
      <button className="outline" disabled={!visible.length || pageIds.size > maxTrashBatch}
        onClick={() => select(pageIds)}>Select page</button>
      <button className="outline" disabled={!chosen.length} onClick={() => select(new Set())}>Clear</button>
      <button className="primary" disabled={!chosen.length} onClick={() => {
        bulk(chosen.map(id => books.get(id)!)); select(new Set())
      }}>Fix selected ({chosen.length})…</button>
      <span>{filtered.length} findings · {index + 1} / {last + 1}</span>
      <button className="outline" disabled={!index} onClick={() => { setPage(index - 1); list.current?.scrollTo?.(0, 0) }}>Previous</button>
      <button className="outline" disabled={index === last} onClick={() => { setPage(index + 1); list.current?.scrollTo?.(0, 0) }}>Next</button>
    </div>
    <div className="health-list" ref={list}>
      {!visible.length && report && <p>{dismissed ? 'No dismissed findings here.' : 'No findings for this selection.'}</p>}
      {visible.map(item => {
        const pair = item.bookIds.length === 2 ? item.bookIds : item.bookIds.filter(id => selected.has(id))
        return <article key={item.key}>
          <header>
            <strong data-level={item.severity}>{checkName(item.severity)}</strong>
            <span>{item.message}</span>
            {item.category === 'duplicates' && <button className="outline" disabled={pair.length !== 2}
              onClick={async () => {
                if (!await merge(pair)) setError('Could not load both entries. Refresh the results.')
              }}>{pair.length === 2 ? 'Compare & merge…' : 'Select two to compare'}</button>}
            <button className="text-button" onClick={() => void dismiss(item)}>{dismissed ? 'Restore' : 'Dismiss'}</button>
          </header>
          <Group ids={item.bookIds} offset={offsets[item.key] ?? 0}
            setOffset={offset => setOffsets(current => ({ ...current, [item.key]: offset }))} render={id => {
            const book = books.get(id)!
            const { series, seriesIndex, publisher, publicationDate, languages, identifiers } = book.additional
            return <div className="health-book" key={id}>
              <input type="checkbox" aria-label={'Select ' + book.title + ' #' + book.recordId}
                checked={selected.has(id)} disabled={!selected.has(id) && chosen.length >= maxTrashBatch} onChange={() => toggle(id)} />
              {cover(book)}
              <div><strong dir="auto">{book.title || 'Untitled'}</strong> · #{book.recordId}
                <div>{book.authors.join(', ') || 'Unknown author'}</div>
                <small>{[series && series + (seriesIndex != null ? ' #' + seriesIndex : ''), publisher, publicationDate,
                  languages?.join(', '), identifiers?.filter(entry => /isbn/i.test(entry.type)).map(entry => entry.value).join(', '),
                  book.formats.join(' / ').toUpperCase()].filter(Boolean).join(' · ')}</small>
              </div>
              <div className="health-actions">
                <button className="outline" onClick={() => void load(book, setReview)}>Review</button>
                <button className="outline" onClick={() => void load(book, edit)}>Edit</button>
                {series && item.category === 'series' && <button className="outline" onClick={() => order(series)}>Series order…</button>}
                {item.category === 'covers' && <button className="outline" onClick={() => void load(book, covers)}>Find covers…</button>}
                {item.category === 'metadata' && <button className="outline" onClick={() => void load(book, lookup)}>Find metadata…</button>}
              </div>
            </div>
          }} />
        </article>
      })}
    </div>
    {review && <WorkspaceDialog title="Review book" description={review.title} className="book-details-dialog"
      close={() => setReview(undefined)} actions={<>
        {review.formats.map(format => <button key={format} className="outline" onClick={async () => {
          await replace(review.id, format)
          setReview(undefined)
        }}>Replace {format.toUpperCase()}…</button>)}
        <button className="outline" onClick={() => { edit(review); setReview(undefined) }}>Edit details</button>
        <button className="primary" onClick={() => setReview(undefined)}>Close review</button>
      </>}>
      <div className="book-details-content">
        <div className="book-summary">{cover(review)}<div>{review.authors.join(', ')} · #{review.recordId}</div></div>
        <MetadataDetails book={review} />
      </div>
    </WorkspaceDialog>}
  </WorkspaceDialog>
}

function Group({ ids, render, offset, setOffset }: {
  ids: string[]; render(id: string): ReactNode; offset: number; setOffset(value: number): void
}) {
  return <>
    {ids.slice(offset, offset + pageSize).map(render)}
    {ids.length > pageSize && <div className="health-tools">
      <button className="outline" disabled={!offset} onClick={() => setOffset(offset - pageSize)}>Earlier books</button>
      {offset + 1}–{Math.min(offset + pageSize, ids.length)} of {ids.length}
      <button className="outline" disabled={offset + pageSize >= ids.length} onClick={() => setOffset(offset + pageSize)}>More books</button>
    </div>}
  </>
}
