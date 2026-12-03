import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { DesktopApi } from '../shared/contracts'
import type { MetadataPluginId } from '../shared/included-plugins'
import { WorkspaceDialog } from './workspace-dialog'

export function PluginSettings({ api, plugin, close }: {
  api: DesktopApi
  plugin: { id: MetadataPluginId; name: string }
  close: () => void
}) {
  const [connected, setConnected] = useState<boolean>()
  const [browserAvailable, setBrowserAvailable] = useState(false)
  const [working, setWorking] = useState<'browser' | 'token' | 'disconnect'>()
  const [error, setError] = useState('')
  const token = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let active = true
    void api.isMetadataPluginConnected(plugin.id).then(value => {
      if (active) setConnected(value)
    }).catch(() => {
      if (active) setError('Could not load the plugin status.')
    })
    void api.isMetadataPluginBrowserSignInAvailable(plugin.id).then(value => {
      if (active) setBrowserAvailable(value)
    }).catch(() => {})
    return () => { active = false }
  }, [api, plugin.id])

  async function changeConnection(action: NonNullable<typeof working>) {
    if (working || connected === undefined) return
    const value = token.current?.value ?? ''
    if (token.current) token.current.value = ''
    setWorking(action)
    setError('')
    try {
      if (action === 'disconnect') await api.disconnectMetadataPlugin(plugin.id)
      else if (action === 'browser') await api.connectMetadataPluginWithBrowser(plugin.id)
      else await api.connectMetadataPlugin(plugin.id, value)
      setConnected(action !== 'disconnect')
    } catch (error) {
      setError(error && typeof error === 'object' && 'message' in error && typeof error.message === 'string'
        ? error.message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '')
        : 'Could not change the plugin connection.')
    } finally {
      setWorking(undefined)
    }
  }

  function submitToken(event: FormEvent) {
    event.preventDefault()
    void changeConnection('token')
  }

  function cancelSignIn() {
    void api.cancelMetadataPluginSignIn(plugin.id).catch(() => setError('Could not cancel browser sign-in.'))
  }

  return <WorkspaceDialog title={plugin.name} description="Included metadata plugin" close={working ? undefined : close} actions={
    <button type="button" className="outline" disabled={Boolean(working)} onClick={close}>Close</button>
  }>
    <form className="metadata-editor network-settings" onSubmit={submitToken}>
      <p>Searches you start send the ISBN or title and author to Hardcover. Passalibre does not change your Hardcover account.</p>
      <p role="status">{working === 'browser' ? 'Approve catalog access in your browser…' :
        connected === undefined ? 'Checking connection…' : connected ? 'Connected for this session' : 'Disconnected'}</p>
      {browserAvailable && <div className="connection-test">
        <button type="button" className="primary" disabled={Boolean(working) || connected === undefined}
          onClick={() => void changeConnection('browser')}>{connected ? 'Sign in again with Hardcover' : 'Sign in with Hardcover'}</button>
        {working === 'browser' && <button type="button" className="outline" onClick={cancelSignIn}>Cancel sign-in</button>}
      </div>}
      <fieldset disabled={Boolean(working) || connected === undefined}>
        <p>Use a personal API token from Hardcover’s Settings → API. The token is kept in memory until Passalibre quits.</p>
        <label>{connected ? 'Replacement API token' : 'API token'}
          <input ref={token} data-dialog-focus type="password" maxLength={4096} required autoComplete="off" spellCheck={false} />
        </label>
        <div className="connection-test">
          <button type="submit" className={browserAvailable ? 'outline' : 'primary'}>{working === 'token' ? 'Working…' : connected ? 'Replace token' : browserAvailable ? 'Connect with API token' : 'Connect Hardcover'}</button>
          {connected && <button type="button" className="outline"
            onClick={() => void changeConnection('disconnect')}>Disconnect</button>}
        </div>
      </fieldset>
      {error && <p className="metadata-error" role="alert">{error}</p>}
    </form>
  </WorkspaceDialog>
}
