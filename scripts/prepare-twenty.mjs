import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { createReadStream, existsSync } from 'node:fs'
import { copyFile, mkdir, mkdtemp, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises'
import { dirname, join, posix } from 'node:path'
import { brotliDecompressSync } from 'node:zlib'
import { fileURLToPath } from 'node:url'
import { transform } from '@swc/core'
import { startupPage } from '../src/startup-page.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const upstream = join(root, 'upstream')
const revision = 'eeb8fff7076c711063ef5de6e1c717ce7f124047'
const image = 'twentycrm/twenty@sha256:9903c3b1463dffe8abbc3d1cea2d018af7d988d040c947e25623f5baae54d501'
const server = 'packages/twenty-server'
const api = [
  'instrument',
  'engine/core-modules/workspace/workspace.resolver',
  'engine/api/graphql/graphql-config/hooks/use-cached-metadata',
  'engine/api/graphql/graphql-query-runner/graphql-query-runner.service',
  'engine/api/graphql/graphql-query-runner/graphql-query-parsers/graphql-query-filter/graphql-query-filter-field.parser',
  'engine/api/graphql/graphql-query-runner/utils/compute-where-condition-parts',
  'engine/core-modules/cache-storage/cache-storage.module-factory',
  'engine/core-modules/message-queue/message-queue.module-factory',
  'engine/core-modules/serverless/drivers/utils/compile-typescript',
  'modules/calendar/calendar-event-import-manager/drivers/google-calendar/providers/google-calendar.provider',
  'modules/connected-account/email-alias-manager/drivers/google/google-email-alias-manager.service',
  'modules/connected-account/oauth2-client-manager/drivers/google/google-oauth2-client-manager.service',
  'modules/messaging/message-import-manager/drivers/gmail/providers/gmail-client.provider',
]
const modes = { server: 'main', worker: 'queue-worker/queue-worker' }
const files = [...api, ...Object.values(modes)]
const output = join(root, 'runtime')
const git = (...args) => execFileSync('git', ['-C', upstream, ...args], { encoding: 'utf8' }).trim()

// acdev dev watches runtime/. Keep a verified build read-only until an input or output changes.
async function fingerprint(paths) {
  const hash = createHash('sha256')
  async function visit(path) {
    const file = join(root, path)
    hash.update(path + '\0')
    if ((await stat(file)).isDirectory()) {
      for (const name of (await readdir(file)).sort()) await visit(join(path, name))
    } else {
      const content = createHash('sha256')
      for await (const chunk of createReadStream(file)) content.update(chunk)
      hash.update(content.digest())
    }
  }
  for (const path of paths) await visit(path)
  return hash.digest('hex')
}

if (git('rev-parse', 'HEAD') !== revision || git('status', '--porcelain', '--untracked-files=no')) {
  throw new Error('Initialize the clean, pinned Twenty v0.31.3 submodule before building.')
}
const scratch = join(root, '.cache')
const stamp = join(scratch, 'twenty-build.sha256')
const inputs = await fingerprint(['bun.lock', 'package.json', 'icon.png', 'patches', 'scripts', 'src'])
const products = ['runtime/twenty.tar.gz', 'runtime/entrypoints.mjs', 'runtime/twenty.sha256', 'build']
try {
  const [previousInputs, previousProducts] = (await readFile(stamp, 'utf8')).trim().split('\n')
  if (inputs === previousInputs && await fingerprint(products) === previousProducts) {
    console.log('Twenty archive and web assets are current.')
    process.exit(0)
  }
} catch (error) {
  if (error.code !== 'ENOENT') throw error
}
await mkdir(scratch, { recursive: true })
await mkdir(output, { recursive: true })
const stage = await mkdtemp(join(scratch, 'twenty-'))
try {
  for (const name of files) {
    const path = join(server, 'src', name + '.ts')
    await mkdir(join(stage, dirname(path)), { recursive: true })
    await copyFile(join(upstream, path), join(stage, path))
  }
  for (const patch of (await readdir(join(root, 'patches'))).filter(p => p.endsWith('.patch')).sort()) {
    execFileSync('patch', ['-p1', '-i', join(root, 'patches', patch)], { cwd: stage, stdio: 'inherit' })
  }
  const yogaFiles = ['cjs', 'esm'].map(format => 'node_modules/@whatwg-node/server/' + format + '/utils.js')
  const yogaSource = execFileSync('docker', ['run', '--rm', '--platform', 'linux/amd64', '--entrypoint', 'tar',
    image, '-C', '/app', '-cf', '-', ...yogaFiles])
  execFileSync('tar', ['-xf', '-', '-C', stage], { input: yogaSource })
  execFileSync('patch', ['-p1', '-i', join(root, 'patches/runtime/05-graphql-bun-request.patch')], {
    cwd: stage, stdio: 'inherit',
  })

  const sourceTree = git('ls-tree', '-r', 'HEAD', '--', server + '/src', 'packages/twenty-emails/src')
  await writeFile(join(stage, 'source-tree.txt'), sourceTree + '\n')
  const entries = []
  for (const name of files) {
    const source = await readFile(join(stage, server, 'src', name + '.ts'), 'utf8')
    const compiled = await transform(source, {
      filename: name + '.ts', swcrc: false, configFile: false,
      jsc: {
        target: 'es2021', keepClassNames: true,
        parser: { syntax: 'typescript', decorators: true, dynamicImport: true },
        transform: { legacyDecorator: true, decoratorMetadata: true },
      },
      // Register the original drivers at boot and load their SDKs on the first call.
      module: { type: 'commonjs', lazy: ['googleapis', 'typescript'] },
    })
    const code = compiled.code.replace(/require\((['"])src\/([^'"]+)\1\)/g, (_, quote, request) => {
      const relative = posix.relative(posix.dirname(name), request)
      return 'require(' + JSON.stringify(relative.startsWith('.') ? relative : './' + relative) + ')'
    })
    const mode = Object.keys(modes).find(key => modes[key] === name)
    if (mode) {
      entries.push('export function ' + mode + '(require) {\nconst exports = {};\n' + code + '\n}\n')
    } else {
      const target = join(stage, 'overrides', name + '.js')
      await mkdir(dirname(target), { recursive: true })
      await writeFile(target, code)
    }
  }
  await writeFile(join(stage, 'entrypoints.mjs'), entries.join('\n'))
  const binaries = [
    ['sharp-linux.tgz', 'https://github.com/lovell/sharp/releases/download/v0.32.6/sharp-v0.32.6-napi-v7-linux-x64.tar.gz', '994679b5089fee0608f94f1b5f6f75a0dcc79a64f3a929d147503e8d0e91dd2f'],
    ['libvips-linux.tar.br', 'https://github.com/lovell/sharp-libvips/releases/download/v8.14.5/libvips-8.14.5-linux-x64.tar.br', '11959c03864960f812d861bf7291020540a49fafd2c746b7a3228d9f2bd2200d'],
  ]
  const cache = process.env.TWENTY_DOWNLOAD_CACHE || join(scratch, 'downloads')
  await mkdir(cache, { recursive: true })
  for (const [name, url, digest] of binaries) {
    const path = join(cache, name)
    if (!existsSync(path)) execFileSync('curl', ['-fsSL', '--retry', '3', url, '-o', path], { stdio: 'inherit' })
    const bytes = await readFile(path)
    if (createHash('sha256').update(bytes).digest('hex') !== digest) throw new Error('Invalid checksum for ' + name)
    if (name.endsWith('.br')) await writeFile(join(stage, 'libvips.tar'), brotliDecompressSync(bytes))
    else await copyFile(path, join(stage, name))
  }
  const archive = join(stage, 'twenty.tar.gz')
  execFileSync('docker', ['run', '--rm', '--platform', 'linux/amd64', '--user', '0:0',
    '--entrypoint', 'sh', '-v', root + ':/project:ro', '-v', stage + ':/stage', image,
    '/project/scripts/collect-twenty.sh'], { stdio: 'inherit' })
  const web = join(stage, 'web')
  await mkdir(web)
  execFileSync('tar', ['-xzf', archive, '-C', web, '--strip-components=4', server + '/dist/front'])
  await writeFile(join(web, 'index.html'), startupPage)
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(archive)) hash.update(chunk)
  await writeFile(join(stage, 'twenty.sha256'), hash.digest('hex') + '\n')
  for (const name of ['twenty.tar.gz', 'entrypoints.mjs', 'twenty.sha256']) {
    await rename(join(stage, name), join(output, name))
  }
  const oldWeb = join(root, 'build')
  if (existsSync(oldWeb)) await rename(oldWeb, join(stage, 'previous-web'))
  await rename(web, oldWeb)
  await writeFile(join(stage, 'stamp'), inputs + '\n' + await fingerprint(products) + '\n')
  await rename(join(stage, 'stamp'), stamp)
} finally {
  await rm(stage, { recursive: true, force: true })
}
