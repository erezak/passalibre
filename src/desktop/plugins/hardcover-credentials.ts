import { randomUUID } from 'node:crypto'
import { constants } from 'node:fs'
import { lstat, mkdir, open, rename, unlink } from 'node:fs/promises'
import { join } from 'node:path'

const credentialFile = 'hardcover-credentials.bin'
const credentialLimit = 128 * 1024

type Encryption = {
  encrypt(plain: string): Promise<Buffer>
  decrypt(bytes: Buffer): Promise<string>
}

export function createHardcoverCredentialStore(profile: string, encryption: Encryption) {
  const file = join(profile, credentialFile)
  let pending = Promise.resolve()

  function run<T>(operation: () => Promise<T>): Promise<T> {
    const result = pending.then(operation).catch(() => {
      throw new Error('Could not access stored Hardcover credentials.')
    })
    pending = result.then(() => {}, () => {})
    return result
  }

  async function syncDirectory() {
    if (process.platform === 'win32') return
    const directory = await open(profile, constants.O_RDONLY)
    try {
      await directory.sync().catch((error: NodeJS.ErrnoException) => {
        if (error.code !== 'EINVAL' && error.code !== 'ENOTSUP') throw error
      })
    } finally {
      await directory.close()
    }
  }

  return {
    read: () => run(async () => {
      const initial = await lstat(file, { bigint: true }).catch((error: NodeJS.ErrnoException) => {
        if (error.code !== 'ENOENT') throw error
      })
      if (!initial) return undefined
      if (!initial.isFile() || initial.nlink !== 1n) throw new Error()

      const input = await open(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0))
      try {
        const info = await input.stat({ bigint: true })
        if (!info.isFile() || info.nlink !== 1n || info.dev !== initial.dev || info.ino !== initial.ino ||
            info.size === 0n || info.size > BigInt(credentialLimit)) throw new Error()

        const bytes = Buffer.alloc(Number(info.size) + 1)
        let size = 0
        while (size < bytes.length) {
          const { bytesRead } = await input.read(bytes, size, bytes.length - size, size)
          if (!bytesRead) break
          size += bytesRead
        }
        if (BigInt(size) !== info.size) throw new Error()
        return await encryption.decrypt(bytes.subarray(0, size))
      } finally {
        await input.close()
      }
    }),

    write: (value: string) => run(async () => {
      const bytes = await encryption.encrypt(value)
      if (bytes.length === 0 || bytes.length > credentialLimit) throw new Error()

      await mkdir(profile, { recursive: true, mode: 0o700 })
      const staged = join(profile, `.hardcover-credentials-${randomUUID()}.tmp`)
      const output = await open(staged, 'wx', 0o600)
      try {
        try {
          await output.writeFile(bytes)
          await output.sync()
        } finally {
          await output.close()
        }
        await rename(staged, file)
        await syncDirectory()
      } catch (error) {
        await unlink(staged).catch(() => {})
        throw error
      }
    }),

    clear: () => run(async () => {
      try {
        await unlink(file)
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return
        throw error
      }
      await syncDirectory()
    }),
  }
}
