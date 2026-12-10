import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { access, chmod, mkdir, mkdtemp, readFile, rm, stat, symlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { promisify } from 'node:util'

const run = promisify(execFile)
const enabled = process.env.GITHUB_ACTIONS === 'true' || process.env.TWENTY_TEST_CLEAN_BUILD === '1'

test('acdev builds an unpacked checkout using only Bun and the standard shell utilities', { skip: !enabled, timeout: 300000 }, async () => {
  const temp = await mkdtemp(join(tmpdir(), 'twenty-clean-build-'))
  try {
    const source = join(temp, 'project')
    const bin = join(temp, 'bin')
    await mkdir(source)
    await mkdir(bin)
    // An unrelated node_modules above the checkout makes acdev skip its own dependency install.
    await mkdir(join(temp, 'node_modules'))
    await run('git', ['archive', 'HEAD', '--output', join(temp, 'checkout.tar')])
    await run('tar', ['-xf', join(temp, 'checkout.tar'), '-C', source])
    // ZIP extraction need not preserve executable bits on source-only maintenance scripts.
    await chmod(join(source, 'scripts/collect-twenty.sh'), 0o644)
    for (const name of ['acdev', 'bun', 'sh', 'dirname', 'readlink']) {
      const { stdout } = await run('sh', ['-c', 'command -v "$1"', 'sh', name])
      await symlink(stdout.trim(), join(bin, name))
    }
    for (const path of ['.git', 'upstream/.git', 'node_modules', 'runtime/native', 'build', '.acde']) {
      await assert.rejects(access(join(source, path)), { code: 'ENOENT' })
    }
    const env = { ...process.env, PATH: bin }
    await run('acdev', ['check', '--platform', 'linux'], { cwd: source, env })
    await run('acdev', ['build'], { cwd: source, env })
    const manifest = JSON.parse(await readFile(join(source, '.acde/package.json'), 'utf8'))
    assert.equal(manifest.acde.apps[0].entry, '/app/twenty/index.html')
    await run('bun', ['scripts/audit-package.mjs'], { cwd: source, env })
    // A second build reuses the prepared files without rewriting the watched runtime directory.
    const postgres = join(source, 'runtime/native/postgres/bin/postgres')
    const first = await stat(postgres)
    const { stdout } = await run('acdev', ['build'], { cwd: source, env })
    assert.match(stdout, /Verified bundled Twenty, PostgreSQL and Redis/)
    assert.equal((await stat(postgres)).ino, first.ino)
    await chmod(postgres, 0o655)
    await run('bun', ['scripts/bundled-runtime.mjs'], { cwd: source, env })
    assert.equal((await stat(postgres)).mode & 0o777, 0o755)
  } finally {
    await rm(temp, { recursive: true, force: true })
  }
})
