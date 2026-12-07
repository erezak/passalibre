import { useState } from 'react'
import type { DesktopApi } from '../shared/contracts'
import { portableWorkspaceKeys } from '../shared/library-backup'
import { WorkspaceDialog } from './workspace-dialog'

export async function loadRestoredWorkspace(api: DesktopApi) {
  if (!api.restoredWorkspace) return
  // Keep the imported state independent of subsequent edits in this profile.
  const marker = 'passalibre.restored-workspace.v1'
  if (window.localStorage.getItem(marker) === '1') return
  const state = await api.restoredWorkspace()
  if (!state) return
  for (const key of portableWorkspaceKeys) {
    if (state[key] !== undefined && window.localStorage.getItem(key) === null) {
      window.localStorage.setItem(key, state[key])
    }
  }
  window.localStorage.setItem(marker, '1')
}

export function LibraryBackup({ api, close }: { api: DesktopApi; close: () => void }) {
  const [working, setWorking] = useState<'backup' | 'restore' | 'open'>()
  const [result, setResult] = useState<{ kind: 'backup' | 'restore'; path: string }>()
  const [error, setError] = useState('')

  async function run(kind: 'backup' | 'restore') {
    setWorking(kind)
    setError('')
    try {
      const path = kind === 'backup' ? await api.createLibraryBackup(Object.fromEntries(
        portableWorkspaceKeys.flatMap(key => {
          const value = window.localStorage.getItem(key)
          return value === null ? [] : [[key, value]]
        }),
      )) : await api.restoreLibraryBackup()
      if (path) setResult({ kind, path })
    } catch (cause) {
      setError(cause instanceof Error ? cause.message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '') :
        'Could not complete the library operation.')
    } finally {
      setWorking(undefined)
    }
  }

  async function openRestored() {
    setWorking('open')
    setError('')
    try {
      await api.openRestoredLibrary()
    } catch {
      setError('Could not open the restored library.')
      setWorking(undefined)
    }
  }

  return <WorkspaceDialog title="Library backup" close={working ? undefined : close}
    actions={<button type="button" className="primary" disabled={!!working} onClick={close}>Done</button>}>
    <p>Back up your catalog, books, and reading workspace to a new folder.</p>
    <p>Restoring creates a separate library you can open after verification.</p>
    <div className="library-backup-actions">
      <button type="button" className="outline" disabled={!!working} onClick={() => void run('backup')}>Back up library…</button>
      <button type="button" className="outline" disabled={!!working} onClick={() => void run('restore')}>Restore to a new location…</button>
    </div>
    {working && <p role="status">{working === 'backup' ? 'Creating backup…' :
      working === 'restore' ? 'Verifying and restoring backup…' : 'Opening restored library…'}</p>}
    {result && <div className="library-backup-result">
      <p role="status">{result.kind === 'backup' ? 'Backup created.' : 'Restore verified.'} <span dir="auto">{result.path}</span></p>
      {result.kind === 'restore' && <button type="button" className="outline" disabled={!!working}
        onClick={() => void openRestored()}>Restart into restored library</button>}
    </div>}
    {error && <p className="metadata-error" role="alert">{error}</p>}
  </WorkspaceDialog>
}
