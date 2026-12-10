import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream, existsSync } from 'node:fs'
import { lstat, mkdir, mkdtemp, readdir, readFile, readlink, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { c as pack, x as unpack } from 'tar'
import { startupPage } from '../src/startup-page.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const native = join(root, 'runtime/native')
const twenty = join(root, 'runtime/twenty.tar.gz')
const web = join(root, 'build')
const vendor = join(root, 'vendor')
const archive = join(vendor, 'native-linux-x64.tar.gz')
const manifest = join(vendor, 'runtime.json')
const scratch = join(root, '.cache')

async function fileHash(path) {
  const hash = createHash('sha256')
  for await (const part of createReadStream(path)) hash.update(part)
  return hash.digest('hex')
}

// Include file names, executable bits and symlink targets without following links outside a tree.
async function treeHash(base, names, permissions = true) {
  const hash = createHash('sha256')
  async function visit(name) {
    const path = join(base, name)
    const info = await lstat(path)
    hash.update(name + '\0')
    if (permissions && !info.isSymbolicLink()) hash.update((info.mode & 0o777).toString(8) + '\0')
    if (info.isSymbolicLink()) hash.update('link:' + await readlink(path))
    else if (info.isDirectory()) {
      hash.update('dir')
      for (const item of (await readdir(path)).sort()) await visit(name + '/' + item)
    } else {
      hash.update('file:')
      hash.update(await fileHash(path))
    }
    hash.update('\0')
  }
  for (const name of names) await visit(name)
  return hash.digest('hex')
}

async function sources() {
  const scripts = (await readdir(join(root, 'scripts'))).filter(name =>
    name.startsWith('apply-') || name.startsWith('prepare-') || ['check-image.cjs', 'collect-twenty.sh'].includes(name))
  return treeHash(root, [
    '.gitmodules', 'bun.lock', 'icon.png', 'licenses', 'patches',
    ...scripts.sort().map(name => 'scripts/' + name),
    ...['company-handoff.mjs', 'csv-import.mjs', 'sales-rules.cjs', 'sales-ui.mjs',
      'sales-workbench.cjs', 'table-view-data.mjs', 'workspace-warmup.cjs'].map(name => 'src/' + name),
  ], false)
}

async function replaceDirectory(source, destination, backup) {
  if (existsSync(destination)) await rename(destination, backup)
  try {
    await rename(source, destination)
  } catch (error) {
    if (!existsSync(destination) && existsSync(backup)) await rename(backup, destination)
    throw error
  }
}

await mkdir(scratch, { recursive: true })
const stamp = join(scratch, 'bundled-runtime.sha256')
const sourceHash = await sources()
const record = process.argv[2] === '--record'
const metadata = record ? null : JSON.parse(await readFile(manifest, 'utf8'))
if (!record && metadata.sources !== sourceHash) {
  console.log('Inputs to the bundled Linux runtime changed. Rebuilding them from upstream.')
  execFileSync('sh', ['scripts/prepare-runtime.sh'], { cwd: root, stdio: 'inherit' })
} else {
  const expected = (await readFile(join(root, 'runtime/twenty.sha256'), 'utf8')).trim()
  if (await fileHash(twenty) !== expected) throw Error('The bundled Twenty archive failed SHA-256 verification')
  const stage = await mkdtemp(join(scratch, 'materialize-'))
  try {
    if (record) {
      await mkdir(vendor, { recursive: true })
      const file = join(stage, 'native.tar.gz')
      await pack({ file, cwd: process.argv[3] || native, gzip: true, portable: true, noMtime: true },
        ['postgres', 'redis', 'versions.json'])
      const next = { sources: sourceHash, native: await fileHash(file) }
      await writeFile(join(stage, 'runtime.json'), JSON.stringify(next, null, 2) + '\n')
      await rename(file, archive)
      await rename(join(stage, 'runtime.json'), manifest)
    } else {
      if (await fileHash(archive) !== metadata.native) throw Error('The bundled Linux services failed SHA-256 verification')
      const inputs = createHash('sha256').update(expected + metadata.native + startupPage).digest('hex')
      const products = ['runtime/native', 'build']
      const saved = existsSync(stamp) ? (await readFile(stamp, 'utf8')).trim().split('\n') : []
      if (saved[0] === inputs && existsSync(native) && existsSync(web) && saved[1] === await treeHash(root, products)) {
        console.log('Verified bundled Twenty, PostgreSQL and Redis.')
      } else {
        const nextNative = join(stage, 'native')
        const nextWeb = join(stage, 'web')
        await mkdir(nextNative)
        await mkdir(nextWeb)
        await unpack({ cwd: nextNative, file: archive, strict: true, preserveOwner: false })
        await unpack({ cwd: nextWeb, file: twenty, strip: 4, strict: true, preserveOwner: false },
          ['packages/twenty-server/dist/front'])
        await writeFile(join(nextWeb, 'index.html'), startupPage)
        await replaceDirectory(nextNative, native, join(stage, 'previous-native'))
        await replaceDirectory(nextWeb, web, join(stage, 'previous-web'))
        await writeFile(join(stage, 'stamp'), inputs + '\n' + await treeHash(root, products) + '\n')
        await rename(join(stage, 'stamp'), stamp)
        console.log('Prepared bundled Twenty, PostgreSQL and Redis for Linux x86_64.')
      }
      // A fresh Bun resolver sees project-local dependencies installed during this acdev invocation.
      const backend = await Bun.build({ entrypoints: [join(root, 'server.ts')], target: 'node',
        format: 'esm', external: ['bun', 'bun:*'] })
      if (!backend.success) throw new AggregateError(backend.logs, 'Could not bundle the Twenty backend')
      await Bun.write(join(stage, 'backend.mjs'), backend.outputs[0])
      await rename(join(stage, 'backend.mjs'), join(scratch, 'twenty-backend.mjs'))
    }
  } finally {
    await rm(stage, { recursive: true, force: true })
  }
}
