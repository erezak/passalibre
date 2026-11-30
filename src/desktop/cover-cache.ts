import type { Cover } from '../library/epub.js'

export class CoverCache {
  private readonly covers = new Map<string, Cover>()
  private bytes = 0

  constructor(private readonly byteLimit = 32 * 1024 * 1024, private readonly entryLimit = 256) {}

  get(id: string) {
    const cover = this.covers.get(id)
    if (cover) {
      this.covers.delete(id)
      this.covers.set(id, cover)
    }
    return cover
  }

  set(id: string, cover: Cover) {
    const existing = this.covers.get(id)
    if (existing) {
      this.covers.delete(id)
      this.bytes -= existing.bytes.byteLength
    }
    if (cover.bytes.byteLength > this.byteLimit) return
    this.covers.set(id, cover)
    this.bytes += cover.bytes.byteLength

    for (const [oldest, entry] of this.covers) {
      if (this.bytes <= this.byteLimit && this.covers.size <= this.entryLimit) break
      this.covers.delete(oldest)
      this.bytes -= entry.bytes.byteLength
    }
  }
}
