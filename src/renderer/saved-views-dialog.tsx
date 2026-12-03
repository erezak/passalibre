import { useLayoutEffect, useRef, useState } from 'react'
import { maxSavedViewName, maxSavedViews, savedViewNameKey, type SavedLibraryView } from './saved-library-views'
import { WorkspaceDialog } from './workspace-dialog'

export function SavedViewsDialog({ views, active, canOpen, change, open, close }: {
  views: SavedLibraryView[]
  active: Omit<SavedLibraryView, 'name'>
  canOpen: boolean
  change: (views: SavedLibraryView[]) => void
  open: (view: SavedLibraryView) => void
  close: () => void
}) {
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const atLimit = views.length >= maxSavedViews
  const nameInput = useRef<HTMLInputElement>(null)
  const focusAfterRemoval = useRef(false)

  useLayoutEffect(() => {
    if (!focusAfterRemoval.current) return
    focusAfterRemoval.current = false
    nameInput.current?.focus()
  }, [views])

  function update(next: SavedLibraryView[]) {
    try {
      change(next)
      setError('')
      return true
    } catch {
      setError('Could not save changes to this profile. Try again.')
      return false
    }
  }

  return <WorkspaceDialog title="Saved views" description="Save the current query, filters, sort, and layout. Open a saved view in a new tab."
    close={close} actions={<button type="button" className="outline" onClick={close}>Close</button>}>
    <form className="metadata-editor" onSubmit={event => {
      event.preventDefault()
      const label = name.trim()
      if (!label || atLimit) return
      if (views.some(view => savedViewNameKey(view.name) === savedViewNameKey(label))) {
        setError('A saved view already uses that name.')
        return
      }
      if (update([...views, { ...active, name: label }])) setName('')
    }}>
      <label>View name
        <input ref={nameInput} value={name} maxLength={maxSavedViewName} disabled={atLimit} data-dialog-focus
          onChange={event => { setName(event.target.value); setError('') }} />
      </label>
      <button type="submit" className="primary" disabled={!name.trim() || atLimit}>Save current view</button>
    </form>
    {error && <p role="alert" className="saved-view-error">{error}</p>}
    {atLimit && <p>Remove a saved view to save another.</p>}
    {!canOpen && <p>Close a workspace tab to open a saved view.</p>}
    {views.length === 0 ? <p>No saved views yet.</p> :
      <ul className="saved-view-list" aria-label="Saved library views">
        {views.map(view => <li key={view.name}>
          <strong dir="auto">{view.name}</strong>
          <button type="button" className="outline" aria-label={`Open ${view.name}`} disabled={!canOpen} onClick={() => open(view)}>Open</button>
          <button type="button" className="outline" aria-label={`Remove ${view.name}`}
            onClick={() => {
              focusAfterRemoval.current = true
              if (!update(views.filter(item => item !== view))) focusAfterRemoval.current = false
            }}>Remove</button>
        </li>)}
      </ul>}
  </WorkspaceDialog>
}
