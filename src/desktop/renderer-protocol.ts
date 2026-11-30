import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

export const rendererScheme = 'passalibre-app'
export const rendererUrl = `${rendererScheme}://app/index.html`

const assetTypes = {
  js: 'text/javascript',
  css: 'text/css',
  png: 'image/png',
} as const

export function serveRenderer(root: string) {
  return async (request: Request): Promise<Response> => {
    const url = new URL(request.url)
    if (request.method !== 'GET' || url.protocol !== `${rendererScheme}:` || url.host !== 'app' ||
        url.search || url.hash || url.username || url.password) {
      return new Response(null, { status: 404 })
    }

    const path = url.pathname
    const asset = /^\/assets\/[a-z0-9_-]+\.(js|css|png)$/i.exec(path)
    if (path !== '/index.html' && !asset) return new Response(null, { status: 404 })
    const type = asset ? assetTypes[asset[1].toLowerCase() as keyof typeof assetTypes] : 'text/html; charset=utf-8'
    try {
      const file = await readFile(join(root, path.slice(1)))
      return new Response(new Uint8Array(file), {
        headers: { 'Content-Type': type, 'X-Content-Type-Options': 'nosniff' },
      })
    } catch {
      return new Response(null, { status: 404 })
    }
  }
}
