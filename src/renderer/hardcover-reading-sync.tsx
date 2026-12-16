import { useEffect, useState } from 'react'
import type { DesktopApi } from '../shared/contracts'
import type { ReadingSyncDirection, ReadingSyncPreview, RemoteReadingStatus } from '../shared/reading-service'
import { readingStatusLabels } from './reading-dashboard'
import { WorkspaceDialog } from './workspace-dialog'

function statusLabel(status: RemoteReadingStatus) {
  if (status === 'unsupported') return 'Unsupported status'
  return status ? readingStatusLabels[status] : 'No status'
}

function errorText(error: unknown, fallback: string) {
  return error && typeof error === 'object' && 'message' in error && typeof error.message === 'string'
    ? error.message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '') || fallback
    : fallback
}

export function HardcoverReadingSync({ api, id, title, close, settings, synced }: {
  api: Pick<DesktopApi, 'previewReadingSync' | 'applyReadingSync'>
  id: string
  title: string
  close: () => void
  settings: () => void
  synced: (direction: ReadingSyncDirection, result: Awaited<ReturnType<DesktopApi['applyReadingSync']>>) => void
}) {
  const [preview, setPreview] = useState<ReadingSyncPreview>()
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [applying, setApplying] = useState(false)

  useEffect(() => {
    let active = true
    void api.previewReadingSync('hardcover', id).then(result => {
      if (active) setPreview(result)
    }).catch(error => {
      if (active) setError(errorText(error, 'Could not check the Hardcover reading status.'))
    })
    return () => { active = false }
  }, [api, id, attempt])

  const supported = preview && preview.remoteStatus !== 'unsupported'
  const different = preview && preview.localStatus !== preview.remoteStatus
  const canPush = supported && different && preview.localStatus !== null
  const canPull = supported && different && preview.remoteStatus !== null

  async function apply(direction: ReadingSyncDirection) {
    if (!preview || applying || (direction === 'push' ? !canPush : !canPull)) return
    setApplying(true)
    try {
      const result = await api.applyReadingSync('hardcover', preview.token, direction)
      synced(direction, result)
    } catch (error) {
      setPreview(undefined)
      setError(errorText(error, 'Could not sync the reading status.'))
      setApplying(false)
    }
  }

  return <WorkspaceDialog title="Hardcover reading status" description={title} className="hardcover-reading-sync"
    close={applying ? undefined : close} actions={<>
      <button type="button" className="outline" data-dialog-focus disabled={applying} onClick={close}>Close</button>
      {preview && <>
        <button type="button" className="outline" disabled={applying || !canPull}
          onClick={() => void apply('pull')}>Copy to Passalibre</button>
        <button type="button" className="primary" disabled={applying || !canPush}
          onClick={() => void apply('push')}>Send to Hardcover</button>
      </>}
    </>}>
    {error ? <>
      <p role="alert" className="metadata-error">{error}</p>
      <div className="hardcover-reading-actions">
        <button type="button" className="outline" onClick={() => { setError(''); setAttempt(value => value + 1) }}>
          Review again
        </button>
        {/authorize|sign in|session expired/i.test(error) &&
          <button type="button" className="outline" onClick={settings}>Hardcover settings…</button>}
      </div>
    </> : !preview ? <p role="status">Checking this book’s ISBN and reading status on Hardcover…</p> : <>
      <p>ISBN matched <strong dir="auto">{preview.remoteTitle}</strong> on Hardcover.</p>
      <dl>
        <div><dt>Passalibre</dt><dd>{statusLabel(preview.localStatus)}</dd></div>
        <div><dt>Hardcover</dt><dd>{statusLabel(preview.remoteStatus)}</dd></div>
      </dl>
      {applying ? <p role="status">Syncing reading status…</p> :
        preview.remoteStatus === 'unsupported' ? <p>This Hardcover status has no Passalibre equivalent.</p> :
        !different ? <p>Both apps have the same reading status.</p> :
        <p>Choose which app should receive the other app’s status.</p>}
    </>}
  </WorkspaceDialog>
}
