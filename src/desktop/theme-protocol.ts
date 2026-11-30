export const themeScheme = 'passalibre-theme'

type ThemeResourceReader = (id: string, asset?: string) =>
  Promise<{ bytes: Uint8Array; mime: string } | null>

export function serveTheme(read: ThemeResourceReader) {
  return async (request: Request): Promise<Response> => {
    const url = new URL(request.url)
    const path = /^\/([a-z0-9]+(?:[.-][a-z0-9]+)*)\/(?:style\.css|assets\/([a-z0-9][a-z0-9_-]{0,47}\.(?:png|jpe?g|webp)))$/.exec(url.pathname)
    if (request.method !== 'GET' || url.protocol !== `${themeScheme}:` || url.host !== 'theme' ||
        !path || path[1].length > 80 || url.search || url.hash || url.username || url.password) {
      return new Response(null, { status: 404 })
    }
    try {
      const resource = await read(path[1], path[2])
      if (!resource) return new Response(null, { status: 404 })
      return new Response(new Uint8Array(resource.bytes), {
        headers: {
          'Content-Type': resource.mime,
          'X-Content-Type-Options': 'nosniff',
          'Cache-Control': 'no-store',
        },
      })
    } catch {
      return new Response(null, { status: 404 })
    }
  }
}
