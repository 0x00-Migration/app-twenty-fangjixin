// A reopened single-workspace desktop can prepare its ORM pool and parse the
// cached type document. Executable resolvers are constructed for a verified caller.
async function warmWorkspace(database, orm, metadata, parse) {
  const active = await database.query(
    'SELECT id FROM core.workspace WHERE "activationStatus" = $1 AND "deletedAt" IS NULL LIMIT 2', ['ACTIVE'])
  if (active.length !== 1) return false
  const { id } = active[0]
  const version = await metadata.getMetadataVersion(id)
  if (version == null) return false
  const [, documentReady] = await Promise.all([
    orm.getDataSourceForWorkspace(id),
    metadata.getGraphQLTypeDefs(id, version).then(text => {
      if (!text) return false
      parse(text)
      return true
    }),
  ])
  return documentReady
}
module.exports = { warmWorkspace }
