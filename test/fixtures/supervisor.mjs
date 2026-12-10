import { createServer } from 'node:http'
import { readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { supervise } from '../../src/supervisor.mjs'

const directory = process.env.TWENTY_TEST_LIFECYCLE
switch (process.argv[2]) {
  case 'start':
    await supervise({
      entry: fileURLToPath(import.meta.url), runtime: join(directory, 'runtime'), data: join(directory, 'data'),
      sockets: join(directory, 'sockets'), port: join(directory, 'public.sock'),
    })
    break
  case 'migrate':
    break
  case 'server':
    createServer((request, response) => {
      if (request.url === '/first-paint') process.send({ type: 'foreground-ready' })
      response.end('CRM ready')
    }).listen(process.env.TWENTY_HTTP_SOCKET, async () => {
      await writeFile(join(directory, 'server-listening'), '')
      while (await readFile(join(directory, 'release-server')).catch(() => null) === null) await delay(20)
      process.send({ type: 'ready' })
    })
    break
  case 'worker':
    const serverReleased = await readFile(join(directory, 'release-server')).then(() => true, () => false)
    await writeFile(join(directory, 'worker-starting'), String(serverReleased))
    await rename(join(directory, 'worker-starting'), join(directory, 'worker-started'))
    while (await readFile(join(directory, 'release-worker')).catch(() => null) === null) await delay(20)
    process.send({ type: 'ready' })
    process.on('message', () => {})
    break
}
