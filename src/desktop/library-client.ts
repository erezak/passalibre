import { join } from 'node:path'
import { Worker } from 'node:worker_threads'
import type { Calls } from '../library/worker.js'

interface Response {
  id: number
  result?: unknown
  error?: string
}

export class LibraryClient {
  private readonly worker: Worker
  private readonly pending = new Map<number, { resolve: (result: unknown) => void; reject: (error: Error) => void }>()
  private nextId = 0
  private failure: Error | undefined

  constructor(folder: string) {
    this.worker = new Worker(join(__dirname, '../library/worker.js'), { workerData: folder })
    this.worker.on('message', ({ id, result, error }: Response) => {
      const request = this.pending.get(id)
      if (!request) return
      this.pending.delete(id)
      if (error !== undefined) request.reject(new Error(error))
      else request.resolve(result)
    })
    this.worker.on('error', () => this.fail())
    this.worker.on('exit', () => this.fail())
  }

  call<Method extends keyof Calls>(method: Method, ...args: Parameters<Calls[Method]>) {
    if (this.failure) return Promise.reject(this.failure)
    return new Promise<Awaited<ReturnType<Calls[Method]>>>((resolve, reject) => {
      const id = this.nextId++
      this.pending.set(id, { resolve: result => resolve(result as Awaited<ReturnType<Calls[Method]>>), reject })
      try {
        this.worker.postMessage({ id, method, args })
      } catch (error) {
        this.pending.delete(id)
        reject(error)
      }
    })
  }

  stop() {
    return this.worker.terminate()
  }

  private fail() {
    this.failure = new Error('The library service stopped. Restart Passalibre to reopen the library.')
    for (const request of this.pending.values()) request.reject(this.failure)
    this.pending.clear()
  }
}
