import { useState } from 'react'
import type { DesktopApi } from '../shared/contracts'
import type { MetadataPluginId } from '../shared/included-plugins'
import { officialPlugins as catalog, type OfficialPluginId, type OfficialPluginStatus } from '../shared/official-plugins'
import { canLoadOfficialPluginView } from './official-plugin-views'
import { CommunityPluginSettingsPanel } from './community-plugin-settings'
import { WorkspaceDialog } from './workspace-dialog'

const descriptions: Partial<Record<OfficialPluginId, string>> = {
  'google-books': 'Find covers in the Download cover dialog.',
  hardcover: 'Find covers, look up book metadata and sync your Hardcover library in the background.',
  'android-folder-sync': 'Copy EPUBs and PDFs between your library and an Android folder over USB.',
  booklane: 'Sync EPUBs and reading progress with Booklane for Android.',
  'copper-paper': 'A light theme with a copper accent. Choose it under Appearance after installing.',
  'lamp-lit-library': 'A warm dark theme with a paper texture. Choose it under Appearance after installing.',
}

const categories: { label: string; ids: OfficialPluginId[] }[] = [
  { label: 'Metadata and covers', ids: ['hardcover', 'google-books'] },
  { label: 'Sync and storage', ids: ['android-folder-sync', 'booklane', 'onedrive'] },
  { label: 'Themes', ids: ['copper-paper', 'lamp-lit-library'] },
]

export function PluginsDialog({
  api, close, openPlugin, openAndroidSync, openBooklane, openPluginView, officialPlugins, pluginsLoadFailed, refreshPlugins, refreshCommunity,
}: {
  api: DesktopApi
  close: () => void
  openPlugin: (id: MetadataPluginId) => void
  openAndroidSync: () => void
  openBooklane: () => void
  openPluginView: (id: OfficialPluginId) => void
  officialPlugins: OfficialPluginStatus[] | undefined
  pluginsLoadFailed: boolean
  refreshCommunity?(): Promise<void>
  refreshPlugins: () => Promise<void>
}) {
  const [pluginsWorking, setPluginsWorking] = useState(false)
  const [pluginsError, setPluginsError] = useState('')

  async function changePlugins(change?: () => Promise<unknown>) {
    if (pluginsWorking) return
    setPluginsWorking(true)
    setPluginsError('')
    try {
      await change?.()
    } catch (error) {
      const detail = error && typeof error === 'object' && 'message' in error && typeof error.message === 'string'
        ? error.message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '') : ''
      setPluginsError(detail || 'Could not change plugin settings.')
    } finally {
      await refreshPlugins()
      setPluginsWorking(false)
    }
  }

  const pluginActions: Partial<Record<OfficialPluginId, { label: string; open: () => void }>> = {
    hardcover: { label: 'Hardcover settings…', open: () => openPlugin('hardcover') },
    'android-folder-sync': { label: 'Android Folder Sync…', open: openAndroidSync },
    booklane: { label: 'Booklane…', open: openBooklane },
  }

  return <WorkspaceDialog title="Plugins" className="plugins-dialog"
    description="Install optional themes, integrations, and community plugins."
    close={pluginsWorking ? undefined : close} actions={<>
      <button type="button" className="outline" disabled={pluginsWorking || !api.installOfficialPluginFile}
        onClick={() => void changePlugins(() => api.installOfficialPluginFile())}>Install official plugin from file…</button>
      <button type="button" className="outline" disabled={pluginsWorking} data-dialog-focus onClick={close}>Close</button>
    </>}>
    <div className="official-plugins">
      <h3>Official plugins</h3>
      {pluginsError && <p className="metadata-error" role="alert">{pluginsError}</p>}
      {pluginsLoadFailed ? <>
        <p role="alert">Could not load plugin settings.</p>
        <button type="button" className="outline" disabled={pluginsWorking}
          onClick={() => void changePlugins()}>Retry</button>
      </> : !officialPlugins ? <p role="status">Loading plugins…</p> : categories.map(({ label, ids }) => <section className="official-plugin-category" key={label}>
        <h4>{label}</h4>
        <ul className="official-plugin-list" aria-label={label}>
          {catalog.filter(plugin => ids.includes(plugin.id)).map(({ id, name }) => {
            const state = officialPlugins.find(plugin => plugin.id === id)
            const { installed, enabled, version, updateAvailable } = state ?? {}
            const action = canLoadOfficialPluginView(state) && typeof api.pluginCall === 'function'
              ? { label: state.view.actionLabel, open: () => openPluginView(id) }
              : pluginActions[id]
            const description = state?.view?.description ?? descriptions[id] ?? 'Optional workspace plugin.'
            return <li className="official-plugin" key={id}>
              <div className="official-plugin-details">
                <strong>{name}</strong>
                <p>{description}</p>
                <span>{updateAvailable ? 'Update available' : installed ? enabled ? 'Enabled' : 'Disabled' : 'Available to install'}{installed && version ? ` · ${version}` : ''}</span>
              </div>
              <div className="official-plugin-actions">
                {(!installed || updateAvailable) && <button type="button" className="outline" disabled={pluginsWorking || !api.installOfficialPlugin}
                  aria-label={`${updateAvailable ? 'Update' : 'Install'} ${name}`}
                  onClick={() => void changePlugins(() => api.installOfficialPlugin(id))}>{updateAvailable ? 'Update' : 'Install'}</button>}
                {installed && <>
                  {!updateAvailable && <button type="button" className="outline" disabled={pluginsWorking} aria-label={`${enabled ? 'Disable' : 'Enable'} ${name}`}
                    onClick={() => void changePlugins(() => api.setOfficialPluginEnabled(id, !enabled))}>{enabled ? 'Disable' : 'Enable'}</button>}
                  <button type="button" className="outline" disabled={pluginsWorking}
                    aria-label={`Remove ${name}`} onClick={() => void changePlugins(() => api.removeOfficialPlugin(id))}>Remove</button>
                  {id === 'hardcover' && enabled && !updateAvailable && state?.view && typeof api.pluginCall === 'function' &&
                    <button type="button" className="outline" onClick={() => openPlugin('hardcover')}>Hardcover settings…</button>}
                  {id === 'booklane' && enabled && !updateAvailable && state?.view && typeof api.pluginCall === 'function' &&
                    <button type="button" className="outline" onClick={openBooklane}>Booklane…</button>}
                  {enabled && !updateAvailable && action && <button type="button" className="outline" disabled={pluginsWorking} onClick={event => {
                    event.currentTarget.focus({ preventScroll: true })
                    action.open()
                  }}>{action.label}</button>}
                </>}
              </div>
            </li>
          })}
        </ul>
      </section>)}
      <CommunityPluginSettingsPanel api={api} onChanged={refreshCommunity} />
    </div>
  </WorkspaceDialog>
}
