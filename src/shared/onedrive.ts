export interface OneDriveFolder {
  id: string
  name: string
}

export interface OneDriveScanProgress {
  phase: 'opening' | 'scanning' | 'calibre' | 'comparing'
  foldersScanned: number
  filesFound: number
}

export interface OneDrivePreview {
  token: string
  folder: string
  calibre: boolean
  remoteFiles: number
  localFiles: number
  skipped: number
  possibleMatches: string[]
}

export interface OneDriveCopyProgress {
  total: number
  copied: number
  existing: number
  skipped: number
  failed: number
  currentFile?: string
}

export interface OneDriveMigrationResult {
  existing?: number
  skipped?: number
  failed?: number
  books: number
  files: number
  folder: string
}
