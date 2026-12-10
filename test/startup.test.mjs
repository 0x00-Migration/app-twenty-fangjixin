import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { get } from 'node:http'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

test('HTTP serves the CRM while the queue worker is still starting', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'tw-start-'))
  let child, exited
  try {
    const hash = 'a'.repeat(64)
    const installed = join(directory, 'data/runtime', hash)
    await mkdir(join(installed, 'packages/twenty-server'), { recursive: true })
    await writeFile(join(installed, '.installed'), hash)
    await mkdir(join(directory, 'runtime'))
    await writeFile(join(directory, 'runtime/twenty.sha256'), hash)
    await symlink(resolve('runtime/native'), join(directory, 'runtime/native'))
    child = spawn(process.execPath, [fileURLToPath(new URL('./fixtures/supervisor.mjs', import.meta.url)), 'start'], {
      env: { ...process.env, TWENTY_TEST_LIFECYCLE: directory }, stdio: ['ignore', 'pipe', 'ignore'],
    })
    exited = once(child, 'exit')
    let log = ''
    child.stdout.on('data', chunk => { log += chunk })
    const deadline = Date.now() + 150000
    async function waitFor(check) {
      while (!check()) {
        if (Date.now() >= deadline || child.exitCode !== null || child.signalCode) throw Error('Startup fixture stopped: ' + log)
        await delay(30)
      }
    }
    await waitFor(() => existsSync(join(directory, 'server-listening')))
    assert.equal(existsSync(join(directory, 'worker-started')), false)
    await writeFile(join(directory, 'release-server'), '')
    await waitFor(() => log.includes('[twenty] server ready'))
    async function request(path) {
      const response = await new Promise((resolve, reject) => {
        get({ socketPath: join(directory, 'public.sock'), path }, resolve).once('error', reject)
      })
      let body = ''
      for await (const chunk of response) body += chunk
      assert.equal(response.statusCode, 200, body)
      assert.equal(body, 'CRM ready')
    }
    await request('/healthz')
    assert.equal(existsSync(join(directory, 'worker-started')), false)
    await request('/first-paint')
    await waitFor(() => existsSync(join(directory, 'worker-started')))
    assert.equal(await readFile(join(directory, 'worker-started'), 'utf8'), 'true')
    await request('/healthz')
    await writeFile(join(directory, 'release-worker'), '')
    await waitFor(() => log.includes('[twenty] worker ready'))
  } finally {
    child?.kill('SIGTERM')
    await exited
    await rm(directory, { recursive: true, force: true })
  }
})
