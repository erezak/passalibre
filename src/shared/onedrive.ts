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

export interface OneDriveCopyFailure {
  file: string
  stage: 'download' | 'import'
  reason: string
}

export interface OneDriveCopyProgress {
  failures?: OneDriveCopyFailure[]
  total: number
  copied: number
  existing: number
  skipped: number
  failed: number
  currentFile?: string
}

export interface OneDriveMigrationResult {
  failures?: OneDriveCopyFailure[]
  existing?: number
  skipped?: number
  failed?: number
  books: number
  files: number
  folder: string
}

export interface OneDriveCopyJob extends OneDriveCopyProgress {
  id: string
  folder: string
  startedAt: string
  updatedAt: string
  state: 'running' | 'paused' | 'completed' | 'partial' | 'stopped'
}

export interface OneDriveStatus {
  current: OneDriveCopyJob | null
  history: OneDriveCopyJob[]
}

export interface OneDriveBackupProgress {
  id: string
  state: 'running' | 'paused' | 'completed'
  total: number
  processed: number
  uploaded: number
  reused: number
  currentFile?: string
  error?: string
}
