import { useEffect, useState } from 'react'
import type { OneDriveScanProgress } from '../shared/onedrive'
import type { DesktopApi } from '../shared/contracts'
import { WorkspaceDialog } from './workspace-dialog'

const scanLabel = 'Scanning the selected folder…'
const scanLabels: Record<OneDriveScanProgress['phase'], string> = {
  opening: 'Opening OneDrive folder…',
  scanning: 'Scanning OneDrive subfolders…',
  calibre: 'Reading the Calibre catalog…',
  comparing: 'Comparing with your local library…',
}

type Folder = Awaited<ReturnType<DesktopApi['oneDriveFolders']>>[number]

export function OneDriveMigration({ api, open, show, close, refreshLibrary }: {
  api: DesktopApi; open: boolean; show: () => void; close: () => void; refreshLibrary: () => void
}) {
  const [connected, setConnected] = useState(false)
  const [trail, setTrail] = useState<Folder[]>([])
  const [folders, setFolders] = useState<Folder[]>([])
  const [preview, setPreview] = useState<Awaited<ReturnType<DesktopApi['oneDrivePreview']>>>()
  const [result, setResult] = useState<Awaited<ReturnType<DesktopApi['oneDriveCopyLocally']>>>()
  const [working, setWorking] = useState('')
  const [error, setError] = useState('')
  const [scan, setScan] = useState<OneDriveScanProgress | null>(null)
  const current = trail.at(-1)
  const scanning = working === scanLabel

  useEffect(() => {
    if (!scanning) return
    let active = true
    let timer: ReturnType<typeof setTimeout>
    async function poll() {
      try {
        const progress = await api.oneDriveScanProgress()
        if (active) setScan(progress)
      } catch {
        // The preview request reports actionable errors.
      }
      if (active) timer = setTimeout(() => void poll(), 300)
    }
    void poll()
    return () => {
      active = false
      clearTimeout(timer)
      setScan(null)
    }
  }, [api, scanning])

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

  const summary = scanning ? (scan
    ? `OneDrive · ${scan.foldersScanned.toLocaleString()} folders scanned · ${scan.filesFound.toLocaleString()} files found`
    : 'OneDrive · Starting scan…')
    : working ? `OneDrive · ${working}`
    : error ? 'OneDrive · Action needed'
    : result ? 'OneDrive · Copy complete'
    : preview ? 'OneDrive · Ready to review'
    : ''
  const closeDisabled = Boolean(working) && !scanning

  return <>
    {summary && <button type="button" className="text-button onedrive-status" onClick={show}>{summary}</button>}
    {open && <WorkspaceDialog title="OneDrive library" close={closeDisabled ? undefined : close} actions={<>
    <button type="button" className="outline" data-dialog-focus disabled={closeDisabled} onClick={close}>{scanning ? 'Hide' : 'Close'}</button>
    {preview && (!result || (result.failed ?? 0) > 0) && <>
      <button type="button" className="primary" disabled={Boolean(working)}
        onClick={() => void run('Copying to your library…', async () => {
          setResult(await api.oneDriveCopyLocally(preview.token))
          refreshLibrary()
        })}>Copy</button>
    </>}
  </>}>
    <div className="metadata-editor">
      {error && <p role="alert" className="metadata-error">{error}</p>}
      {working && <div role="status">
        <p>{scanning && scan ? scanLabels[scan.phase] : working}</p>
        {scanning && <>
          <progress aria-label="OneDrive folder scan" />
          {scan && <p>Folders scanned: {scan.foldersScanned.toLocaleString()} · Files found: {scan.filesFound.toLocaleString()}</p>}
        </>}
      </div>}
      {!connected ? <>
        <p>Copy books from OneDrive into your Passalibre library.</p>
        <button type="button" className="primary" disabled={Boolean(working)}
          onClick={() => void run('Connecting to OneDrive…', async () => {
            await api.oneDriveConnect()
            await navigate([])
            setConnected(true)
          })}>Sign in to OneDrive</button>
      </> : scanning ? <>
        <p>Scanning <bdi>{current?.name}</bdi>. You can keep using Passalibre and reopen this scan from the status bar.</p>
      </> : result ? <>
        <h3>{result.failed ? 'Copy finished with errors' : 'Copy complete'}</h3>
        <p>{result.books} books and {result.files} files were copied into {result.folder}.</p>
        {!!result.existing && <p>{result.existing} files already in your library.</p>}
        {!!result.skipped && <p>{result.skipped} files skipped because their format or size is unsupported locally.</p>}
        {!!result.failed && <p>{result.failed} files could not be copied. Choose Copy to retry.</p>}
      </> : preview ? <>
        <h3>Review the merge</h3>
        <p>Copy adds EPUB and PDF books to your Passalibre library.</p>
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
          onClick={() => {
            close()
            void run(scanLabel, async () => setPreview(await api.oneDrivePreview(current.id)))
          }}>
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
  </WorkspaceDialog>}
  </>
}
