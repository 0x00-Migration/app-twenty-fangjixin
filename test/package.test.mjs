import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'
import { startupPage } from '../src/startup-page.mjs'

test('the Dopame manifest opens Twenty and ships both services and the upstream runtime', () => {
  const config = JSON.parse(readFileSync(new URL('../acde.config.jsonc', import.meta.url), 'utf8').replace(/^ *\/\/.*$/gm, ''))
  assert.equal(config.id, 'twenty')
  assert.equal(config.framework, 'script')
  assert.equal(config.backend.entry, 'dopame-server.mjs')
  assert.deepEqual(config.backend.files, ['runtime/native', 'runtime/twenty.tar.gz', 'runtime/twenty.sha256', 'LICENSE'])
})

test('the desktop entry opens the CRM root and preserves direct links, queries and fragments', () => {
  const script = startupPage.match(/<script>([\s\S]+?)<\/script>/)[1]
  for (const [path, expected] of [
    ['/app/twenty/index.html', '/'], ['/index.html', '/'], ['/objects/companies', '/objects/companies'],
    ['/objects/example/index.html', '/objects/example/index.html'],
  ]) {
    const location = new URL(path + '?workspace=one#tab', 'http://acde.local')
    const history = { replaceState: (_state, _title, url) => { location.href = new URL(url, location).href } }
    runInNewContext(script, { location, history, setTimeout() {} })
    assert.equal(location.pathname + location.search + location.hash, expected + '?workspace=one#tab')
  }
})
