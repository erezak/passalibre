import { execFile } from 'node:child_process'
import { realpath, stat } from 'node:fs/promises'
import { basename } from 'node:path'
import { promisify } from 'node:util'

const exec = promisify(execFile)
const serialPattern = /^[a-zA-Z0-9._-]{1,128}$/

export async function adb(tool: string, args: string[], message: string, timeout = 30_000) {
  const env = { ...process.env }
  delete env.ADB_SERVER_SOCKET
  delete env.ANDROID_ADB_SERVER_ADDRESS
  delete env.ANDROID_ADB_SERVER_PORT
  try {
    return (await exec(tool, args, { encoding: 'buffer', env, windowsHide: true, maxBuffer: 4 * 1024 * 1024, timeout })).stdout
  } catch {
    throw new Error(message)
  }
}

export async function usbDevice(tool: string) {
  const list = await adb(tool, ['devices', '-l'], 'Could not run Android Platform-Tools. Select the official adb executable.')
  const serial = (await adb(tool, ['-d', 'get-serialno'],
    'Connect one authorized Android device over USB, unlock it, and accept the USB debugging prompt.')).toString().trim()
  if (!serialPattern.test(serial) || serial === 'unknown' || serial.startsWith('emulator-')) return undefined
  for (const line of list.toString().split(/\r?\n/u)) {
    const [id, state, ...fields] = line.trim().split(/\s+/u)
    if (id !== serial || state !== 'device') continue
    const transport = fields.find(field => /^transport_id:[1-9]\d*$/u.test(field))?.slice('transport_id:'.length)
    if (!transport) continue
    const label = fields.find(field => /^model:[\w.-]{1,100}$/u.test(field))?.slice(6).replaceAll('_', ' ') || 'Android device'
    return { serial, label, transport }
  }
}

export async function resolveAdbTool(path: string) {
  const name = process.platform === 'win32' ? 'adb.exe' : 'adb'
  const target = await realpath(path)
  if (basename(path).toLowerCase() !== name || !(await stat(target)).isFile()) {
    throw new Error('Choose the adb executable from the installed Android SDK Platform-Tools.')
  }
  return target
}
