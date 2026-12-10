import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createReadStream, existsSync } from 'node:fs'
import { access, readFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { t as list } from 'tar'
import { startupPage } from '../src/startup-page.mjs'

const pkg = resolve(process.argv[2] || '.acde')
const manifest = JSON.parse(await readFile(join(pkg, 'package.json'), 'utf8'))
const app = manifest.acde.apps.find(app => app.id === 'twenty')
assert.equal(app?.entry, '/app/twenty/index.html')
assert.equal(await readFile(join(pkg, 'web/index.html'), 'utf8'), startupPage)
assert.equal(app?.backend?.entry, '/app/twenty/backend/server.js')
assert.equal(app.icon, 'team', 'The November Dopame launcher needs its built-in team icon')
const backend = join(pkg, 'backend')
const webEntry = await readFile(join(pkg, 'web/assets/index-BqUDOfxQ.js'), 'utf8')
assert.ok(!webEntry.includes('https://favicon.twenty.com/'),
  'Company avatars must render locally without requesting a favicon for each customer domain')
assert.ok(!webEntry.includes('https://twentyhq.github.io/placeholder-images/workspaces/twenty-logo.png'),
  'The default workspace logo still requires an external network connection')
assert.ok(webEntry.includes('from "./dopame-csv-import.js"'), 'The packaged browser entry must load CSV validation')
assert.ok(webEntry.includes('from "./dopame-company-handoff.js"'), 'The packaged company page must load its handoff checklist')
assert.ok(webEntry.includes('from "./dopame-sales-ui.js"'), 'The packaged CRM must open the sales workbench')
assert.ok(webEntry.includes('n="sign-up-mock-record-table-id",r="companies-mock";return k(Of.Provider,'),
  'The sign-in preview must supply its own list context on a cold authenticated deep link')
const assets = new Map()
const shell = await readFile(join(pkg, 'web/twenty-shell.html'))
assert.ok(shell.includes('id="root"'), 'The packaged page must be the upstream CRM shell')
assets.set('front/index.html', { source: shell, chunks: [] })
assets.set('front/twenty-shell.html', { source: shell, chunks: [] })
for (const name of ['csv-import', 'company-handoff', 'sales-ui']) {
  const path = 'assets/dopame-' + name + '.js'
  const source = await readFile(new URL('../src/' + name + '.mjs', import.meta.url))
  assert.deepEqual(await readFile(join(pkg, 'web', path)), source, path)
  assets.set('front/' + path, { source, chunks: [] })
}
for (const name of ['sales-rules.cjs', 'sales-workbench.cjs']) {
  assets.set('src/engine/core-modules/workspace/' + name, {
    source: await readFile(new URL('../src/' + name, import.meta.url)), chunks: [],
  })
}
assets.set('src/workspace-warmup.cjs', {
  source: await readFile(new URL('../src/workspace-warmup.cjs', import.meta.url)), chunks: [],
})
assets.set('front/assets/index-BqUDOfxQ.js', { source: Buffer.from(webEntry), chunks: [] })
const logoPath = 'icons/android/android-launchericon-192-192.png'
const logo = await readFile(new URL('../icon.png', import.meta.url))
assert.deepEqual(await readFile(join(pkg, 'web', logoPath)), logo)
assets.set('front/' + logoPath, { source: logo, chunks: [] })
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
const license = await readFile(new URL('../LICENSE', import.meta.url), 'utf8')
assert.equal(await readFile(join(backend, 'LICENSE'), 'utf8'), license)
const upstreamLicense = new URL('../upstream/LICENSE', import.meta.url)
if (existsSync(upstreamLicense)) assert.equal(await readFile(upstreamLicense, 'utf8'), license)
const archive = join(backend, 'runtime/twenty.tar.gz')
const hash = createHash('sha256')
for await (const buffer of createReadStream(archive)) hash.update(buffer)
assert.equal(hash.digest('hex'), (await readFile(join(backend, 'runtime/twenty.sha256'), 'utf8')).trim())
const paths = new Set()
const server = 'packages/twenty-server/dist/'
const omit = /(^|\/)(?:ee|enterprise|enterprise-edition)(?:\/|$)/i
await list({ file: archive, onReadEntry(entry) {
  assert.ok(!omit.test(entry.path), entry.path)
  assert.ok(!entry.path.startsWith('/') && !entry.path.split('/').includes('..'), entry.path)
  paths.add(entry.path)
  const asset = entry.path.startsWith(server) && assets.get(entry.path.slice(server.length))
  if (asset) entry.on('data', chunk => asset.chunks.push(chunk))
}})
for (const [path, asset] of assets) {
  assert.deepEqual(Buffer.concat(asset.chunks), asset.source, 'The server and desktop must serve the same ' + path)
}
for (const file of ['front/index.html', 'front/env-config.js', 'src/app.module.js', 'src/queue-worker/queue-worker.module.js']) {
  assert.ok(paths.has(server + file), file)
}
for (const file of ['src/main.js', 'src/queue-worker/queue-worker.js']) {
  assert.ok(!paths.has(server + file), 'Separate upstream entry leaked into distribution: ' + file)
}
await access(join(backend, 'runtime/native/postgres/lib/postgresql/pg_graphql.so'))
console.log('Package audit passed. Inspected ' + paths.size + ' archive entries, both process modes, Linux services, license and checksum.')
