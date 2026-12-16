import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { open } from 'node:fs/promises'

const graphOrigin = 'https://graph.microsoft.com'
const drivePath = '/v1.0/me/drive/'
const chunkSize = 10 * 1024 * 1024
const itemId = /^[A-Za-z0-9_.!~+=-]{1,256}$/
export const maxOneDriveFileBytes = 4 * 1024 * 1024 * 1024

export interface DriveItem {
  id: string
  name: string
  size: number
  folder: boolean
  etag?: string
}

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('OneDrive returned an invalid response.')
  return value as Record<string, unknown>
}

export function driveItemId(value: unknown): string {
  if (typeof value !== 'string' || !itemId.test(value) || value === '.' || value === '..') {
    throw new Error('Invalid OneDrive item.')
  }
  return value
}

function item(value: unknown): DriveItem {
  const data = object(value)
  if (typeof data.name !== 'string' || !data.name || /[\\/\x00-\x1f]/.test(data.name) ||
      typeof data.size !== 'number' || !Number.isSafeInteger(data.size) || data.size < 0) {
    throw new Error('OneDrive returned invalid file information.')
  }
  return { id: driveItemId(data.id), name: data.name, size: data.size, folder: Boolean(data.folder),
    etag: typeof data.eTag === 'string' ? data.eTag : undefined }
}

function transferUrl(value: unknown) {
  if (typeof value !== 'string') throw new Error('OneDrive did not provide a transfer URL.')
  let url: URL
  try {
    url = new URL(value)
  } catch {
    throw new Error('OneDrive returned an invalid transfer URL.')
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.port || url.hash) {
    throw new Error('OneDrive returned an invalid transfer URL.')
  }
  const hosts = [
    '1drv.com', 'onedrive.com', 'onedrive.live.com', 'sharepoint.com', 'storage.live.com',
    'storage.msn.com', 'livefilestore.com', 'microsoftpersonalcontent.com',
  ]
  if (!hosts.some(host => url.hostname === host || url.hostname.endsWith('.' + host))) {
    throw new Error(`OneDrive returned an unrecognized transfer host (${url.hostname}).`)
  }
  return url
}

async function boundedJson(response: Response, limit = 4 * 1024 * 1024) {
  const chunks: Buffer[] = []
  let size = 0
  if (!response.body) throw new Error('OneDrive returned an empty response.')
  for await (const chunk of response.body) {
    size += chunk.length
    if (size > limit) throw new Error('OneDrive returned too much data.')
    chunks.push(Buffer.from(chunk))
  }
  return object(JSON.parse(Buffer.concat(chunks).toString('utf8')))
}

const ref = (id: string) => 'items/' + encodeURIComponent(driveItemId(id))
const fields = '$select=id,name,size,folder,file,eTag,remoteItem'

export async function hashFile(path: string) {
  const digest = createHash('sha256')
  let size = 0
  for await (const chunk of createReadStream(path)) {
    size += chunk.length
    if (size > maxOneDriveFileBytes) throw new Error('A book exceeds the OneDrive migration size limit.')
    digest.update(chunk)
  }
  return { sha256: digest.digest('hex'), size }
}

