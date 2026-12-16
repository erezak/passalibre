export type CoverQuery = { isbn: string } | { title: string; authors: string[] }

export interface CoverProvider {
  name: string
  imageHosts: readonly string[]
  search(query: CoverQuery, signal: AbortSignal): Promise<readonly string[]>
}

export type CoverProviderFactory = (readMetadata: (
  url: URL, signal: AbortSignal,
) => Promise<Record<string, unknown>>) => CoverProvider | Promise<CoverProvider>

export interface CoverProviderRegistration {
  name: string
  load: CoverProviderFactory
}

export interface CoverCandidate {
  source: string
  bytes: Uint8Array
  mime: string
  width: number
  height: number
}

export interface CoverDownloadResult {
  candidates: CoverCandidate[]
  unavailable: string[]
  providerErrors?: Record<string, string>
}
