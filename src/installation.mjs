import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { createReadStream, existsSync } from 'node:fs'
import { link, mkdir, mkdtemp, readFile, rename, rm, stat, statfs, writeFile } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { x as extract } from 'tar'

const run = promisify(execFile)

export async function desktopDataDirectory(data) {
  const base = dirname(dirname(data))
  if (process.platform !== 'linux' || basename(base) !== 'acde' || data !== join(base, 'apps/twenty')) return data
  const privateStore = join(base, 'storage/app-twenty')
  // The December desktop mounts this app's private store on disk, but its
  // advertised backend directory can be inside a disposable tmpfs home.
  const isMemory = type => [0x01021994, 0x858458f6].includes(type >>> 0)
  const temporary = isMemory((await statfs(data)).type)
  if (!existsSync(privateStore) || isMemory((await statfs(privateStore)).type)) {
    if (temporary) throw new Error('Twenty requires persistent desktop storage for CRM records')
    return data
  }
  const durable = join(privateStore, 'backend')
  if (temporary) return durable
  // Existing installations keep their authoritative database across OS upgrades.
  if (existsSync(join(durable, 'postgres/PG_VERSION'))) {
    if (!existsSync(join(data, 'postgres/PG_VERSION'))) return durable
    const [oldDirectory, newDirectory] = await Promise.all([stat(data), stat(durable)])
    if (oldDirectory.dev !== newDirectory.dev || oldDirectory.ino !== newDirectory.ino) {
      throw new Error('Two independent Twenty databases exist. Inspect ' + data + ' and ' + durable)
    }
  }
  return data
}

export async function unpackTwenty(runtime, data) {
  const expected = (await readFile(join(runtime, 'twenty.sha256'), 'utf8')).trim()
  if (!/^[a-f0-9]{64}$/.test(expected)) throw new Error('Invalid Twenty package checksum')
  const cache = join(data, 'runtime')
  const target = join(cache, expected)
  const server = join(target, 'packages/twenty-server')
  if (existsSync(join(target, '.installed'))) return server
  await mkdir(cache, { recursive: true, mode: 0o700 })
  const stage = await mkdtemp(join(cache, '.install-'))
  try {
    const archive = join(runtime, 'twenty.tar.gz')
    const sha = createHash('sha256')
    for await (const chunk of createReadStream(archive)) sha.update(chunk)
    if (sha.digest('hex') !== expected) throw new Error('Twenty application archive checksum mismatch')
    try {
      await run('tar', ['-xzf', archive, '--no-same-owner', '-C', stage])
    } catch (error) {
      if (error.code !== 'ENOENT') throw error
      await extract({ file: archive, cwd: stage, preserveOwner: false, strict: true })
    }
    await writeFile(join(stage, '.installed'), expected)
    try {
      await rename(stage, target)
    } catch (error) {
      if (!['ENOTEMPTY', 'EEXIST'].includes(error.code) || !existsSync(join(target, '.installed'))) throw error
    }
    return server
  } finally {
    await rm(stage, { recursive: true, force: true })
  }
}

export async function installationSecrets(data) {
  const path = join(data, 'secrets.json')
  const keys = ['ACCESS_TOKEN_SECRET', 'LOGIN_TOKEN_SECRET', 'REFRESH_TOKEN_SECRET', 'FILE_TOKEN_SECRET']
  if (!existsSync(path)) {
    const temp = join(data, '.secrets-' + randomUUID())
    const values = Object.fromEntries(keys.map(key => [key, randomBytes(32).toString('hex')]))
    try {
      await writeFile(temp, JSON.stringify(values), { mode: 0o600, flag: 'wx' })
      try {
        await link(temp, path)
      } catch (error) {
        if (error.code !== 'EEXIST') throw error
      }
    } finally {
      await rm(temp, { force: true })
    }
  }
  const values = JSON.parse(await readFile(path, 'utf8'))
  if (keys.some(key => !/^[0-9a-f]{64}$/.test(values[key]))) throw new Error('Invalid installation secrets')
  return Object.fromEntries(keys.map(key => [key, values[key]]))
}
