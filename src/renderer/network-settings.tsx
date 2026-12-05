import { useEffect, useState } from 'react'
import type { DesktopApi } from '../shared/contracts'
import { parseNetworkProxy, type NetworkProxy } from '../shared/network-proxy'
import { WorkspaceDialog } from './workspace-dialog'
import type { MetadataPluginId } from '../shared/included-plugins'
import { officialPlugins as officialPluginCatalog, type OfficialPluginId, type OfficialPluginStatus } from '../shared/official-plugins'

function message(error: unknown, fallback: string) {
  return error && typeof error === 'object' && 'message' in error && typeof error.message === 'string'
    ? error.message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '') || fallback : fallback
}

export function NetworkSettings({
  api, close, openPlugin, openAndroidSync, openBooklane, officialPlugins, pluginsLoadFailed, refreshPlugins,
}: {
  api: DesktopApi
  close: () => void
  openPlugin: (id: MetadataPluginId) => void
  openAndroidSync: () => void
  openBooklane: () => void
  officialPlugins: OfficialPluginStatus[] | undefined
  pluginsLoadFailed: boolean
  refreshPlugins: () => Promise<void>
}) {
  const [stored, setStored] = useState<NetworkProxy>()
  const [mode, setMode] = useState<NetworkProxy['mode']>('system')
  const [url, setUrl] = useState('')
  const [working, setWorking] = useState<'save' | 'test'>()
  const [pluginsWorking, setPluginsWorking] = useState(false)
  const [pluginsError, setPluginsError] = useState('')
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

  async function changePlugins(change?: () => Promise<unknown>) {
    if (pluginsWorking || working) return
    setPluginsWorking(true)
    setPluginsError('')
    try {
      await change?.()
    } catch (error) {
      setPluginsError(message(error, 'Could not change plugin settings.'))
    } finally {
      await refreshPlugins()
      setPluginsWorking(false)
    }
  }

  const disabled = Boolean(working) || pluginsWorking
  const pluginActions = {
    hardcover: { label: 'Hardcover settings…', open: () => openPlugin('hardcover') },
    'android-folder-sync': { label: 'Android Folder Sync…', open: openAndroidSync },
    booklane: { label: 'Booklane…', open: openBooklane },
  } satisfies Record<OfficialPluginId, { label: string; open: () => void }>

  return <WorkspaceDialog title="Settings" description="Network proxy and plugins" close={disabled ? undefined : close} actions={<>
    <button type="button" className="outline" disabled={disabled} onClick={close}>Close</button>
    {stored && <button type="submit" form="network-settings-form" className="primary" disabled={disabled}>
      {working === 'save' ? 'Saving…' : 'Save changes'}
    </button>}
  </>}>
    <form id="network-settings-form" className="metadata-editor network-settings" onSubmit={event => {
      event.preventDefault()
      void save()
    }}>
      <p>Controls how Passalibre connects to the network, including metadata and cover downloads.</p>
      <fieldset disabled={!stored || disabled}>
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
        <button type="button" className="outline" disabled={!stored || disabled || changed} onClick={() => void testConnection()}>
          {working === 'test' ? 'Testing…' : 'Test connection'}
        </button>
        {changed && stored && <span>Save changes before testing.</span>}
      </div>
      {status && <p className={status.error ? 'metadata-error' : ''} role={status.error ? 'alert' : 'status'}>{status.text}</p>}
    </form>
    <section className="official-plugins" aria-labelledby="official-plugins-title">
      <h3 id="official-plugins-title">Plugins</h3>
      {pluginsError && <p className="metadata-error" role="alert">{pluginsError}</p>}
      {pluginsLoadFailed ? <>
        <p role="alert">Could not load plugin settings.</p>
        <button type="button" className="outline" disabled={disabled}
          onClick={() => void changePlugins()}>Retry</button>
      </> : !officialPlugins ? <p role="status">Loading plugins…</p> : <>
        {officialPluginCatalog.map(({ id, name }) => {
          const { installed, enabled, version } = officialPlugins.find(plugin => plugin.id === id) ?? {}
          const action = pluginActions[id]
          return <div className="official-plugin" key={id} role="group" aria-label={name}>
            <div><strong>{name}</strong> <span>{installed ? enabled ? 'Enabled' : 'Disabled' : 'Available'}{installed && version ? ` · ${version}` : ''}</span></div>
            <div className="official-plugin-actions">
              {!installed ? <button type="button" className="outline" disabled={disabled || !api.installOfficialPlugin}
                aria-label={`Install ${name}`} onClick={() => void changePlugins(() => api.installOfficialPlugin(id))}>Install</button> : <>
                <button type="button" className="outline" disabled={disabled} aria-label={`${enabled ? 'Disable' : 'Enable'} ${name}`}
                  onClick={() => void changePlugins(() => api.setOfficialPluginEnabled(id, !enabled))}>{enabled ? 'Disable' : 'Enable'}</button>
                <button type="button" className="outline" disabled={disabled}
                  aria-label={`Remove ${name}`} onClick={() => void changePlugins(() => api.removeOfficialPlugin(id))}>Remove</button>
                {enabled && <button type="button" className="outline" disabled={disabled} onClick={event => {
                  event.currentTarget.focus({ preventScroll: true })
                  action.open()
                }}>{action.label}</button>}
              </>}
            </div>
          </div>
        })}
        {api.installOfficialPluginFile && <button type="button" className="outline" disabled={disabled}
          onClick={() => void changePlugins(() => api.installOfficialPluginFile())}>Install from file…</button>}
      </>}
    </section>
  </WorkspaceDialog>
}
