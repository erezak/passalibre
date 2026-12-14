import { net, type Session } from 'electron'

export function resolveOneDriveRedirect(session: Session, url: URL, authorization: string): Promise<string> {
  const signal = AbortSignal.timeout(60_000)
  return new Promise((resolve, reject) => {
    const request = net.request({
      session, url: url.href, headers: { Authorization: authorization }, redirect: 'manual',
      credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer', bypassCustomProtocolHandlers: true,
    })
    const finish = (error?: Error, location?: string) => {
      signal.removeEventListener('abort', abort)
      if (error) reject(error)
      else if (location) resolve(location)
      request.abort()
    }
    const abort = () => finish(new Error('OneDrive timed out while preparing the download.'))
    signal.addEventListener('abort', abort, { once: true })
    request.once('redirect', (status, _method, location) => {
      if (status === 302 && location) finish(undefined, location)
      else finish(new Error('OneDrive returned an unexpected download redirect.'))
    })
    request.once('response', response => {
      finish(new Error(`OneDrive could not prepare the download (HTTP ${response.statusCode}).`))
    })
    request.once('error', () => finish(new Error('Could not connect to OneDrive to prepare the download.')))
    request.end()
  })
}
