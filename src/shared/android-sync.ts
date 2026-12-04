export interface AndroidSyncDevice {
  serial: string
  label: string
}

export interface AndroidSyncPreview {
  token: string
  toAndroid: string[]
  toDesktop: string[]
  conflicts: string[]
  unchanged: number
  unavailable?: string[]
}

export interface AndroidSyncResult {
  copied: number
  failures: { path: string; reason: string }[]
}
