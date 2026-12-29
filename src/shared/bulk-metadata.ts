import { parseAdditionalBookMetadata, maxTrashBatch } from './contracts.js'

export interface BulkMetadataChange {
  expectedModified?: string[]
  languages?: string[]
  publisher?: string | null
  series?: string | null
  addTags?: string[]
  removeTags?: string[]
}

export function parseBulkMetadataChange(value: unknown): BulkMetadataChange {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid bulk metadata change.')
  const input = value as Record<string, unknown>
  const change: BulkMetadataChange = {}
  if (input.languages !== undefined) {
    const { languages } = parseAdditionalBookMetadata({ languages: input.languages })
    if (!languages?.length) throw new Error('Enter language codes.')
    change.languages = languages
  }
  for (const field of ['publisher', 'series'] as const) {
    if (input[field] === undefined) continue
    if (input[field] === null) {
      change[field] = null
      continue
    }
    const text = parseAdditionalBookMetadata({ [field]: input[field] })[field]
    if (!text) throw new Error(`Enter a ${field} or choose to clear it.`)
    change[field] = text
  }
  for (const field of ['addTags', 'removeTags'] as const) {
    const { tags } = parseAdditionalBookMetadata({ tags: input[field] })
    if (tags?.length) change[field] = tags
  }
  if (Object.keys(change).length === 0) throw new Error('Select metadata to change.')
  if (input.expectedModified !== undefined) {
    const versions = input.expectedModified
    if (!Array.isArray(versions) || versions.length > maxTrashBatch ||
        !Array.from(versions).every(value => typeof value === 'string' && value.length <= 64)) {
      throw new Error('Invalid metadata preview.')
    }
    change.expectedModified = versions
  }
  return change
}
