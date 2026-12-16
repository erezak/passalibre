import { useEffect, useState } from 'react'
import type { CommunityPluginSettings, CommunityPluginStatus, CommunityReadingField } from '../shared/community-plugins'
import type { DesktopApi } from '../shared/contracts'

const fieldNames: Record<CommunityReadingField, string> = {
  title: 'title', authors: 'authors', identifiers: 'book identifiers',
  status: 'reading status', lastReadAt: 'last opened time',
}

export function CommunityPluginSettingsPanel({ api, onChanged }: { api: DesktopApi; onChanged?(): Promise<void> }) {
  const [settings, setSettings] = useState<CommunityPluginSettings>()
  const [approval, setApproval] = useState<CommunityPluginStatus>()
  const [working, setWorking] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    void api.communityPlugins().then(value => {
      if (active) setSettings(value)
    }).catch(() => {
      if (active) setError('Could not load community plugins.')
    })
    return () => { active = false }
  }, [api])

  async function change(action: () => Promise<void>) {
    if (working) return
    setWorking(true)
    setError('')
    try {
      await action()
      setApproval(undefined)
      setSettings(await api.communityPlugins())
      await onChanged?.()
    } catch (error) {
      setError(error instanceof Error
        ? error.message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '')
        : 'Could not change community plugin settings.')
    } finally {
      setWorking(false)
    }
  }

  return <section aria-labelledby="community-plugins-heading">
    <h3 id="community-plugins-heading">Community plugins</h3>
    <p>Community plugins are made by independent developers. You choose which plugins can run and what they can share.</p>
    {error && <p className="metadata-error" role="alert">{error}</p>}
    {settings && <>
      <div className="official-plugin-actions">
        <button type="button" className="outline" disabled={working}
          onClick={() => void change(() => api.setCommunityPluginsEnabled(!settings.enabled))}>
          {settings.enabled ? 'Turn off community plugins' : 'Turn on community plugins'}
        </button>
        {settings.enabled && <button type="button" className="outline" disabled={working}
          onClick={() => void change(api.installCommunityPlugin)}>Install community plugin from file…</button>}
      </div>
      {!!settings.plugins.length && <ul className="official-plugin-list" aria-label="Installed community plugins">
        {settings.plugins.map(plugin => <li className="official-plugin" key={plugin.id}>
          <div className="official-plugin-details">
            <strong>{plugin.name}</strong>
            <p>{plugin.version} · {plugin.enabled ? settings.enabled ? 'Enabled' : 'Paused' : 'Disabled'}</p>
            <p>Destination <span style={{ overflowWrap: 'anywhere' }}>{plugin.endpoint}</span></p>
            <details>
              <summary>Publisher key fingerprint</summary>
              <code style={{ overflowWrap: 'anywhere' }}>{plugin.publisher}</code>
            </details>
            {approval?.id === plugin.id && <div>
              <p>Allow {plugin.name} to send {plugin.fields.map(field => fieldNames[field]).join(', ')} to the destination above
                {plugin.events.includes('book-opened') && ' when you open an EPUB'}
                {plugin.events.length === 2 && ' or'}
                {plugin.events.includes('status-changed') && ' when a reading status changes'}?</p>
              {approval.groupBy && 'field' in approval.groupBy && <p>This plugin can also save its own book field for {approval.groupBy.label}.</p>}
              <button type="button" className="primary" disabled={working}
                onClick={() => void change(() => api.setCommunityPluginEnabled(approval.id, approval.revision, true))}>Allow and enable</button>
              <button type="button" className="outline" disabled={working} onClick={() => setApproval(undefined)}>Cancel</button>
            </div>}
          </div>
          <div className="official-plugin-actions">
            {settings.enabled && (plugin.enabled
              ? <button type="button" className="outline" disabled={working} aria-label={`Disable ${plugin.name}`}
                onClick={() => void change(() => api.setCommunityPluginEnabled(plugin.id, plugin.revision, false))}>Disable</button>
              : <button type="button" className="outline" disabled={working} aria-label={`Enable ${plugin.name}`}
                onClick={() => setApproval(plugin)}>Enable…</button>)}
            <button type="button" className="outline" disabled={working} aria-label={`Remove ${plugin.name}`}
              onClick={() => void change(() => api.removeCommunityPlugin(plugin.id))}>Remove</button>
          </div>
        </li>)}
      </ul>}
    </>}
  </section>
}
