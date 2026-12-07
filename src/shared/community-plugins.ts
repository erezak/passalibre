export type CommunityReadingEvent = 'book-opened' | 'status-changed'
export type CommunityReadingField = 'title' | 'authors' | 'identifiers' | 'status' | 'lastReadAt'

export interface CommunityPluginStatus {
  id: string
  name: string
  version: string
  publisher: string
  endpoint: string
  events: CommunityReadingEvent[]
  fields: CommunityReadingField[]
  enabled: boolean
  revision: string
}

export interface CommunityPluginSettings {
  enabled: boolean
  plugins: CommunityPluginStatus[]
}
