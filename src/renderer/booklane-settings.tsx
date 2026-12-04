import { useState } from 'react'
import type { BooklaneMatch } from '../shared/booklane-progress'
import type { DesktopApi } from '../shared/contracts'
import { applyBooklanePositions, exportReaderPositions, loadReaderPosition } from './reader-position'
import { WorkspaceDialog } from './workspace-dialog'

function currentLocation({ id, sha256 }: BooklaneMatch) {
  const location = loadReaderPosition(id)
  return location?.sourceKey === sha256 ? location : undefined
}

interface ReviewRow {
  match: BooklaneMatch
  localSection?: number
}

export function BooklaneSettings({ api, close }: { api: DesktopApi; close: () => void }) {
  const [review, setReview] = useState<{ rows: ReviewRow[]; unchanged: number; unmatched: number }>()
  const [selected, setSelected] = useState(new Set<string>())
  const [working, setWorking] = useState(false)
  const [notice, setNotice] = useState<{ text: string; error?: boolean }>()

  async function run(action: () => Promise<void>) {
    if (working) return
    setWorking(true)
    setNotice(undefined)
    try {
      await action()
    } catch (error) {
      const text = error instanceof Error
        ? error.message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '')
        : 'Could not exchange reading progress.'
      setNotice({ text, error: true })
    } finally {
      setWorking(false)
    }
  }

  async function openProgress() {
    setReview(undefined)
    const result = await api.openBooklaneProgress()
    if (!result) return
    const rows = result.matches.flatMap(match => {
      const localSection = currentLocation(match)?.index
      return localSection === match.section ? [] : [{ match, localSection }]
    })
    setReview({ rows, unmatched: result.unmatched, unchanged: result.matches.length - rows.length })
    setSelected(new Set(rows.filter(row => row.localSection === undefined).map(row => row.match.id)))
  }

  async function apply() {
    const rows = review?.rows.filter(row => selected.has(row.match.id)) ?? []
    const fresh = await api.recheckBooklaneProgress(rows.map(({ match }) => match.source))
    const verified = new Map(fresh.matches.map(match => [match.id, match]))
    const safe = rows.flatMap(({ match, localSection }) => {
      const checked = verified.get(match.id)
      return checked?.sha256 === match.sha256 && checked.section === match.section && currentLocation(match)?.index === localSection ? [match] : []
    })
    const count = applyBooklanePositions(safe)
    setReview(undefined)
    const skipped = rows.length - safe.length
    setNotice({ text: `Applied ${count} reading ${count === 1 ? 'position' : 'positions'}.${skipped
      ? ` Skipped ${skipped} because the EPUB or local section changed. Open the file again to review.` : ''}` })
  }

  async function exportProgress() {
    const result = await api.exportBooklaneProgress(exportReaderPositions())
    if (!result) return
    const text = result.saved
      ? `Exported ${result.saved} reading ${result.saved === 1 ? 'position' : 'positions'}.`
      : 'There are no positions for matching EPUB editions to export.'
    setNotice({ text: result.skipped ? `${text} Skipped ${result.skipped} unavailable or ambiguous editions.` : text })
  }

  return <WorkspaceDialog title="Booklane reading progress" description="Included plugin" close={working ? undefined : close} actions={<>
    {review && <button type="button" className="primary" disabled={working || selected.size === 0} onClick={() => void run(apply)}>
      Apply selected positions
    </button>}
    <button type="button" className="outline" disabled={working} onClick={close}>Close</button>
  </>}>
    <p>Exchange reading sections with Booklane. Matches use ISBN first, then title, authors and edition, then EPUB fingerprint.</p>
    <div className="connection-test">
      <button type="button" className="outline" data-dialog-focus disabled={working} onClick={() => void run(openProgress)}>Open progress file…</button>
      <button type="button" className="outline" disabled={working} onClick={() => void run(exportProgress)}>Export reading progress…</button>
    </div>
    {working && <p role="status">Checking reading progress…</p>}
    {notice && <p className={notice.error ? 'metadata-error' : ''} role={notice.error ? 'alert' : 'status'}>{notice.text}</p>}
    {review && <section aria-label="Reading progress preview">
      <p role="status">{review.unchanged} at the same section. {review.unmatched} without a unique EPUB match or verified section.</p>
      {review.rows.length > 0 && <fieldset disabled={working} className="booklane-review">
        <legend>Choose positions to apply</legend>
        {review.rows.map(({ match, localSection }) =>
          <label key={match.id} className="booklane-check">
            <input type="checkbox" checked={selected.has(match.id)} onChange={event => {
              const next = new Set(selected)
              if (event.target.checked) next.add(match.id)
              else next.delete(match.id)
              setSelected(next)
            }} />
            <span dir="auto">{match.title} · Section {match.section + 1} · {match.method === 'isbn' ? 'ISBN match' : match.method === 'edition' ? 'Edition match' : 'Exact file match'}
              {localSection === undefined ? '' : ` · Current section ${localSection + 1}`}</span>
          </label>
        )}
      </fieldset>}
    </section>}
  </WorkspaceDialog>
}
