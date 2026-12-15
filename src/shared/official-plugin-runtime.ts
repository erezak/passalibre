export interface OfficialPluginViewProps {
  open: boolean
  show(): void
  close(): void
  refreshLibrary(): void
  call(action: string, ...args: unknown[]): Promise<unknown>
}
