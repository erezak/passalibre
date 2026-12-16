/// <reference lib="dom" />
import { parentPort, workerData } from 'node:worker_threads'

// The plugin receives one fixed-size linear memory and no host functions.
const { wasm, input } = workerData as { wasm: Uint8Array<ArrayBuffer>; input: Uint8Array }
const bytes = Buffer.from(wasm)
function readUnsigned(offset: number) {
  let value = 0
  for (let index = 0; index < 5 && offset < bytes.length; index++) {
    const byte = bytes[offset++]
    value += (byte & 127) * 2 ** (index * 7)
    if (byte < 128 && value <= 0xffffffff) return { value, offset }
  }
  throw new Error('Invalid WebAssembly section.')
}
// Reject private memories and tables before compilation to prevent large guest allocations.
for (let offset = 8; offset < bytes.length;) {
  const type = bytes[offset++]
  const size = readUnsigned(offset)
  if ((type === 4 || type === 5) && readUnsigned(size.offset).value !== 0) {
    throw new Error('Community adapters must use the supplied memory and may not define tables.')
  }
  offset = size.offset + size.value
  if (offset > bytes.length) throw new Error('Invalid WebAssembly section.')
}

const moduleCode = new WebAssembly.Module(wasm)
const imports = WebAssembly.Module.imports(moduleCode)
if (imports.length !== 1 || imports[0].module !== 'passalibre' || imports[0].name !== 'memory' ||
    imports[0].kind !== 'memory') throw new Error('Invalid community adapter imports.')
const memory = new WebAssembly.Memory({ initial: 2, maximum: 2 })
const { reading_event } = new WebAssembly.Instance(moduleCode, { passalibre: { memory } }).exports
if (typeof reading_event !== 'function') throw new Error('Missing community adapter entry point.')
const view = new Uint8Array(memory.buffer)
view.set(input, 0)
const length: unknown = reading_event(input.byteLength)
if (typeof length !== 'number' || !Number.isInteger(length) || length < 0 || length > 32768) {
  throw new Error('Invalid community adapter output length.')
}
parentPort?.postMessage(length ? new TextDecoder('utf-8', { fatal: true }).decode(view.subarray(65536, 65536 + length)) : null)
