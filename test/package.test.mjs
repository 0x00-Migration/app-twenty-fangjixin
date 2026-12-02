import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

test('the Dopame manifest opens Twenty and ships both services and the upstream runtime', () => {
  const config = JSON.parse(readFileSync(new URL('../acde.config.jsonc', import.meta.url), 'utf8').replace(/^ *\/\/.*$/gm, ''))
  assert.equal(config.id, 'twenty')
  assert.equal(config.entry, '/')
  assert.equal(config.public, 'runtime/web')
  assert.equal(config.backend.entry, 'server.ts')
  assert.deepEqual(config.backend.files, ['runtime/native', 'runtime/twenty.tar.gz', 'runtime/twenty.sha256', 'LICENSE'])
})
