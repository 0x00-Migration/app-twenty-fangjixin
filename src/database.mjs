import pg from 'pg'

export async function migrateIfNeeded(databaseUrl, revision, runMigration) {
  const client = new pg.Client({ connectionString: databaseUrl })
  try {
    await client.connect()
    // The migration runs in a child with its own connections. Hold a session lock
    // until it exits and the successful revision is stored in this database.
    await client.query("SELECT pg_advisory_lock(hashtext('twenty.dopame.schema-migration'))")
    const { rows: [catalog] } = await client.query("SELECT to_regclass('dopame_crm.runtime_migration') AS receipt")
    if (catalog.receipt) {
      const current = await client.query('SELECT revision FROM dopame_crm.runtime_migration WHERE singleton')
      if (current.rows[0]?.revision === revision) return false
      // A failed upgrade can leave earlier steps applied. A rollback must recheck them too.
      await client.query('DELETE FROM dopame_crm.runtime_migration WHERE singleton')
    }
    await runMigration()
    if (!catalog.receipt) {
      await client.query(`CREATE SCHEMA IF NOT EXISTS dopame_crm;
        CREATE TABLE dopame_crm.runtime_migration (
          singleton boolean PRIMARY KEY CHECK (singleton), revision text NOT NULL
        )`)
    }
    await client.query(`INSERT INTO dopame_crm.runtime_migration (singleton, revision) VALUES (true, $1)
      ON CONFLICT (singleton) DO UPDATE SET revision = EXCLUDED.revision`, [revision])
    return true
  } finally {
    await client.end()
  }
}

export async function migrate(requireFromServer) {
  const db = new pg.Client({ connectionString: process.env.PG_DATABASE_URL })
  try {
    await db.connect()
    await db.query(`
      CREATE SCHEMA IF NOT EXISTS public;
      CREATE SCHEMA IF NOT EXISTS metadata;
      CREATE SCHEMA IF NOT EXISTS core;
      CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
      CREATE EXTENSION IF NOT EXISTS postgres_fdw;
      CREATE EXTENSION IF NOT EXISTS pg_graphql;
      COMMENT ON SCHEMA core IS '@graphql({"inflect_names":true})';
      CREATE OR REPLACE FUNCTION public.graphql("operationName" text DEFAULT NULL, query text DEFAULT NULL,
        variables jsonb DEFAULT NULL, extensions jsonb DEFAULT NULL)
      RETURNS jsonb LANGUAGE sql AS $body$
        SELECT graphql.resolve(query := query, variables := COALESCE(variables, '{}'),
          "operationName" := "operationName", extensions := extensions)
      $body$;
    `)
  } finally {
    await db.end()
  }
  for (const schema of ['metadata', 'core']) {
    const { connectionSource } = requireFromServer('./dist/src/database/typeorm/' + schema + '/' + schema + '.datasource.js')
    await connectionSource.initialize()
    try {
      await connectionSource.runMigrations()
      if (schema === 'core') await connectionSource.query(`
        CREATE SCHEMA IF NOT EXISTS dopame_crm;
        CREATE TABLE IF NOT EXISTS dopame_crm.state (
          workspace_id uuid NOT NULL REFERENCES core.workspace(id) ON DELETE CASCADE,
          kind text NOT NULL CHECK (kind IN ('forecast','renewal','map')),
          record_id uuid NOT NULL, value jsonb NOT NULL, version integer NOT NULL DEFAULT 1,
          PRIMARY KEY (workspace_id,kind,record_id)
        )
      `)
    } finally {
      await connectionSource.destroy()
    }
  }
}
