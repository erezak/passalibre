import { useState } from 'react'
import type { ImportDuplicate, ImportDuplicateAction } from '../shared/contracts'
import { WorkspaceDialog } from './workspace-dialog'

export function ImportReview({ duplicate, remaining, resolve, skipRemaining }: {
  duplicate: ImportDuplicate
  remaining: number
  resolve: (action: ImportDuplicateAction, id?: string) => Promise<void>
  skipRemaining: () => void
}) {
  const [selected, setSelected] = useState('')
  const [working, setWorking] = useState(false)
  const [error, setError] = useState('')
  const target = duplicate.candidates.find(candidate => candidate.id === selected)
  const action = target?.action === 'trashed' ? undefined : target?.action

  async function choose(choice: ImportDuplicateAction, id?: string) {
    if (working) return
    setWorking(true)
    setError('')
    try {
      await resolve(choice, id)
    } catch (error) {
      setError(error instanceof Error
        ? error.message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '')
        : 'Could not apply this import choice.')
    } finally {
      setWorking(false)
    }
  }

  return <WorkspaceDialog title="Possible duplicate EPUB" description={duplicate.name}
    className="import-review" close={working ? undefined : skipRemaining} actions={<>
      {remaining > 1 && <button className="outline" type="button" disabled={working} onClick={skipRemaining}>Skip remaining</button>}
      <button className="outline" type="button" disabled={working} onClick={() => void choose('skip')}>Skip file</button>
      <button className="outline" type="button" disabled={working} onClick={() => void choose('keep')}>Keep as separate book</button>
      {action && <button className="primary" type="button" disabled={working} onClick={() => void choose(action, target?.id)}>
        {action === 'attach' ? 'Attach EPUB' : 'Replace EPUB'}
      </button>}
    </>}>
    <p><strong dir="auto">{duplicate.title}</strong> <span dir="auto">by {duplicate.authors.join(', ')}</span></p>
    <p>{remaining} {remaining === 1 ? 'file' : 'files'} left to review. These entries have the same title and authors.</p>
    <label className="import-review-target">Library entry
      <select value={selected} onChange={event => setSelected(event.target.value)} disabled={working} data-dialog-focus>
        <option value="">Choose an entry</option>
        {duplicate.candidates.map(candidate => <option key={candidate.id} value={candidate.id} disabled={candidate.action === 'trashed'}>
          {candidate.title} · Record {candidate.recordId} · {candidate.action === 'replace' ? 'EPUB attached' :
            candidate.action === 'trashed' ? 'EPUB in Trash' : 'No EPUB'}
        </option>)}
      </select>
    </label>
    {action === 'replace' && <p>The previous EPUB stays in the book’s library folder. Its catalog details and cover are kept.</p>}
    {action === 'attach' && <p>The catalog details and current cover are kept. The EPUB supplies a cover if the entry has none.</p>}
    {error && <p className="metadata-error" role="alert">{error}</p>}
  </WorkspaceDialog>
}
