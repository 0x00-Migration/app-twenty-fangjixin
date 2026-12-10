const assert = require('node:assert/strict')
const { createRequire } = require('node:module')
const { join } = require('node:path')

function identity(request) {
  return [request.workspace?.id, request.workspaceMetadataVersion, request.user?.id, request.apiKey?.id,
    request.workspaceMemberId, request.baseUrl, request.user?.firstName, request.user?.lastName, request.apiKey?.name].join('/')
}

async function verifySchemaCache(server) {
  const load = createRequire(join(server, 'package.json'))
  const { YogaDriver } = load('@graphql-yoga/nestjs')
  const { GraphQLObjectType, GraphQLSchema, GraphQLString } = load('graphql')
  const driver = new YogaDriver()
  driver.httpAdapterHost = { httpAdapter: { getInstance: () => ({ use() {} }) } }
  let builds = 0, failNext = false, gate, entered
  driver.registerExpress({
    path: '/graphql', logging: false,
    conditionalSchema: async ({ req }) => {
      builds++
      if (failNext) {
        failNext = false
        throw Error('Test metadata is not ready')
      }
      if (gate && req.user?.id === 'pending') {
        entered()
        await gate
      }
      const owner = identity(req)
      return new GraphQLSchema({ query: new GraphQLObjectType({
        name: 'Query', fields: { owner: { type: GraphQLString, resolve: () => owner } },
      }) })
    },
  })
  async function query(req) {
    const response = await driver.yoga.fetch('http://localhost/graphql', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query: '{ owner }' }),
    }, { req })
    return response.json()
  }
  async function check(req) {
    const result = await query(req)
    assert.equal(result.errors, undefined)
    assert.equal(result.data.owner, identity(req))
  }

  const a = { workspace: { id: 'workspace' }, workspaceMetadataVersion: 1, user: { id: 'a' },
    workspaceMemberId: 'member-a', baseUrl: '/graphql' }
  const b = { ...a, user: { id: 'b' }, workspaceMemberId: 'member-b' }
  for (const member of [a, b, a]) await check(member)
  assert.equal(builds, 2, 'Alternating members should reuse their own schema')
  for (const id of ['one', 'two', 'one']) {
    await check({ ...a, user: undefined, workspaceMemberId: undefined, apiKey: { id } })
  }
  assert.equal(builds, 4)
  await check({ ...a, baseUrl: '/alternate' })
  const next = { ...a, workspaceMetadataVersion: 2 }
  await Promise.all([check(next), check(next), check(next)])
  assert.equal(builds, 6, 'A metadata change should build once for concurrent reads')
  const newer = { ...a, workspaceMetadataVersion: 3 }
  failNext = true
  assert.ok((await query(newer)).errors)
  await check(newer)
  await check({ ...newer, workspace: { id: 'another' } })
  await check({ ...newer, workspaceMemberId: 'replacement' })
  const before = builds
  for (let index = 0; index < 9; index++) await check({ ...newer, user: { id: 'fresh-' + index } })
  await check(newer)
  assert.equal(builds - before, 10, 'An evicted identity should build again')
  await check({ ...newer, user: { id: 'a', firstName: 'Updated', lastName: 'Member' } })
  for (const name of ['First key name', 'Renamed key']) {
    await check({ ...a, user: undefined, workspaceMemberId: undefined, apiKey: { id: 'renamed', name } })
  }
  let release
  const started = new Promise(resolve => { entered = resolve })
  gate = new Promise(resolve => { release = resolve })
  const pending = { ...newer, user: { id: 'pending' } }
  const initialBuilds = builds
  const first = check(pending)
  await started
  for (let i = 0; i < 9; i++) await check({ ...newer, user: { id: 'busy-' + i } })
  const overlap = check(pending)
  await new Promise(resolve => setImmediate(resolve))
  release()
  await Promise.all([first, overlap])
  assert.equal(builds - initialBuilds, 10, 'Overlapping requests must share a pending build even when the ready cache is full')
  console.log('Yoga schema cache verified across workspace, identity, route, metadata change, error and eviction.')
}
module.exports = { verifySchemaCache }
if (require.main === module) verifySchemaCache(process.argv[2]).catch(error => { console.error(error.message); process.exitCode = 1 })
