export interface CoverCandidate {
  source: 'Open Library' | 'Google Books'
  bytes: Uint8Array
  mime: string
  width: number
  height: number
}

export interface CoverDownloadResult {
  candidates: CoverCandidate[]
  unavailable: string[]
}
