import mdns = require('multicast-dns')
import { isIP } from 'node:net'
import { networkInterfaces } from 'node:os'

export type DiscoveredBooklane = { name: string; host: string; port: number }
const service = '_booklane-sync._tcp.local'

function openMulticastSocket() {
  try { networkInterfaces() } catch { return undefined }
  return mdns()
}

export function discoverBooklane(timeoutMs = 4000, openSocket = openMulticastSocket): Promise<DiscoveredBooklane[]> {
  const dns = openSocket()
  if (!dns) return Promise.resolve([])
  return new Promise(resolve => {
    const instances = new Set<string>()
    const targets = new Map<string, { target: string; port: number }>()
    const addresses = new Map<string, string>()
    const normalize = (value: string) => value.replace(/\.$/u, '').toLowerCase()
    let done = false
    const finish = () => {
      if (done) return
      done = true
      clearInterval(query)
      clearTimeout(timeout)
      dns.destroy()
      const results: DiscoveredBooklane[] = []
      for (const name of instances) {
        const target = targets.get(name)
        const host = target && addresses.get(target.target)
        if (target && host) results.push({ name: name.slice(0, -service.length - 1), host, port: target.port })
      }
      resolve(results)
    }
    dns.on('error', finish)
    dns.on('warning', () => {})
    dns.on('response', packet => {
      for (const record of [...packet.answers, ...packet.additionals]) {
        const name = normalize(record.name)
        if (record.type === 'PTR' && name === service && typeof record.data === 'string') {
          const instance = normalize(record.data)
          if (instance.endsWith('.' + service) && instances.size < 100) instances.add(instance)
        } else if (record.type === 'SRV' && name.endsWith('.' + service) && targets.size < 100) {
          const { target, port } = record.data
          if (typeof target === 'string' && Number.isInteger(port) && port > 0 && port <= 65535) {
            targets.set(name, { target: normalize(target), port })
          }
        } else if (record.type === 'A' && typeof record.data === 'string' && isIP(record.data) === 4 && addresses.size < 200) {
          addresses.set(name, record.data)
        }
      }
      for (const instance of instances) {
        if (!targets.has(instance)) dns.query(instance, 'SRV')
        else {
          const target = targets.get(instance)!.target
          if (!addresses.has(target)) dns.query(target, 'A')
        }
      }
    })
    const browse = () => dns.query(service, 'PTR')
    dns.on('ready', browse)
    const query = setInterval(browse, 1000)
    const timeout = setTimeout(finish, timeoutMs)
  })
}