export function createOneDriveGraph(fetcher: typeof fetch, token: () => string | Promise<string>,
  resolveDownloadRedirect?: (url: URL, authorization: string) => Promise<string>) {
  async function request(url: URL, init?: RequestInit) {
    if (url.origin !== graphOrigin || !(url.pathname === drivePath.slice(0, -1) || url.pathname.startsWith(drivePath))) {
      throw new Error('OneDrive returned an invalid Graph link.')
    }
    const headers = new Headers(init?.headers)
    headers.set('Authorization', 'Bearer ' + await token())
    const response = await fetcher(url, { ...init, headers, redirect: 'error', signal: AbortSignal.timeout(60_000) })
    if (!response.ok) {
      await response.body?.cancel().catch(() => {})
      throw new Error(response.status === 401 ? 'Sign in to OneDrive again.' :
        response.status === 429 ? 'OneDrive is limiting requests. Try again shortly.' : `OneDrive request failed (HTTP ${response.status}).`)
    }
    return response
  }

  const urlFor = (path: string) => new URL(graphOrigin + drivePath + path)
  async function read(path: string, init?: RequestInit) {
    return boundedJson(await request(urlFor(path), init))
  }
  async function transfer(value: unknown, init?: RequestInit) {
    const url = transferUrl(value)
    const response = await fetcher(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(120_000) })
    if (!response.ok) {
      await response.body?.cancel().catch(() => {})
      throw new Error(`OneDrive file transfer failed (HTTP ${response.status}).`)
    }
    return response
  }
  async function account() {
    const data = await boundedJson(await request(new URL(graphOrigin + drivePath.slice(0, -1) + '?$select=id')))
    return driveItemId(data.id)
  }
  async function get(id: string) { return item(await read(ref(id) + '?' + fields)) }
  async function list(id?: string, onPage?: (items: readonly DriveItem[]) => void) {
    const result: DriveItem[] = []
    let url: URL | undefined = urlFor((id ? ref(id) : 'root') + '/children?' + fields + '&$top=200')
    let pageStart = 0
    for (let page = 0; url && page < 300; page++) {
      const data = await boundedJson(await request(url))
      if (!Array.isArray(data.value)) throw new Error('OneDrive returned an invalid file list.')
      for (const entry of data.value) {
        const info = object(entry)
        if (!info.remoteItem && (info.file || info.folder)) result.push(item(info))
      }
      onPage?.(result.slice(pageStart))
      pageStart = result.length
      url = typeof data['@odata.nextLink'] === 'string' ? new URL(data['@odata.nextLink']) : undefined
    }
    if (url) throw new Error('This OneDrive folder contains too many items.')
    return result
  }
  async function appFolder() { return item(await read('special/approot?' + fields)) }
  async function childFolder(parent: string, name: string) {
    const existing = (await list(parent)).find(entry => entry.name.toLowerCase() === name.toLowerCase())
    if (existing?.folder) return existing
    if (existing) throw new Error('A file blocks the Passalibre destination folder.')
    return item(await read(ref(parent) + '/children', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, folder: {}, '@microsoft.graph.conflictBehavior': 'fail' }),
    }))
  }

  async function download(source: DriveItem, path?: string) {
    const data = await read(ref(source.id) + '?$select=id,size,eTag,@microsoft.graph.downloadUrl')
    if (typeof data.size !== 'number' || data.size !== source.size || (source.etag && source.etag !== data.eTag)) {
      throw new Error('A OneDrive file changed. Review the folder again.')
    }
    if (source.size > maxOneDriveFileBytes) throw new Error('A book exceeds the OneDrive migration size limit.')
    const output = path ? await open(path, 'wx', 0o600) : undefined
    const digest = createHash('sha256')
    let size = 0
    try {
      let location = data['@microsoft.graph.downloadUrl']
      if ((typeof location !== 'string' || !location) && resolveDownloadRedirect) {
        location = await resolveDownloadRedirect(urlFor(ref(source.id) + '/content'), 'Bearer ' + await token())
      }
      const response = await transfer(location)
      if (!response.body && source.size) throw new Error('OneDrive returned an empty file.')
      if (response.body) for await (const chunk of response.body) {
        size += chunk.length
        if (size > source.size) throw new Error('OneDrive returned more data than expected.')
        digest.update(chunk)
        if (output) await output.writeFile(chunk)
      }
      if (size !== source.size) throw new Error('OneDrive returned an incomplete download.')
      return { size, sha256: digest.digest('hex') }
    } finally {
      await output?.close()
    }
  }

  async function upload(parent: string, name: string, path: string, size: number, replace?: DriveItem) {
    if (!size || size > maxOneDriveFileBytes) throw new Error('Cannot copy this file size to OneDrive.')
    const route = replace ? ref(replace.id) + '/createUploadSession' : ref(parent) + ':/' + encodeURIComponent(name) + ':/createUploadSession'
    if (replace && !replace.etag) throw new Error('Cannot safely replace a OneDrive file without a revision.')
    const session = await read(route, {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...(replace?.etag && { 'If-Match': replace.etag }) },
      body: JSON.stringify({ item: { '@microsoft.graph.conflictBehavior': replace ? 'replace' : 'fail', name } }),
    })
    const source = await open(path, 'r')
    try {
      for (let offset = 0; offset < size;) {
        const length = Math.min(chunkSize, size - offset)
        const bytes = Buffer.alloc(length)
        let received = 0
        while (received < length) {
          const result = await source.read(bytes, received, length - received, offset + received)
          if (!result.bytesRead) throw new Error('A local file changed while being copied.')
          received += result.bytesRead
        }
        const end = offset + length
        const response = await transfer(session.uploadUrl, { method: 'PUT', headers: {
          // Electron derives Content-Length from the buffered body.
          'Content-Range': `bytes ${offset}-${end - 1}/${size}`,
        }, body: bytes })
        if (end === size && (response.status === 200 || response.status === 201)) {
          const uploaded = item(await boundedJson(response))
          if (uploaded.name !== name || uploaded.size !== size || uploaded.folder) throw new Error('OneDrive returned the wrong uploaded file.')
          return uploaded
        }
        const progress = await boundedJson(response)
        if (response.status !== 202 || !Array.isArray(progress.nextExpectedRanges) ||
            !progress.nextExpectedRanges.some(range => typeof range === 'string' && range.startsWith(end + '-'))) {
          throw new Error('OneDrive did not confirm the uploaded range.')
        }
        offset = end
      }
    } finally {
      await source.close()
    }
    throw new Error('OneDrive did not complete the upload.')
  }

  return { account, get, list, appFolder, childFolder, download, upload }
}
