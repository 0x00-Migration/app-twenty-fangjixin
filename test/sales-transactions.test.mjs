import assert from 'node:assert/strict'
import { mkdtemp, mkdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import test from 'node:test'
import pg from 'pg'
import { startServices } from '../src/services.mjs'
import sales from '../src/sales-workbench.cjs'

test('forecast reads and weight writes use current membership, totals and version without reloading settings', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'tw-forecast-'))
  let services, client
  try {
    const sockets = join(dir, 'sock')
    await mkdir(sockets)
    services = await startServices({ native: resolve('runtime/native'), data: join(dir, 'data'), sockets })
    client = new pg.Client({ connectionString: services.databaseUrl })
    await client.connect()
    const workspace = { id: '00000000-0000-4000-8000-000000000001' }
    const user = { id: '00000000-0000-4000-8000-000000000002' }
    await client.query(`CREATE SCHEMA core; CREATE SCHEMA sample; CREATE SCHEMA metadata; CREATE SCHEMA dopame_crm;
      CREATE TABLE core."userWorkspace" ("userId" uuid,"workspaceId" uuid,"deletedAt" timestamp);
      CREATE TABLE sample."workspaceMember" (id uuid,"userId" uuid,"timeZone" text,"nameFirstName" text,"nameLastName" text,"deletedAt" timestamp);
      CREATE TABLE metadata."objectMetadata" (id int,"workspaceId" uuid,"nameSingular" text);
      CREATE TABLE metadata."fieldMetadata" ("objectMetadataId" int,name text,"isActive" boolean,options jsonb);
      CREATE TABLE dopame_crm.state (workspace_id uuid,kind text,record_id uuid,value jsonb,version int DEFAULT 1,PRIMARY KEY(workspace_id,kind,record_id));
      CREATE TABLE sample.opportunity (id uuid,name text,stage text,"closeDate" timestamptz,"amountAmountMicros" numeric,"amountCurrencyCode" text,"deletedAt" timestamp);
      INSERT INTO metadata."fieldMetadata" VALUES (1,'stage',true,'[{"id":"s","label":"Screening","value":"SCREENING","position":0}]');
      INSERT INTO sample.opportunity VALUES ('00000000-0000-4000-8000-000000000003','Deal','SCREENING','2036-03-10',100000000,'USD',NULL)`)
    await client.query('INSERT INTO core."userWorkspace" VALUES($1,$2,NULL)', [user.id, workspace.id])
    await client.query("INSERT INTO sample.\"workspaceMember\" VALUES($1,$1,'UTC','Test','Member',NULL)", [user.id])
    await client.query("INSERT INTO metadata.\"objectMetadata\" VALUES(1,$1,'opportunity')", [workspace.id])
    const queries = []
    const manager = { async query(sql, params) { queries.push(sql); return (await client.query(sql, params)).rows } }
    const source = { options:{ schema:'sample' }, manager, query: manager.query,
      async transaction(run) {
        await client.query('BEGIN')
        try { const value = await run(manager); await client.query('COMMIT'); return value }
        catch (err) { await client.query('ROLLBACK'); throw err }
      } }
    const orm = { getDataSourceForWorkspace: async () => source }
    const read = () => sales.workbench(orm, workspace, user, 'forecast', {}, false)
    const write = version => sales.workbench(orm, workspace, user, 'weights', { version, weights:{ SCREENING:65 } }, true)
    const before = await read()
    assert.equal(before.groups[0].weighted, '30')
    assert.ok(queries.length <= 2, 'Forecast read executed ' + queries.length + ' data statements')
    queries.length = 0
    const updated = await write(0)
    assert.equal(updated.version, 1)
    assert.equal(updated.groups[0].weighted, '65')
    assert.equal(queries.filter(sql => sql.includes('metadata."fieldMetadata"')).length, 1)
    assert.equal(queries.filter(sql => /SELECT value, version FROM dopame_crm.state/.test(sql)).length, 1)
    assert.deepEqual(await read(), updated)
    await assert.rejects(write(0), /changed/)
    await client.query('UPDATE core."userWorkspace" SET "deletedAt"=now()')
    await assert.rejects(read(), /Workspace member required/)
  } finally {
    await client?.end()
    await services?.stop()
    await rm(dir, { recursive:true, force:true })
  }
})
