import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { server, worker } from './runtime/entrypoints.mjs'
import { migrate } from './src/database.mjs'
import { supervise } from './src/supervisor.mjs'

const entry = fileURLToPath(import.meta.url)
const mode = process.argv[2]
const cwd = process.cwd()
switch (mode) {
  case undefined:
    if (!process.env.ACDE_APP_DATA || !process.env.ACDE_APP_SOCKETS) throw new Error('Start Twenty through the Dopame runtime')
    await supervise({
      entry, runtime: join(dirname(entry), 'runtime'), data: resolve(process.env.ACDE_APP_DATA),
      sockets: resolve(process.env.ACDE_APP_SOCKETS), port: Number(process.env.PORT || 3000),
    })
    break
  case 'migrate':
    await migrate(createRequire(join(cwd, 'package.json')))
    break
  case 'server':
    server(createRequire(join(cwd, 'dist/src/main.js')))
    break
  case 'worker':
    worker(createRequire(join(cwd, 'dist/src/queue-worker/queue-worker.js')))
    break
  default:
    throw new Error('Unknown Twenty process mode: ' + mode)
}
