/* @jsxRuntime classic */
import type { OneDriveCopyProgress, OneDriveFolder, OneDriveMigrationResult, OneDrivePreview,
  OneDriveScanProgress, OneDriveStatus } from '../../shared/onedrive'
import type { OfficialPluginViewProps } from '../../shared/official-plugin-runtime'

export function createPluginView(
  React: typeof import('react'),
  WorkspaceDialog: typeof import('../workspace-dialog').WorkspaceDialog,
): import('react').ComponentType<OfficialPluginViewProps> {
  const { useCallback, useEffect, useState } = React

  const copyLabel = 'Copying to your library…'
  const backupLabel = 'Backing up your local library…'
  const scanLabel = 'Scanning the selected folder…'
  const scanLabels: Record<OneDriveScanProgress['phase'], string> = {
    opening: 'Opening OneDrive folder…',
    scanning: 'Scanning OneDrive subfolders…',
    calibre: 'Reading the Calibre catalog…',
    comparing: 'Comparing with your local library…',
  }

  type Folder = OneDriveFolder

  type Actions = {
    connect: () => void
    isConnected: () => boolean
    status: () => OneDriveStatus
    folders: (parent?: string) => OneDriveFolder[]
    scanProgress: () => OneDriveScanProgress | null
    preview: (folder: string) => OneDrivePreview
    copyProgress: () => OneDriveCopyProgress | null
    copyLocally: (token: string) => OneDriveMigrationResult
    endCopy: () => void
    resumeCopy: () => OneDriveMigrationResult
    backup: () => { name: string; files: number }
    disconnect: () => void
  }

  function CopyFailures({ failures }: { failures: OneDriveCopyProgress['failures'] }) {
    if (!failures?.length) return null
    return <details>
      <summary>{failures.length.toLocaleString()} file failure{failures.length === 1 ? '' : 's'}</summary>
      <ul>{failures.map(({ file, stage, reason }, index) => (
        <li key={index}><bdi>{file}</bdi> · {stage === 'download' ? 'Download' : 'Import'} · <bdi>{reason}</bdi></li>
      ))}</ul>
    </details>
  }

  function OneDriveMigration({ call, open, show, close, refreshLibrary }: OfficialPluginViewProps) {
    const invoke = useCallback(<Action extends keyof Actions>(action: Action, ...args: Parameters<Actions[Action]>) =>
      call(action, ...args) as Promise<ReturnType<Actions[Action]>>, [call])
    const [connected, setConnected] = useState<boolean>()
    const [jobs, setJobs] = useState<OneDriveStatus>()
    const [backup, setBackup] = useState<{ name: string; files: number }>()
    const [trail, setTrail] = useState<Folder[]>([])
    const [folders, setFolders] = useState<Folder[]>([])
    const [preview, setPreview] = useState<OneDrivePreview>()
    const [result, setResult] = useState<OneDriveMigrationResult>()
    const [working, setWorking] = useState('')
    const [error, setError] = useState('')
    const [scan, setScan] = useState<OneDriveScanProgress | null>(null)
    const [copy, setCopy] = useState<OneDriveCopyProgress | null>(null)
    const current = trail.at(-1)
    const scanning = working === scanLabel
    const copying = working === copyLabel
    const currentJob = jobs?.current
    const lastJob = jobs?.history[0]
    const running = currentJob?.state === 'running'
    const resumable = currentJob?.state === 'paused' || currentJob?.state === 'partial'
    const background = scanning || copying || running
    const progress = copy ?? currentJob
    const processed = progress ? progress.copied + progress.existing + progress.skipped + progress.failed : 0
    const copyCount = progress ? `${processed.toLocaleString()} / ${progress.total.toLocaleString()} files processed` : ''

    useEffect(() => {
      let active = true
      void invoke('isConnected').then(async signedIn => {
        if (!active) return
        setConnected(signedIn)
        if (signedIn) {
          const root = await invoke('folders', undefined)
          if (active) setFolders(root)
        }
      }).catch(() => {
        if (active) {
          setConnected(false)
          setError('Could not restore the OneDrive connection.')
        }
      })
      return () => { active = false }
    }, [invoke])

    useEffect(() => {
      let active = true
      let timer: ReturnType<typeof setTimeout>
      async function poll() {
        try {
          const status = await invoke('status')
          if (active) {
            setJobs(status)
            if (status.current?.state === 'running') timer = setTimeout(() => void poll(), 500)
          }
        } catch {
          // The job actions report operational errors.
        }
      }
      void poll()
      return () => { active = false; clearTimeout(timer) }
    }, [invoke, working, open])

    useEffect(() => {
      if (!scanning && !copying) return
      let active = true
      let timer: ReturnType<typeof setTimeout>
      async function poll() {
        try {
          if (copying) {
            const progress = await invoke('copyProgress')
            if (active && progress) setCopy(progress)
          } else {
            const progress = await invoke('scanProgress')
            if (active && progress) setScan(progress)
          }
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
        setCopy(null)
      }
    }, [invoke, scanning, copying])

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
      setFolders(await invoke('folders', path.at(-1)?.id))
      setTrail(path)
      setPreview(undefined)
    }

    const summary = scanning ? (scan
      ? `OneDrive · ${scan.foldersScanned.toLocaleString()} folders scanned · ${scan.filesFound.toLocaleString()} files found`
      : 'OneDrive · Starting scan…')
      : copying || running ? (progress ? `OneDrive · ${copyCount}` : 'OneDrive · Starting copy…')
      : working ? `OneDrive · ${working}`
      : resumable ? 'OneDrive · Copy can be resumed'
      : error || result?.failed || lastJob?.state === 'partial' ? 'OneDrive · Action needed'
      : result ? 'OneDrive · Copy complete'
      : preview ? 'OneDrive · Ready to review'
      : lastJob?.state === 'completed' ? 'OneDrive · Copy complete'
      : backup ? 'OneDrive · Backup complete'
      : ''
    const closeDisabled = Boolean(working) && !background

    return <>
      {summary && <button type="button" className="text-button official-plugin-status" onClick={show}>{summary}</button>}
      {open && <WorkspaceDialog title="OneDrive library" close={closeDisabled ? undefined : close} actions={<>
      <button type="button" className="outline" data-dialog-focus disabled={closeDisabled} onClick={close}>{background ? 'Hide' : 'Close'}</button>
      {!background && connected && resumable && <button type="button" className="primary" disabled={Boolean(working)}
        onClick={() => {
          close()
          void run(copyLabel, async () => {
            setResult(await invoke('resumeCopy'))
            refreshLibrary()
          })
        }}>Resume copy</button>}
      {!background && !resumable && preview && (!result || (result.failed ?? 0) > 0) && <>
        <button type="button" className="primary" disabled={Boolean(working)}
          onClick={() => {
            close()
            void run(copyLabel, async () => {
              setResult(await invoke('copyLocally', preview.token))
              refreshLibrary()
            })
          }}>Copy</button>
      </>}
    </>}>
      <div className="metadata-editor">
        {error && <p role="alert" className="metadata-error">{error}</p>}
        {(working || running) && <div role="status">
          <p>{scanning && scan ? scanLabels[scan.phase] : working || copyLabel}</p>
          {(copying || running) && <>
            <progress aria-label="OneDrive copy progress" max={progress?.total || undefined}
              value={progress?.total ? processed : undefined} />
            {progress && <>
              <p>{copyCount} · {progress.copied.toLocaleString()} copied · {progress.existing.toLocaleString()} already in library · {progress.skipped.toLocaleString()} skipped · {progress.failed.toLocaleString()} failed</p>
              {progress.currentFile && <p><bdi>{progress.currentFile}</bdi></p>}
              <CopyFailures failures={progress.failures} />
            </>}
          </>}
          {scanning && <>
            <progress aria-label="OneDrive folder scan" />
            {scan && <p>Folders scanned: {scan.foldersScanned.toLocaleString()} · Files found: {scan.filesFound.toLocaleString()}</p>}
          </>}
        </div>}
        {connected === undefined ? <p role="status">Checking your OneDrive connection…</p> : !connected ? <>
          <p>Copy books from OneDrive into your Passalibre library.</p>
          <button type="button" className="primary" disabled={Boolean(working)}
            onClick={() => void run('Connecting to OneDrive…', async () => {
              await invoke('connect')
              await navigate([])
              setConnected(true)
            })}>Sign in to OneDrive</button>
        </> : scanning ? <>
          <p>Scanning <bdi>{current?.name}</bdi>. You can keep using Passalibre and reopen this scan from the status bar.</p>
        </> : copying || running ? <>
          <p>The copy continues in the background. Open it again from the status bar.</p>
        </> : resumable ? <>
          <h3>Copy can be resumed</h3>
          <p><bdi>{currentJob.folder}</bdi> · {copyCount}</p>
          <CopyFailures failures={currentJob.failures} />
          <button type="button" className="outline" disabled={Boolean(working)}
            onClick={() => void run('Ending the saved copy…', async () => {
              await invoke('endCopy')
              setResult(undefined)
              await navigate([])
            })}>End copy and select a folder</button>
        </> : result ? <>
          <h3>{result.failed ? 'Copy finished with errors' : 'Copy complete'}</h3>
          <p>{result.books} books and {result.files} files were copied into {result.folder}.</p>
          {!!result.existing && <p>{result.existing} files already in your library.</p>}
          {!!result.skipped && <p>{result.skipped} files skipped because their format or size is unsupported locally.</p>}
          {!!result.failed && <p>{result.failed} files could not be copied.</p>}
          <CopyFailures failures={result.failures} />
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
              void run(scanLabel, async () => setPreview(await invoke('preview', current.id)))
            }}>
            Select this folder
          </button>}
        </>}
        {backup && <p role="status">Backed up {backup.name} to OneDrive ({backup.files.toLocaleString()} files).</p>}
        {connected !== undefined && !background && <button type="button" className="outline" disabled={Boolean(working)}
          onClick={() => void run(backupLabel, async () => {
            setBackup(await invoke('backup'))
            if (!connected) {
              setConnected(true)
              await navigate([])
            }
          })}>
          Back up local library to OneDrive
        </button>}
        {!!jobs?.history.length && <details>
          <summary>Recent OneDrive copy jobs</summary>
          <ul>{jobs.history.map(job => <li key={job.id}>
            <bdi>{job.folder}</bdi> · <time dateTime={job.updatedAt}>{new Date(job.updatedAt).toLocaleString()}</time> · {job.state} · {job.copied.toLocaleString()} copied · {job.failed.toLocaleString()} failed
            <CopyFailures failures={job.failures} />
          </li>)}</ul>
        </details>}
        {connected && <button type="button" className="outline" disabled={Boolean(working) || Boolean(running)} onClick={() => void run('Disconnecting…', async () => {
          await invoke('disconnect')
          setConnected(false)
          setPreview(undefined)
          setResult(undefined)
        })}>Disconnect OneDrive</button>}
      </div>
    </WorkspaceDialog>}
    </>
  }

  return OneDriveMigration
}
