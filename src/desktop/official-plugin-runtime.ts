import type { HardcoverBackgroundHost } from './plugins/hardcover-background.js'
import type { LibraryClient } from './library-client.js'

export interface OfficialPluginHost {
  health?: import('../shared/health.js').HealthCheckProvider
  profile: string
  client: LibraryClient
  bookFields: {
    read(bookId: string): Promise<Record<string, string>>
    write(bookId: string, fields: Record<string, string | null>): Promise<void>
  }
  hardcoverBackground?: HardcoverBackgroundHost
  fetcher: typeof fetch
  openExternal(url: string): Promise<void>
  resolveRedirect(url: URL, authorization: string): Promise<string>
  encryption: {
    encrypt(value: string): Promise<Buffer>
    decrypt(value: Buffer): Promise<string>
  }
}

export interface OfficialDesktopPlugin {
  start?(): void
  isBusy?(): boolean
  stop?(): Promise<void>
  call(action: string, args: unknown[]): unknown
}

export interface OfficialDesktopModule {
  createDesktopPlugin(host: OfficialPluginHost): OfficialDesktopPlugin
}
