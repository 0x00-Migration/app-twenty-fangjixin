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

test('a workspace runs each new schema revision once and retries an interrupted migration', async () => {
  const { startServices } = await import(source)
  const { migrateIfNeeded } = await import('../src/database.mjs')
  const { Client } = await import('pg')
  const root = await mkdtemp(join(tmpdir(), 'tw-mig-'))
  let services
  let db
  try {
    const sockets = join(root, 'sock')
    await mkdir(sockets, { mode: 0o700 })
    services = await startServices({ native, data: join(root, 'data'), sockets })
    db = new Client({ connectionString: services.databaseUrl })
    await db.connect()
    await db.query('CREATE TABLE saved_customer (name text)')
    await db.query("INSERT INTO saved_customer VALUES ('Harbor')")
    const first = 'a'.repeat(64)
    const upgrade = 'b'.repeat(64)
    let runs = 0
    const migrate = () => { runs++; return db.query('SELECT pg_sleep(0.1)') }
    const check = (revision, action = migrate) => migrateIfNeeded(services.databaseUrl, revision, action)
    assert.deepEqual((await Promise.all([check(first), check(first)])).sort(), [false, true])
    assert.equal(await check(first), false)
    await assert.rejects(check(upgrade, () => { throw Error('migration interrupted') }), /migration interrupted/)
    assert.equal(await check(first), true, 'a rollback rechecks a partially applied upgrade')
    assert.equal(await check(upgrade), true)
    assert.equal(await check(upgrade), false)
    assert.equal(runs, 3)
    assert.deepEqual((await db.query('SELECT name FROM saved_customer')).rows, [{ name: 'Harbor' }])
  } finally {
    await db?.end()
    await services?.stop()
    await rm(root, { recursive: true, force: true })
  }
})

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
