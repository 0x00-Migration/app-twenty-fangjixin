import assert from 'node:assert/strict'
import { execFile, spawn } from 'node:child_process'
import { once } from 'node:events'
import { access, appendFile, chmod, mkdir, mkdtemp, readFile, readlink, rm, stat, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { test } from 'node:test'
import { promisify } from 'node:util'

const run = promisify(execFile)

test('offline installer preserves native executables, CRM data and earlier installs', { skip: process.platform !== 'linux' }, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'twenty-user-install-'))
  const src = join(dir, 'source')
  const dataHome = join(dir, 'data home')
  const apps = join(dataHome, 'acde/packages')
  const app = join(apps, 'twenty')
  const data = join(dataHome, 'acde/apps/twenty')
  const portable = join(dir, 'portable.tar.gz')
  const installer = join(dir, 'Install Twenty.sh')
  const env = { ...process.env, XDG_DATA_HOME: dataHome }
  const install = () => run('sh', [installer], { env })
  async function build(version) {
    const app = { id: 'twenty', backend: { entry: '/app/twenty/backend/server.js' } }
    await writeFile(join(src, 'package.json'), JSON.stringify({ acde: { apps: [app] }, version }))
    await run('tar', ['-czf', portable, '-C', src, 'package.json', 'web', 'backend'])
    await run('sh', [resolve('scripts/package-user.sh'), portable, installer])
    await chmod(installer, 0o644) // Browser downloads are normally readable but lack an execute bit.
  }
  try {
    for (const d of [join(src, 'web'), join(src, 'backend'), data]) await mkdir(d, { recursive: true })
    await writeFile(join(data, 'existing-record'), 'Harbor Renewal')
    await writeFile(join(src, 'web/env-config.js'), 'window._env_ = {}')
    await writeFile(join(src, 'backend/server.js'), 'export {}')
    await writeFile(join(src, 'backend/tool'), 'test', { mode: 0o755 })
    await symlink('tool', join(src, 'backend/tool-link'))
    await build('1')
    await Promise.all([install(), install()])
    assert.equal((await stat(join(app, 'backend/tool'))).mode & 0o111, 0o111)
    assert.equal(await readlink(join(app, 'backend/tool-link')), 'tool')
    await build('2')
    await appendFile(installer, 'damaged')
    await assert.rejects(install(), /SHA-256/)
    assert.equal(JSON.parse(await readFile(join(app, 'package.json'))).version, '1')
    await build('2')
    await install()
    assert.equal(JSON.parse(await readFile(join(app, 'package.json'))).version, '2')
    assert.equal(await readFile(join(data, 'existing-record'), 'utf8'), 'Harbor Renewal')
    // An existing desktop may have a working CRM in the older disk location.
    const persistent = join(dataHome, 'acde/storage/app-twenty/backend')
    await mkdir(join(data, 'postgres'))
    await writeFile(join(data, 'postgres/PG_VERSION'), '16\n')
    // An unreadable/incomplete startup marker requires closing the old app.
    await writeFile(join(data, 'postgres/postmaster.pid'), 'starting')
    await assert.rejects(install(), /PostgreSQL/)
    const postgres = join(data, 'postgres')
    const marker = join(postgres, 'postmaster.pid')
    const live = spawn(process.execPath, ['-e', "process.title='postgres'; console.log('ready'); setInterval(() => {}, 5000)"], { cwd: postgres })
    const exit = once(live, 'exit')
    try {
      await once(live.stdout, 'data')
      await writeFile(marker, live.pid + '\n' + postgres + '\n' + Math.floor(Date.now() / 1000) + '\n')
      await assert.rejects(install(), /PostgreSQL/)
    } finally {
      live.kill()
      await exit
    }
    // The stale PID may even have been reused by an unrelated running process.
    await writeFile(marker, process.pid + '\n' + postgres + '\n' + Math.floor(Date.now() / 1000) + '\n')
    await mkdir(join(persistent, 'postgres'), { recursive: true })
    await writeFile(join(persistent, 'postgres/PG_VERSION'), '16\n')
    await assert.rejects(install(), /两处|已有/)
    await access(join(data, 'existing-record'))
    await rm(persistent, { recursive: true })
    await mkdir(persistent)
    await install()
    assert.equal((await stat(data)).ino, (await stat(persistent)).ino)
    await assert.rejects(access(join(persistent, 'postgres/postmaster.pid')), { code: 'ENOENT' })
    assert.equal(await readFile(join(persistent, 'existing-record'), 'utf8'), 'Harbor Renewal')
    await writeFile(join(persistent, 'new-record'), 'Second renewal')
    await install()
    assert.equal(await readFile(join(data, 'new-record'), 'utf8'), 'Second renewal')
    await rm(app, { recursive: true })
    await mkdir(app)
    await writeFile(join(app, 'unrelated'), 'keep')
    await assert.rejects(install())
    await access(join(app, 'unrelated'))
    const output = join(dir, 'release')
    const archive = join(output, 'twenty-dopame-v0.31.3-linux-x64.tar.gz')
    await run('sh', [resolve('scripts/package-linux.sh'), src, output])
    const portableHome = join(dir, 'portable user')
    const installPortable = () => run('bash', ['-o', 'pipefail', '-c',
      'tar -xOzf "$1" install-user.sh | sh -s -- "$1"', 'sh', archive], {
      env: { ...process.env, XDG_DATA_HOME: portableHome },
    })
    await installPortable()
    const installed = join(portableHome, 'acde/packages/twenty')
    assert.equal(JSON.parse(await readFile(join(installed, 'package.json'))).version, '2')
    assert.equal(await readlink(join(installed, 'backend/tool-link')), 'tool')
    assert.equal((await stat(join(installed, 'backend/tool'))).mode & 0o111, 0o111)
    await assert.rejects(access(join(installed, 'install-user.sh')), { code: 'ENOENT' })
    await installPortable()
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
