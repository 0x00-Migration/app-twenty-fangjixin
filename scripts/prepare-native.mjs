import { createHash, randomUUID } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { createReadStream, existsSync } from 'node:fs'
import { copyFile, mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'

import { addGraphql, graphqlVersion } from './prepare-graphql.mjs'

const target = process.platform + '-' + process.arch
const pgVersion = '16.16.0-beta.19'
const redisVersion = '7.2.17'
const pgHashes = {
  'linux-x64': '99xFwRl+/dokUUBDjUC42CKUrWU+o9iJlbk4U7/S0RJ3fN3I2g3Dmcj1SBgKllrgvFXPRboqMB+SsApm6/W9EQ==',
}
const redisHash = '07c679c013fd82513299733bddf91999bbbc830351ec9ea985a533b09a595d76'
if (target !== 'linux-x64') throw new Error('Build the distribution on Linux x86_64. Unsupported build host: ' + target)
const output = resolve(process.argv[2] || 'runtime/native')
const cache = process.env.TWENTY_DOWNLOAD_CACHE || join(homedir(), '.cache', 'twenty-dopame')
const version = JSON.stringify({ target, postgres: pgVersion, redis: redisVersion, pg_graphql: graphqlVersion })

async function checksum(file, algorithm, encoding) {
  const hash = createHash(algorithm)
  for await (const chunk of createReadStream(file)) hash.update(chunk)
  return hash.digest(encoding)
}

async function download(name, url, algorithm, encoding, expected) {
  const file = join(cache, name)
  if (existsSync(file) && await checksum(file, algorithm, encoding) === expected) return file
  const part = file + '.' + randomUUID()
  try {
    execFileSync('curl', ['--fail', '--location', '--retry', '3', '--silent', '--show-error', url, '-o', part], { stdio: 'inherit' })
    if (await checksum(part, algorithm, encoding) !== expected) throw new Error('Checksum mismatch for ' + name)
    await rename(part, file)
  } finally {
    await rm(part, { force: true })
  }
  return file
}

async function prepare() {
  if (existsSync(output)) {
    if (await readFile(join(output, 'versions.json'), 'utf8') === version &&
        ['postgres/bin/postgres', 'postgres/bin/initdb', 'redis/redis-server', 'redis/redis-cli'].every(p => existsSync(join(output, p)))) return
    throw new Error('Select an empty output directory for this platform and dependency version: ' + output)
  }
  await mkdir(cache, { recursive: true })
  await mkdir(dirname(output), { recursive: true })
  const work = await mkdtemp(join(dirname(output), '.native-'))
  try {
    const bundle = join(work, 'bundle')
    const redisDir = join(bundle, 'redis')
    await mkdir(redisDir, { recursive: true })
    const pgUrl = 'https://registry.npmjs.org/@embedded-postgres/' + target + '/-/' + target + '-' + pgVersion + '.tgz'
    const pg = await download('postgres-' + target + '-' + pgVersion + '.tgz', pgUrl, 'sha512', 'base64', pgHashes[target])
    execFileSync('tar', ['-xzf', pg, '-C', work])
    execFileSync(process.execPath, [join(work, 'package/scripts/hydrate-symlinks.js')])
    await rename(join(work, 'package/native'), join(bundle, 'postgres'))
    await copyFile(join(work, 'package/LICENSE.md'), join(bundle, 'postgres/embedded-postgres-LICENSE.md'))

    await addGraphql(join(bundle, 'postgres'), work, download)
    for (const name of ['PostgreSQL', 'pg_graphql']) {
      await copyFile(new URL('../licenses/' + name + '.txt', import.meta.url), join(bundle, 'postgres', name + '-LICENSE.txt'))
    }

    const redisName = 'redis-' + redisVersion
    const src = await download(redisName + '.tar.gz', 'https://download.redis.io/releases/' + redisName + '.tar.gz', 'sha256', 'hex', redisHash)
    execFileSync('tar', ['-xzf', src, '-C', work])
    const redisSource = join(work, redisName)
    // The top-level Makefile starts a separate build per target. Share the dependency build in src.
    execFileSync('make', ['-C', 'src', '-j4', 'MALLOC=libc', 'BUILD_TLS=no', 'REDIS_CFLAGS=', 'REDIS_LDFLAGS=', 'redis-server', 'redis-cli'], { cwd: redisSource, stdio: 'inherit' })
    for (const bin of ['redis-cli', 'redis-server']) await copyFile(join(redisSource, 'src', bin), join(redisDir, bin))
    await copyFile(join(redisSource, 'COPYING'), join(redisDir, 'COPYING'))
    await writeFile(join(bundle, 'versions.json'), version)
    await rename(bundle, output)
  } finally {
    await rm(work, { recursive: true, force: true })
  }
}

await prepare()
