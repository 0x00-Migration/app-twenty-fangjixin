import assert from 'node:assert/strict'
import test from 'node:test'
import { warmWorkspace } from '../src/workspace-warmup.cjs'

test('prepares only a single active workspace with a stored metadata version', async () => {
  let workspaces = [], version, typeDefs, poolCalls = 0, parsed = 0
  const database = { query: async () => workspaces }
  const orm = { async getDataSourceForWorkspace(id) { assert.equal(id, 'desk'); poolCalls++ } }
  const metadata = {
    getMetadataVersion: async () => version,
    async getGraphQLTypeDefs(id, revision) { assert.equal(id, 'desk'); assert.equal(revision, 8); return typeDefs },
  }
  const warm = () => warmWorkspace(database, orm, metadata, text => { assert.ok(text.includes('Query')); parsed++ })
  await warm()
  workspaces = [{ id: 'desk' }, { id: 'other' }]
  await warm()
  workspaces.pop()
  await warm()
  assert.deepEqual([poolCalls, parsed], [0, 0])
  version = 8
  assert.equal(await warm(), false, 'A missing type document still allows the pool to warm')
  typeDefs = 'type Query { name: String }'
  assert.equal(await warm(), true)
  assert.deepEqual([poolCalls, parsed], [2, 1])
})
