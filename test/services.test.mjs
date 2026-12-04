import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdtemp, mkdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { promisify } from 'node:util'

const exec = promisify(execFile)
const source = new URL('../src/services.mjs', import.meta.url)
const native = process.env.TWENTY_NATIVE_DIR || new URL('../runtime/native/', import.meta.url).pathname

test('the bundled database and queue use private sockets and retain data across application restarts', async () => {
  assert.ok(existsSync(source), 'The application needs its service launcher')
  const { startServices } = await import(source)
  const { Client } = await import('pg')
  const root = await mkdtemp(join(tmpdir(), 'tw-'))
  const data = join(root, 'data')
  const sockets = join(root, 'sock')
  await mkdir(sockets, { mode: 0o700 })
  let running
  let db
  async function connect() {
    running = await startServices({ native, data, sockets })
    db = new Client({ connectionString: running.databaseUrl })
    await db.connect()
  }
  async function stop() {
    await db?.end()
    db = undefined
    await running?.stop()
    running = undefined
  }
  const redis = async (...args) => (await exec(join(native, 'redis', 'redis-cli'),
    ['-s', join(sockets, 'redis.sock'), '--raw', ...args])).stdout.trim()
  try {
    await connect()
    assert.equal((await db.query('SHOW listen_addresses')).rows[0].listen_addresses, '')
    assert.equal((await db.query('SHOW shared_buffers')).rows[0].shared_buffers, '32MB')
    assert.equal(await redis('CONFIG', 'GET', 'port'), 'port\n0')
    await db.query('CREATE EXTENSION pg_graphql')
    const graphql = await db.query('SELECT graphql.resolve($1) AS result', ['{ __typename }'])
    assert.equal(graphql.rows[0].result.data.__typename, 'Query')
    await db.query('CREATE TABLE restart_probe (value text)')
    await db.query('INSERT INTO restart_probe VALUES ($1)', ['saved opportunity'])
    assert.equal(await redis('SET', 'queue:probe', 'pending'), 'OK')
    await stop()
    await connect()
    assert.equal((await db.query('SELECT value FROM restart_probe')).rows[0].value, 'saved opportunity')
    assert.equal(await redis('GET', 'queue:probe'), 'pending')
  } finally {
    await stop()
    await rm(root, { recursive: true, force: true })
  }
})
