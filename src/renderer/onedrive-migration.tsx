import { useState } from 'react'
import type { DesktopApi } from '../shared/contracts'
import { WorkspaceDialog } from './workspace-dialog'

type Folder = Awaited<ReturnType<DesktopApi['oneDriveFolders']>>[number]

export function OneDriveMigration({ api, close }: { api: DesktopApi; close: () => void }) {
  const [connected, setConnected] = useState(false)
  const [trail, setTrail] = useState<Folder[]>([])
  const [folders, setFolders] = useState<Folder[]>([])
  const [preview, setPreview] = useState<Awaited<ReturnType<DesktopApi['oneDrivePreview']>>>()
  const [result, setResult] = useState<Awaited<ReturnType<DesktopApi['oneDriveApply']>>>()
  const [working, setWorking] = useState('')
  const [error, setError] = useState('')
  const current = trail.at(-1)

  async function run(label: string, task: () => Promise<void>) {
    if (working) return
    setWorking(label)
    setError('')
    try {
      await task()
    } catch (error) {
      setError(error instanceof Error
        ? error.message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '')
        : 'Could not complete the OneDrive operation.')
    } finally {
      setWorking('')
    }
  }

  async function navigate(path: Folder[]) {
    setFolders(await api.oneDriveFolders(path.at(-1)?.id))
    setTrail(path)
    setPreview(undefined)
  }

  return <WorkspaceDialog title="OneDrive library" close={working ? undefined : close} actions={<>
    <button type="button" className="outline" data-dialog-focus disabled={Boolean(working)} onClick={close}>Close</button>
    {preview && !result && <button type="button" className="primary" disabled={Boolean(working)}
      onClick={() => void run('Copying and verifying books…', async () => setResult(await api.oneDriveApply(preview.token)))}>
      Copy and verify
    </button>}
  </>}>
    <div className="metadata-editor">
      {error && <p role="alert" className="metadata-error">{error}</p>}
      {working && <p role="status">{working}</p>}
      {!connected ? <>
        <p>Bring books from OneDrive and your local library together in one Passalibre library on OneDrive.</p>
        <button type="button" className="primary" disabled={Boolean(working)}
          onClick={() => void run('Connecting to OneDrive…', async () => {
            await api.oneDriveConnect()
            await navigate([])
            setConnected(true)
          })}>Sign in to OneDrive</button>
      </> : result ? <>
        <h3>Migration complete</h3>
        <p>{result.books} books and {result.files} files were verified in {result.folder}.</p>
      </> : preview ? <>
        <h3>Review the merge</h3>
        <p>Source · <bdi>{preview.folder}</bdi></p>
        {preview.calibre && <p>Calibre catalog detected.</p>}
        <dl>
          <dt>OneDrive ebook files</dt><dd>{preview.remoteFiles}</dd>
          <dt>Local ebook files</dt><dd>{preview.localFiles}</dd>
          <dt>Files excluded</dt><dd>{preview.skipped}</dd>
        </dl>
        {preview.possibleMatches.length > 0 && <details>
          <summary>{preview.possibleMatches.length} titles appear in both collections</summary>
          <p>Identical files are combined. Books with different files stay separate unless they share an identical format.</p>
          <ul>{preview.possibleMatches.map(title => <li key={title}><bdi>{title}</bdi></li>)}</ul>
        </details>}
        <button type="button" className="outline" disabled={Boolean(working)}
          onClick={() => { setPreview(undefined); setError('') }}>Choose a different folder</button>
      </> : <>
        <h3>Select OneDrive folder</h3>
        <p>{['OneDrive', ...trail.map(folder => folder.name)].join(' / ')}</p>
        {current && <button type="button" className="outline" disabled={Boolean(working)}
          onClick={() => void run('Loading folders…', () => navigate(trail.slice(0, -1)))}>Up one level</button>}
        {folders.length ? <ul aria-label="OneDrive folders">{folders.map(folder => <li key={folder.id}>
          <button type="button" className="outline" disabled={Boolean(working)}
            onClick={() => void run('Loading folders…', () => navigate([...trail, folder]))}><bdi>{folder.name}</bdi></button>
        </li>)}</ul> : <p>No subfolders.</p>}
        {current && <button type="button" className="primary" disabled={Boolean(working)}
          onClick={() => void run('Scanning the selected folder…', async () => setPreview(await api.oneDrivePreview(current.id)))}>
          Select this folder
        </button>}
      </>}
      {connected && <button type="button" className="outline" disabled={Boolean(working)} onClick={() => void run('Disconnecting…', async () => {
        await api.oneDriveDisconnect()
        setConnected(false)
        setPreview(undefined)
        setResult(undefined)
      })}>Disconnect OneDrive</button>}
    </div>
  </WorkspaceDialog>
}
