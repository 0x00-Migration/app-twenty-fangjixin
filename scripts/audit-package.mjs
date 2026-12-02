import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { access, readFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { t as list } from 'tar'

const pkg = resolve(process.argv[2] || '.acde')
const manifest = JSON.parse(await readFile(join(pkg, 'package.json'), 'utf8'))
const app = manifest.acde.apps.find(app => app.id === 'twenty')
assert.equal(app?.backend?.entry, '/app/twenty/backend/server.js')
const backend = join(pkg, 'backend')
await access(join(pkg, 'web/assets/index-BqUDOfxQ.js'))
await access(join(pkg, 'web/fonts/inter.css'))
const js = await readFile(join(backend, 'server.js'), 'utf8')
for (const mode of ['server', 'worker', 'migrate']) assert.ok(js.includes('"' + mode + '"'), mode)
for (const bin of ['postgres/bin/postgres', 'postgres/bin/initdb', 'redis/redis-server', 'redis/redis-cli']) {
  const path = join(backend, 'runtime/native', bin)
  await access(path, 1)
  const elf = (await readFile(path)).subarray(0, 20)
  assert.equal(elf.readUInt32BE(), 0x7f454c46, bin)
  assert.equal(elf.readUInt16LE(18), 62, bin + ' must run on x86_64')
}
assert.equal(await readFile(join(backend, 'LICENSE'), 'utf8'), await readFile('upstream/LICENSE', 'utf8'))
const archive = join(backend, 'runtime/twenty.tar.gz')
const hash = createHash('sha256')
for await (const buffer of createReadStream(archive)) hash.update(buffer)
assert.equal(hash.digest('hex'), (await readFile(join(backend, 'runtime/twenty.sha256'), 'utf8')).trim())
const paths = new Set()
const omit = /(^|\/)(?:ee|enterprise|enterprise-edition)(?:\/|$)/i
await list({ file: archive, onReadEntry(entry) {
  assert.ok(!omit.test(entry.path), entry.path)
  assert.ok(!entry.path.startsWith('/') && !entry.path.split('/').includes('..'), entry.path)
  paths.add(entry.path)
}})
const server = 'packages/twenty-server/dist/'
for (const file of ['front/index.html', 'front/env-config.js', 'src/app.module.js', 'src/queue-worker/queue-worker.module.js']) {
  assert.ok(paths.has(server + file), file)
}
for (const file of ['src/main.js', 'src/queue-worker/queue-worker.js']) {
  assert.ok(!paths.has(server + file), 'Separate upstream entry leaked into distribution: ' + file)
}
await access(join(backend, 'runtime/native/postgres/lib/postgresql/pg_graphql.so'))
console.log('Package audit passed. Inspected ' + paths.size + ' archive entries, both process modes, Linux services, license and checksum.')
