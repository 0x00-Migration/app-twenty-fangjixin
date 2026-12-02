import pg from 'pg'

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
    } finally {
      await connectionSource.destroy()
    }
  }
}
