import type { ReactNode } from 'react'

export interface PluginStatusItemProps {
  label: string
  onActivate?(): void
}

export interface OfficialPluginViewProps {
  StatusItem(props: PluginStatusItemProps): ReactNode
  open: boolean
  show(): void
  close(): void
  refreshLibrary(): void
  call(action: string, ...args: unknown[]): Promise<unknown>
}
