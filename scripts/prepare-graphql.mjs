import { execFileSync } from 'node:child_process'
import { copyFile, mkdir } from 'node:fs/promises'
import { join } from 'node:path'

export const graphqlVersion = '1.5.12'
export async function addGraphql(postgres, work, download) {
  const name = 'pg_graphql-v' + graphqlVersion + '-pg16-amd64-linux-gnu.deb'
  const url = 'https://github.com/supabase/pg_graphql/releases/download/v' + graphqlVersion + '/' + name
  const archive = await download(name, url, 'sha256', 'hex', '76d719e85788e16f67f1a777e46deabedbc13eed67c7f45a011a4be7e113fb99')
  const dir = join(work, 'pg-graphql')
  await mkdir(dir)
  execFileSync('dpkg-deb', ['-x', archive, dir])
  await copyFile(join(dir, 'usr/lib/postgresql/lib/pg_graphql.so'), join(postgres, 'lib/postgresql/pg_graphql.so'))
  for (const file of ['pg_graphql.control', 'pg_graphql--' + graphqlVersion + '.sql']) {
    await copyFile(join(dir, 'var/lib/postgresql/extension', file), join(postgres, 'share/postgresql/extension', file))
  }
}
