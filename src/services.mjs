import { spawn, execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, rename, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { promisify } from 'node:util'
import pg from 'pg'

const exec = promisify(execFile)

async function initializePostgres(native, data, env) {
  const directory = join(data, 'postgres')
  if (existsSync(join(directory, 'PG_VERSION'))) return directory
  const stage = await mkdtemp(join(data, '.initdb-'))
  try {
    await exec(join(native, 'postgres/bin/initdb'), ['-D', stage, '--username=twenty',
      '--auth-local=trust', '--auth-host=reject', '--encoding=UTF8', '--locale=C'], { env })
    try {
      await rename(stage, directory)
    } catch (error) {
      if (!['ENOTEMPTY', 'EEXIST'].includes(error.code) || !existsSync(join(directory, 'PG_VERSION'))) throw error
    }
  } finally {
    await rm(stage, { force: true, recursive: true })
  }
  return directory
}

export async function startServices({ native, data, sockets, onExit }) {
  await mkdir(data, { recursive: true, mode: 0o700 })
  await mkdir(sockets, { recursive: true, mode: 0o700 })
  const redisData = join(data, 'redis')
  await mkdir(redisData, { recursive: true, mode: 0o700 })
  const postgresLib = join(native, 'postgres/lib')
  const env = { ...process.env, LC_ALL: 'C', TZ: 'UTC', LD_LIBRARY_PATH: postgresLib }
  const postgresData = await initializePostgres(native, data, env)
  const redisSocket = join(sockets, 'redis.sock')
  const database = new URL('postgres://twenty@localhost/postgres')
  database.searchParams.set('host', sockets)
  const databaseUrl = database.href
  const processes = []
  let failure
  let shutdown
  function start(bin, args, childEnv) {
    const child = spawn(bin, args, { env: childEnv, stdio: ['ignore', 'inherit', 'inherit'] })
    const done = new Promise(resolve => {
      child.once('error', error => { failure = error })
      child.once('close', (code, signal) => {
        if (!shutdown) {
          failure ??= new Error(bin + ' stopped (' + (signal || code) + ')')
          onExit?.(failure)
        }
        resolve()
      })
    })
    processes.push({ child, done })
  }
  function stop() {
    if (!shutdown) {
      shutdown = Promise.all(processes.map(({ done }) => done))
      for (const { child } of processes) child.kill('SIGINT')
    }
    return shutdown
  }
  try {
    start(join(native, 'postgres/bin/postgres'), ['-D', postgresData, '-c', 'listen_addresses=', '-c', 'shared_buffers=32MB',
      '-c', 'unix_socket_directories=' + sockets, '-c', 'unix_socket_permissions=0700', '-p', '5432'], env)
    start(join(native, 'redis/redis-server'), ['--port', '0', '--unixsocket', redisSocket,
      '--unixsocketperm', '700', '--dir', redisData, '--appendonly', 'yes', '--save', '',
      '--maxmemory-policy', 'noeviction'], process.env)
    const timeout = Date.now() + 30000
    let lastError
    while (Date.now() < timeout) {
      if (failure) throw failure
      const client = new pg.Client({ connectionString: databaseUrl, connectionTimeoutMillis: 500 })
      try {
        await client.connect()
        await client.query('SELECT 1')
        const reply = await exec(join(native, 'redis/redis-cli'), ['-s', redisSocket, 'PING'], { timeout: 1000 })
        if (reply.stdout.trim() === 'PONG') return { databaseUrl, redisSocket, stop }
      } catch (error) {
        lastError = error
      } finally {
        await client.end().catch(() => {})
      }
      await delay(100)
    }
    throw new Error('Timed out starting PostgreSQL and Redis', { cause: lastError })
  } catch (error) {
    await stop()
    throw error
  }
}
