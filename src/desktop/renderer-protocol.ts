import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

export const rendererScheme = 'passalibre-app'
export const rendererUrl = `${rendererScheme}://app/index.html`

const assetTypes = {
  js: 'text/javascript',
  css: 'text/css',
  png: 'image/png',
} as const

export function serveRenderer(root: string, loadPlugin?: (id: string, version: string) => Promise<string | undefined>) {
  return async (request: Request): Promise<Response> => {
    const url = new URL(request.url)
    if (request.method !== 'GET' || url.protocol !== `${rendererScheme}:` || url.host !== 'app' ||
        url.search || url.hash || url.username || url.password) {
      return new Response(null, { status: 404 })
    }

    const path = url.pathname
    const plugin = /^\/official-plugins\/([a-z0-9-]+)\/([a-z0-9.-]+)\/ui\.js$/.exec(path)
    if (plugin && loadPlugin) {
      try {
        const source = await loadPlugin(plugin[1], plugin[2])
        if (source !== undefined) return new Response(source, { headers: {
          'Content-Type': 'text/javascript', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store',
        } })
      } catch {
        // Disabled or unverifiable packages do not expose renderer code.
      }
      return new Response(null, { status: 404 })
    }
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
