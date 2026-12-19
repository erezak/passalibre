import * as React from 'react'
import { createPortal } from 'react-dom'
import { StatusItem } from './status-bar'
import type { DesktopApi } from '../shared/contracts'
import type { BooklaneWorkspaceSync, OfficialPluginViewProps, PluginStatusItemProps } from '../shared/official-plugin-runtime'
import type { OfficialPluginId, OfficialPluginStatus } from '../shared/official-plugins'
import { applyBooklanePositions, snapshotReaderPositions } from './reader-position'
import { WorkspaceDialog } from './workspace-dialog'

type PluginModule = {
  createPluginView(react: typeof React, dialog: typeof WorkspaceDialog): React.ComponentType<OfficialPluginViewProps>
}

type AvailableView = OfficialPluginStatus & { version: string; view: NonNullable<OfficialPluginStatus['view']> }

export function canLoadOfficialPluginView(plugin?: OfficialPluginStatus): plugin is AvailableView {
  return Boolean(plugin?.view && plugin.installed && plugin.enabled && !plugin.updateAvailable &&
    typeof plugin.version === 'string' && /^[a-z0-9][a-z0-9.-]{0,63}$/.test(plugin.version))
}

function ViewPlaceholder({ close, busy }: { close(): void; busy?: boolean }) {
  return <WorkspaceDialog title="Plugin" close={close}
    actions={<button type="button" className="outline" data-dialog-focus onClick={close}>Close</button>}>
    {busy ? <p role="status">Loading plugin…</p> : <p role="alert">Could not load this plugin view.</p>}
  </WorkspaceDialog>
}

class PluginViewBoundary extends React.Component<React.PropsWithChildren<{ fallback: React.ReactNode }>, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}

function PluginViewSlot({ plugin, open, showView, closeView, refreshLibrary, api, statusTarget, selection }: {
  plugin: AvailableView
  open: boolean
  showView(id: OfficialPluginId): void
  closeView(id: OfficialPluginId): void
  refreshLibrary(): void
  api: DesktopApi
  selection: BooklaneWorkspaceSync['selection']
  statusTarget: HTMLDivElement | null
}) {
  const { id, version } = plugin
  const [view, setView] = React.useState<React.ComponentType<OfficialPluginViewProps> | null>()
  React.useEffect(() => {
    let active = true
    const asset = `/official-plugins/${id}/${version}/ui.js`
    void import(/* @vite-ignore */ asset).then((module: PluginModule) => {
      if (!active) return
      const View = module.createPluginView(React, WorkspaceDialog)
      if (typeof View !== 'function') throw new Error('Invalid official plugin view.')
      setView(() => View)
    }).catch(() => {
      if (active) setView(null)
    })
    return () => { active = false }
  }, [id, version])

  const show = React.useCallback(() => showView(id), [id, showView])
  const close = React.useCallback(() => closeView(id), [id, closeView])
  const call = React.useCallback((action: string, ...args: unknown[]) => api.pluginCall(id, action, args), [id, api])
  const PluginStatusItem = React.useCallback((props: PluginStatusItemProps) =>
    statusTarget ? createPortal(<StatusItem {...props} />, statusTarget) : null, [statusTarget])
  const device = React.useMemo(() => ({
    discoverBooklane: api.discoverBooklane,
    beginBooklaneWifi: api.beginBooklaneWifi,
    pollBooklaneWifi: api.pollBooklaneWifi,
    endBooklaneWifi: api.endBooklaneWifi,
    previewBooklaneSync: api.previewBooklaneSync,
    booklaneSyncActivity: api.booklaneSyncActivity,
    controlBooklaneSync: api.controlBooklaneSync,
    applyBooklaneSync: api.applyBooklaneSync,
    discardBooklaneSync: api.discardBooklaneSync,
    chooseAndroidSyncTool: api.chooseAndroidSyncTool,
    androidSyncDevices: api.androidSyncDevices,
  }), [api])
  const View = view
  if (!View) return open ? <ViewPlaceholder close={close} busy={view === undefined} /> : null
  return <PluginViewBoundary fallback={open ? <ViewPlaceholder close={close} /> : null}>
    <View booklaneSync={id === 'booklane' ? {
      device, selection, snapshotReaderPositions, applyReaderPositions: applyBooklanePositions,
    } : undefined} StatusItem={PluginStatusItem} open={open} show={show} close={close} refreshLibrary={refreshLibrary} call={call} />
  </PluginViewBoundary>
}

export function OfficialPluginViews({ plugins, active, showView, closeView, refreshLibrary, api, statusTarget, selection }: {
  plugins?: OfficialPluginStatus[]
  active?: OfficialPluginId
  showView(id: OfficialPluginId): void
  closeView(id: OfficialPluginId): void
  refreshLibrary(): void
  api: DesktopApi
  selection: BooklaneWorkspaceSync['selection']
  statusTarget: HTMLDivElement | null
}) {
  return plugins?.filter(canLoadOfficialPluginView).map(plugin => <PluginViewSlot key={`${plugin.id}:${plugin.version}`}
    plugin={plugin} open={active === plugin.id} showView={showView} closeView={closeView}
    refreshLibrary={refreshLibrary} api={api} statusTarget={statusTarget} selection={selection} />)
}
