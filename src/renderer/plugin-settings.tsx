import { useEffect, useState } from 'react'
import type { DesktopApi } from '../shared/contracts'
import type { MetadataPluginId } from '../shared/included-plugins'
import { WorkspaceDialog } from './workspace-dialog'

export function PluginSettings({ api, plugin, close }: {
  api: DesktopApi
  plugin: { id: MetadataPluginId; name: string }
  close: () => void
}) {
  const [connected, setConnected] = useState<boolean>()
  const [readingAuthorized, setReadingAuthorized] = useState(false)
  const [restoreFailed, setRestoreFailed] = useState(false)
  const [working, setWorking] = useState<'browser' | 'reading' | 'disconnect'>()
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    void (async () => {
      const value = await api.isMetadataPluginConnected(plugin.id)
      const canRead = value && await api.isHardcoverReadingAuthorized()
      if (active) {
        setConnected(value)
        setReadingAuthorized(canRead)
      }
    })().catch(() => {
      if (!active) return
      setConnected(false)
      setRestoreFailed(true)
      setError('Could not read your saved sign-in. You can sign in again or disconnect to clear it.')
    })
    return () => { active = false }
  }, [api, plugin.id])

  async function changeConnection(action: 'browser' | 'reading' | 'disconnect') {
    if (working || connected === undefined) return
    setWorking(action)
    setError('')
    try {
      if (action === 'disconnect') await api.disconnectMetadataPlugin(plugin.id)
      else await api.connectMetadataPluginWithBrowser(plugin.id, action === 'reading')
      setConnected(action !== 'disconnect')
      setReadingAuthorized(action === 'reading')
      setRestoreFailed(false)
    } catch (error) {
      setError(error && typeof error === 'object' && 'message' in error && typeof error.message === 'string'
        ? error.message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '')
        : 'Could not change the plugin connection.')
    } finally {
      setWorking(undefined)
    }
  }

  function cancelSignIn() {
    void api.cancelMetadataPluginSignIn(plugin.id).catch(() => setError('Could not cancel browser sign-in.'))
  }

  return <WorkspaceDialog title={plugin.name} description="Official Hardcover integration" close={working ? undefined : close} actions={
    <button type="button" className="outline" disabled={Boolean(working)} onClick={close}>Close</button>
  }>
    <div className="metadata-editor network-settings">
      <p>Metadata searches send the ISBN or title and author to Hardcover. Reading status sync needs separate authorization.</p>
      <p>Reading access starts background sync. Matched local books are added to Hardcover, and Hardcover-only books appear here as fileless entries.</p>
      <p role="status">{working === 'reading' ? 'Approve reading status access in your browser…' : working === 'browser' ? 'Approve catalog access in your browser…' :
        connected === undefined ? 'Checking connection…' : connected ? (readingAuthorized ? 'Signed in · Reading status access authorized' : 'Signed in · Metadata access') : 'Disconnected'}</p>
      <div className="connection-test">
        <button type="button" className="primary" disabled={Boolean(working) || connected === undefined}
          onClick={() => void changeConnection('browser')}>{connected ? 'Sign in again with Hardcover' : 'Sign in with Hardcover'}</button>
        <button type="button" className="outline" disabled={Boolean(working) || connected === undefined || readingAuthorized}
          onClick={() => void changeConnection('reading')}>Authorize reading status sync</button>
        {(working === 'browser' || working === 'reading') && <button type="button" className="outline" onClick={cancelSignIn}>Cancel sign-in</button>}
        {(connected || restoreFailed) && <button type="button" className="outline" disabled={Boolean(working)}
          onClick={() => void changeConnection('disconnect')}>Disconnect</button>}
      </div>
      {error && <p className="metadata-error" role="alert">{error}</p>}
    </div>
  </WorkspaceDialog>
}
