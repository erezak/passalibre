import type { ReactNode } from 'react'
import type { DesktopApi } from './contracts.js'
import type { BooklaneMatch } from './booklane-progress.js'
import type { BooklaneSyncSavedPosition } from './booklane-sync.js'

export type BooklaneDeviceSync = Pick<DesktopApi,
  'discoverBooklane' | 'beginBooklaneWifi' | 'pollBooklaneWifi' | 'endBooklaneWifi' |
  'previewBooklaneSync' | 'booklaneSyncActivity' | 'controlBooklaneSync' | 'applyBooklaneSync' | 'discardBooklaneSync' |
  'chooseAndroidSyncTool' | 'androidSyncDevices'>

export interface BooklaneWorkspaceSync {
  device: BooklaneDeviceSync
  selection: { currentId?: string; currentTitle?: string; selectedIds: string[] }
  snapshotReaderPositions(): {
    positions: BooklaneSyncSavedPosition[]
    unchangedIds(ids: string[]): boolean
    unchangedMatches(matches: BooklaneMatch[]): BooklaneMatch[]
  }
  applyReaderPositions(matches: BooklaneMatch[]): number
}

export interface PluginStatusItemProps {
  label: string
  onActivate?(): void
}

export interface OfficialPluginViewProps {
  booklaneSync?: BooklaneWorkspaceSync
  StatusItem(props: PluginStatusItemProps): ReactNode
  open: boolean
  show(): void
  close(): void
  refreshLibrary(): void
  call(action: string, ...args: unknown[]): Promise<unknown>
}
