import { useEffect, useState } from 'react'
import type { DesktopApi } from '../shared/contracts'
import { parseNetworkProxy, type NetworkProxy } from '../shared/network-proxy'
import { WorkspaceDialog } from './workspace-dialog'
import { includedMetadataPlugins, type MetadataPluginId } from '../shared/included-plugins'

function message(error: unknown, fallback: string) {
  return error && typeof error === 'object' && 'message' in error && typeof error.message === 'string'
    ? error.message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '') || fallback : fallback
}

export function NetworkSettings({ api, close, openPlugin, openAndroidSync, openBooklane }: {
  api: DesktopApi; close: () => void; openPlugin: (id: MetadataPluginId) => void; openAndroidSync: () => void; openBooklane: () => void
}) {
  const [stored, setStored] = useState<NetworkProxy>()
  const [mode, setMode] = useState<NetworkProxy['mode']>('system')
  const [url, setUrl] = useState('')
  const [working, setWorking] = useState<'save' | 'test'>()
  const [status, setStatus] = useState<{ error?: boolean; text: string }>()

  useEffect(() => {
    let active = true
    void api.getNetworkProxy().then(value => {
      if (!active) return
      setStored(value)
      setMode(value.mode)
      setUrl(value.mode === 'custom' ? value.url : '')
    }).catch(() => { if (active) setStatus({ error: true, text: 'Could not load network settings.' }) })
    return () => { active = false }
  }, [api])

  const changed = stored?.mode !== mode || (mode === 'custom' && stored?.mode === 'custom' && stored.url !== url)
  async function save() {
    if (working || !stored) return
    setWorking('save')
    setStatus(undefined)
    try {
      const saved = await api.setNetworkProxy(parseNetworkProxy({ mode, url }))
      setStored(saved)
      setMode(saved.mode)
      setUrl(saved.mode === 'custom' ? saved.url : '')
      setStatus({ text: 'Proxy settings saved.' })
    } catch (error) {
      setStatus({ error: true, text: message(error, 'Could not save proxy settings.') })
    } finally {
      setWorking(undefined)
    }
  }

  async function testConnection() {
    if (working || !stored || changed) return
    setWorking('test')
    setStatus(undefined)
    try {
      await api.testMetadataConnection()
      setStatus({ text: 'Open Library is reachable with the saved settings.' })
    } catch (error) {
      setStatus({ error: true, text: message(error, 'Could not reach Open Library with the saved settings.') })
    } finally {
      setWorking(undefined)
    }
  }

  return <WorkspaceDialog title="Settings" description="Network proxy" close={working ? undefined : close} actions={<>
    <button type="button" className="outline" disabled={Boolean(working)} onClick={close}>Close</button>
    {stored && <button type="submit" form="network-settings-form" className="primary" disabled={Boolean(working)}>
      {working === 'save' ? 'Saving…' : 'Save changes'}
    </button>}
  </>}>
    <form id="network-settings-form" className="metadata-editor network-settings" onSubmit={event => {
      event.preventDefault()
      void save()
    }}>
      <p>Controls how Passalibre connects to the network, including metadata and cover downloads.</p>
      <fieldset disabled={!stored || Boolean(working)}>
        <label>Proxy mode<select data-dialog-focus value={mode} onChange={event => {
          setMode(event.target.value as NetworkProxy['mode'])
          setStatus(undefined)
        }}>
          <option value="system">Use system proxy</option>
          <option value="direct">Connect directly</option>
          <option value="custom">Use a custom proxy</option>
        </select></label>
        {mode === 'custom' && <>
          <label>Proxy address<input value={url} placeholder="http://127.0.0.1:9051" maxLength={512}
            autoComplete="off" spellCheck={false} onChange={event => {
              setUrl(event.target.value)
              setStatus(undefined)
            }} /></label>
          <p>HTTP, HTTPS, or SOCKS5. Enter the address without credentials.</p>
        </>}
      </fieldset>
      <div className="connection-test">
        <button type="button" className="outline" disabled={!stored || Boolean(working) || changed} onClick={() => void testConnection()}>
          {working === 'test' ? 'Testing…' : 'Test connection'}
        </button>
        {changed && stored && <span>Save changes before testing.</span>}
      </div>
      {status && <p className={status.error ? 'metadata-error' : ''} role={status.error ? 'alert' : 'status'}>{status.text}</p>}
    </form>
    <section className="included-plugins" aria-labelledby="included-plugins-title">
      <h3 id="included-plugins-title">Included plugins</h3>
      {includedMetadataPlugins.map(({ id, name }) => <button key={id} type="button" className="outline"
        disabled={Boolean(working)} onClick={() => openPlugin(id)}>{name} settings…</button>)}
      <button type="button" className="outline" disabled={Boolean(working)} onClick={openAndroidSync}>Android Folder Sync…</button>
      <button type="button" className="outline" disabled={Boolean(working)} onClick={event => {
        event.currentTarget.focus({ preventScroll: true })
        openBooklane()
      }}>Booklane…</button>
    </section>
  </WorkspaceDialog>
}
