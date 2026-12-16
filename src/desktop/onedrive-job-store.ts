import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import type { OneDriveCopyFailure, OneDriveCopyJob } from '../shared/onedrive.js'

export type CopyOutcome = { fileId: string; state: 'copied' | 'existing' | 'skipped' | 'failed'; bookId?: string; failure?: OneDriveCopyFailure }
const historyLimit = 12

function summary(job: OneDriveCopyJob) {
  const { failures: _failures, ...details } = job
  return JSON.stringify(details)
}

export function createOneDriveJobStore<Plan>(profile: string) {
  function database<T>(operation: (db: DatabaseSync) => T) {
    const db = new DatabaseSync(join(profile, 'onedrive-copy.sqlite'))
    try {
      db.exec(`
        PRAGMA foreign_keys = ON;
        CREATE TABLE IF NOT EXISTS jobs(
          id TEXT PRIMARY KEY, account TEXT NOT NULL, summary TEXT NOT NULL, plan TEXT
        ) STRICT;
        CREATE INDEX IF NOT EXISTS jobs_account ON jobs(account);
        CREATE TABLE IF NOT EXISTS outcomes(
          job TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE, source TEXT NOT NULL,
          outcome TEXT NOT NULL, PRIMARY KEY(job, source)
        ) STRICT;
      `)
      return operation(db)
    } finally {
      db.close()
    }
  }

  return {
    list(account: string): OneDriveCopyJob[] {
      return database(db => db.prepare(`
        SELECT id, summary FROM jobs WHERE account = ? ORDER BY rowid DESC LIMIT ?
      `).all(account, historyLimit).map(row => {
        const job = JSON.parse(String(row.summary)) as OneDriveCopyJob
        if (job.failed && typeof row.id === 'string') {
          job.failures = db.prepare(`SELECT json_extract(outcome, '$.failure') AS failure FROM outcomes
            WHERE job = ? AND json_extract(outcome, '$.state') = 'failed'`).all(row.id)
            .flatMap(row => typeof row.failure === 'string' ? [JSON.parse(row.failure) as OneDriveCopyFailure] : [])
        }
        return job
      }))
    },
    read(account: string, id: string) {
      return database(db => {
        const row = db.prepare('SELECT summary, plan FROM jobs WHERE account = ? AND id = ?').get(account, id)
        if (!row || typeof row.plan !== 'string') return undefined
        const job = JSON.parse(String(row.summary)) as OneDriveCopyJob
        const outcomes = db.prepare('SELECT outcome FROM outcomes WHERE job = ?').all(id)
          .map(row => JSON.parse(String(row.outcome)) as CopyOutcome)
        return { job, plan: JSON.parse(row.plan) as Plan, outcomes }
      })
    },
    start(account: string, job: OneDriveCopyJob, plan: Plan) {
      database(db => {
        db.exec('BEGIN IMMEDIATE')
        db.prepare('INSERT INTO jobs VALUES (?, ?, ?, ?)').run(job.id, account, summary(job), JSON.stringify(plan))
        db.prepare(`DELETE FROM jobs WHERE account = ? AND id NOT IN (
          SELECT id FROM jobs WHERE account = ? ORDER BY rowid DESC LIMIT ?
        )`).run(account, account, historyLimit)
        db.exec('COMMIT')
      })
    },
    update(account: string, job: OneDriveCopyJob, outcome?: CopyOutcome) {
      database(db => {
        db.exec('BEGIN IMMEDIATE')
        const result = db.prepare(`UPDATE jobs SET summary = ?, plan = CASE WHEN ? THEN NULL ELSE plan END
          WHERE id = ? AND account = ?`).run(summary(job), Number(job.state === 'completed' || job.state === 'stopped'), job.id, account)
        if (result.changes !== 1) throw new Error('Could not find the OneDrive copy checkpoint.')
        if (outcome) db.prepare(`INSERT INTO outcomes VALUES (?, ?, ?)
          ON CONFLICT(job, source) DO UPDATE SET outcome = excluded.outcome`)
          .run(job.id, outcome.fileId, JSON.stringify(outcome))
        if (job.state === 'completed') db.prepare('DELETE FROM outcomes WHERE job = ?').run(job.id)
        db.exec('COMMIT')
      })
    },
  }
}

export function createOneDriveBackupStore<T>(profile: string) {
  function use<TValue>(operation: (db: DatabaseSync) => TValue) {
    const db = new DatabaseSync(join(profile, 'onedrive-backup.sqlite'))
    try {
      db.exec('CREATE TABLE IF NOT EXISTS backups(account TEXT PRIMARY KEY, checkpoint TEXT NOT NULL) STRICT')
      return operation(db)
    } finally {
      db.close()
    }
  }

  return {
    read: (account: string): T | undefined => use(db => {
      const row = db.prepare('SELECT checkpoint FROM backups WHERE account = ?').get(account)
      return typeof row?.checkpoint === 'string' ? JSON.parse(row.checkpoint) as T : undefined
    }),
    save: (account: string, checkpoint: T) => use(db => {
      db.prepare('INSERT OR REPLACE INTO backups VALUES (?, ?)').run(account, JSON.stringify(checkpoint))
    }),
  }
}
