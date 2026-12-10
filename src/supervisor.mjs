import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createServer as createHttpServer } from 'node:http'
import { connect, createServer as createSocketServer } from 'node:net'
import { join } from 'node:path'
import { mkdir, readFile, unlink } from 'node:fs/promises'
import { migrateIfNeeded } from './database.mjs'
import { desktopDataDirectory, installationSecrets, unpackTwenty } from './installation.mjs'
import { startServices } from './services.mjs'
import { startupPage } from './startup-page.mjs'

async function removeStaleSocket(path) {
  const inUse = await new Promise((resolve, reject) => {
    const socket = connect(path)
    socket.once('connect', () => { socket.destroy(); resolve(true) })
    socket.once('error', error => {
      if (error.code === 'ENOENT') resolve(false)
      else if (error.code === 'ECONNREFUSED') unlink(path).then(() => resolve(false), reject)
      else reject(error)
    })
  })
  if (inUse) throw new Error('Twenty server is already using ' + path)
}

export async function supervise({ runtime, entry, data, sockets, port }) {
  const upstreamSocket = join(sockets, 'twenty.sock')
  const children = new Set()
  let services
  let stopped = false
  let ready = false
  let failed = false
  let shutdown
  let releaseWorker
  const firstView = new Promise(resolve => { releaseWorker = resolve })
  const startupSocket = join(sockets, 'boot.sock')
  const statusServer = createHttpServer((req, res) => {
    const html = req.method === 'GET' && (req.headers.accept || '').includes('text/html')
    const body = html ? startupPage : JSON.stringify({ status: failed ? 'failed' : 'starting' })
    res.writeHead(html && !failed ? 200 : 503, {
      'Content-Type': html ? 'text/html; charset=utf-8' : 'application/json',
      'Content-Length': Buffer.byteLength(body), 'Cache-Control': 'no-store', 'Retry-After': '2',
      Connection: 'close',
    })
    res.end(body)
  })
  // Dopame can half-close the request side before the backend has produced its response.
  // Keep the other direction open. This also forwards upgraded connections without decoding them.
  const http = createSocketServer({ allowHalfOpen: true }, client => {
    const destination = connect(ready ? upstreamSocket : startupSocket)
    client.pipe(destination, { end: false })
    destination.pipe(client, { end: false })
    destination.on('end', () => client.end())
    destination.on('error', () => client.destroy())
    client.on('error', () => destination.destroy())
    client.on('close', () => destination.destroy())
  })

  function stop() {
    if (shutdown) return shutdown
    stopped = true
    releaseWorker()
    ready = false
    http.close()
    statusServer.close()
    statusServer.closeAllConnections?.()
    for (const child of children) child.kill('SIGTERM')
    shutdown = Promise.resolve(services?.stop())
    return shutdown
  }
  function fail(error) {
    if (stopped) return
    console.error('[twenty]', error)
    failed = true
    process.exitCode = 1
    void stop()
  }
  function run(mode, cwd, env) {
    if (stopped) throw new Error('Twenty has stopped')
    // Reserve room for the renderer and database within the desktop's 1 GiB limit.
    const args = process.versions.bun ? ['--smol', entry, mode] : [entry, mode]
    const child = spawn(process.execPath, args, {
      cwd, env, stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
    })
    children.add(child)
    return new Promise((resolve, reject) => {
      let acknowledged = false
      child.on('message', message => {
        if (mode === 'server' && message?.type === 'foreground-ready') releaseWorker()
        if (!acknowledged && message?.type === 'ready') {
          acknowledged = true
          console.info('[twenty] ' + mode + ' ready')
          resolve()
        }
      })
      child.on('error', reject)
      child.once('exit', (code, signal) => {
        children.delete(child)
        if (mode === 'migrate' && code === 0) return resolve()
        const error = new Error('Twenty ' + mode + ' stopped (' + (signal || code) + ')')
        if (!acknowledged) reject(error)
        else if (!stopped) fail(error)
      })
    })
  }
  process.once('SIGTERM', stop)
  process.once('SIGINT', stop)
  await mkdir(sockets, { recursive: true, mode: 0o700 })
  try {
    await removeStaleSocket(startupSocket)
    await new Promise((done, reject) => {
      statusServer.once('error', reject)
      statusServer.listen(startupSocket, done)
    })
    http.on('error', fail)
    http.listen(port)
    await mkdir(data, { recursive: true, mode: 0o700 })
    const persistent = await desktopDataDirectory(data)
    if (persistent !== data) {
      data = persistent
      await mkdir(data, { recursive: true, mode: 0o700 })
      console.info('[twenty] using persistent desktop app storage')
    }
    const cwd = await unpackTwenty(runtime, data)
    if (stopped) return
    await removeStaleSocket(upstreamSocket)
    services = await startServices({ native: join(runtime, 'native'), data, sockets, onExit: fail })
    if (stopped) return await services.stop()
    const origin = process.env.TWENTY_PUBLIC_ORIGIN || 'http://acde.local'
    const env = {
      ...process.env, ...await installationSecrets(data), NODE_ENV: 'production',
      PG_DATABASE_URL: services.databaseUrl, PGHOST: sockets, TWENTY_REDIS_SOCKET: services.redisSocket,
      TWENTY_HTTP_SOCKET: upstreamSocket, PORT: String(port),
      SERVER_URL: origin, FRONT_BASE_URL: origin, STORAGE_TYPE: 'local', STORAGE_LOCAL_PATH: join(data, 'files'),
      MESSAGE_QUEUE_TYPE: 'bull-mq', CACHE_STORAGE_TYPE: 'redis',
      AUTH_PASSWORD_ENABLED: 'true', IS_SIGN_UP_DISABLED: 'false', TELEMETRY_ENABLED: 'false',
      EMAIL_DRIVER: 'logger', LOG_LEVELS: 'error,warn,log',
    }
    // Cover both the bundled adapter migrations and the exact upstream archive.
    const revision = createHash('sha256').update(await readFile(entry))
      .update(await readFile(join(runtime, 'twenty.sha256'))).digest('hex')
    const migrated = await migrateIfNeeded(services.databaseUrl, revision, () => run('migrate', cwd, env))
    console.info(migrated ? '[twenty] schema migrations completed' : '[twenty] stored schema revision verified')
    await run('server', cwd, env)
    if (stopped) return
    ready = true
    // A headless client, another landing page or an unattended launch still starts the queue.
    const deadline = setTimeout(releaseWorker, 15000)
    await firstView
    clearTimeout(deadline)
    if (stopped) return
    await run('worker', cwd, env)
  } catch (error) {
    fail(error)
  }
}
