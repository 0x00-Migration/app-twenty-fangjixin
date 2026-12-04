import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, statfs, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { desktopDataDirectory } from '../src/installation.mjs'

test('boxed desktop uses its own persistent store and reopens the same database after a runtime upgrade', { skip: process.platform !== 'linux' }, async t => {
  const disk = await mkdtemp(join(tmpdir(), 'twenty-disk-'))
  const memory = await mkdtemp('/dev/shm/twenty-memory-')
  try {
    if ((await statfs(disk)).type === (await statfs(memory)).type) return t.skip('needs disk and tmpfs')
    const base = join(disk, 'acde')
    const data = join(base, 'apps/twenty')
    const store = join(base, 'storage/app-twenty')
    const alternative = join(store, 'backend')
    await mkdir(join(base, 'apps'), { recursive: true })
    await symlink(memory, data)
    await assert.rejects(desktopDataDirectory(data), /persistent/i)
    await mkdir(store, { recursive: true })
    assert.equal(await desktopDataDirectory(data), alternative)
    assert.equal(await desktopDataDirectory(memory), memory)
    await mkdir(join(alternative, 'postgres'), { recursive: true })
    await writeFile(join(alternative, 'postgres/PG_VERSION'), '16\n')
    await rm(data)
    await mkdir(data)
    assert.equal(await desktopDataDirectory(data), alternative)
    await mkdir(join(data, 'postgres'))
    await writeFile(join(data, 'postgres/PG_VERSION'), '16\n')
    await assert.rejects(desktopDataDirectory(data), /two.*database/i)
    await rm(alternative, { recursive: true })
    assert.equal(await desktopDataDirectory(data), data)
  } finally {
    await rm(disk, { recursive: true, force: true })
    await rm(memory, { recursive: true, force: true })
  }
})
