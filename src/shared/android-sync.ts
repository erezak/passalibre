export interface AndroidSyncDevice {
  serial: string
  label: string
}

export interface AndroidSyncPreview {
  token: string
  toAndroid: string[]
  toLibrary: string[]
  conflicts: string[]
  unchanged: number
  unavailable?: string[]
}

export interface AndroidSyncResult {
  sent: number
  imported: number
  existing: number
  failures: { path: string; reason: string }[]
}
