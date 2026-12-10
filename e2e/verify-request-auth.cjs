const assert = require('node:assert/strict')
const { createRequire } = require('node:module')
const { join } = require('node:path')

async function verifyRequestAuth(server) {
  const load = createRequire(join(server, 'package.json'))
  const { TokenService } = load('./dist/src/engine/core-modules/auth/token/services/token.service')
  let validations = 0
  const strategy = { validate: async payload => {
    validations++
    return { user: { id: payload.sub }, workspace: { id: 'workspace' } }
  } }
  const service = new TokenService(null, strategy, { get: () => 'test' })
  service.verifyJwt = async token => ({ sub: token })
  const request = { headers: { authorization: 'Bearer first' } }
  const check = async (req, id) => assert.equal((await service.validateToken(req)).user.id, id)
  await Promise.all([check(request, 'first'), check(request, 'first')])
  assert.equal(validations, 1, 'Multiple guards on one HTTP request should share the validation')
  request.headers.authorization = 'Bearer second'
  await check(request, 'second')
  strategy.validate = async () => { throw Error('Access revoked') }
  await assert.rejects(service.validateToken({ headers: { ...request.headers } }), /Access revoked/)
  const retry = { headers: { ...request.headers } }
  await assert.rejects(service.validateToken(retry), /Access revoked/)
  strategy.validate = async payload => ({ user: { id: payload.sub } })
  await check(retry, 'second')
  delete request.headers.authorization
  await assert.rejects(service.validateToken(request), /missing authentication token/)
}
module.exports = { verifyRequestAuth }
if (require.main === module) verifyRequestAuth(process.argv[2]).catch(error => { console.error(error.message); process.exitCode = 1 })
