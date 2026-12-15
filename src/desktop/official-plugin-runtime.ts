import type { LibraryClient } from './library-client.js'

export interface OfficialPluginHost {
  profile: string
  client: LibraryClient
  fetcher: typeof fetch
  openExternal(url: string): Promise<void>
  resolveRedirect(url: URL, authorization: string): Promise<string>
  encryption: {
    encrypt(value: string): Promise<Buffer>
    decrypt(value: Buffer): Promise<string>
  }
}

export interface OfficialDesktopPlugin {
  call(action: string, args: unknown[]): unknown
}

export interface OfficialDesktopModule {
  createDesktopPlugin(host: OfficialPluginHost): OfficialDesktopPlugin
}
