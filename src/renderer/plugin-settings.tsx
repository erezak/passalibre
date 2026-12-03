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
  const [working, setWorking] = useState(false)
  const [error, setError] = useState('')
  const token = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let active = true
    void api.isMetadataPluginConnected(plugin.id).then(value => {
      if (active) setConnected(value)
    }).catch(() => {
      if (active) setError('Could not load the plugin status.')
    })
    return () => { active = false }
  }, [api, plugin.id])

  async function changeConnection(event?: FormEvent) {
    event?.preventDefault()
    if (working || connected === undefined) return
    const disconnect = !event
    const value = token.current?.value ?? ''
    if (token.current) token.current.value = ''
    setWorking(true)
    setError('')
    try {
      if (disconnect) await api.disconnectMetadataPlugin(plugin.id)
      else await api.connectMetadataPlugin(plugin.id, value)
      setConnected(!disconnect)
    } catch (error) {
      setError(error instanceof Error
        ? error.message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '')
        : 'Could not change the plugin connection.')
    } finally {
      setWorking(false)
    }
  }

  return <WorkspaceDialog title={plugin.name} description="Included metadata plugin" close={working ? undefined : close} actions={
    <button type="button" className="outline" disabled={working} onClick={close}>Close</button>
  }>
    <form className="metadata-editor network-settings" onSubmit={event => void changeConnection(event)}>
      <p>Use your personal API token from Hardcover’s Settings → API. The token is kept in memory until Passalibre quits.</p>
      <p>Searches you start send the ISBN or title and author to Hardcover. Passalibre does not change your Hardcover account.</p>
      <p role="status">{connected === undefined ? 'Checking connection…' : connected ? 'Connected for this session' : 'Disconnected'}</p>
      <fieldset disabled={working || connected === undefined}>
        <label>{connected ? 'Replacement API token' : 'API token'}
          <input ref={token} data-dialog-focus type="password" maxLength={4096} required autoComplete="off" spellCheck={false} />
        </label>
        <div className="connection-test">
          <button type="submit" className="primary">{working ? 'Working…' : connected ? 'Replace token' : 'Connect Hardcover'}</button>
          {connected && <button type="button" className="outline" onClick={() => void changeConnection()}>Disconnect</button>}
        </div>
      </fieldset>
      {error && <p className="metadata-error" role="alert">{error}</p>}
    </form>
  </WorkspaceDialog>
}
