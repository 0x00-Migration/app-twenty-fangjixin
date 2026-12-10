import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const root = process.argv[2]

async function readPinned(path, digest) {
  const code = await readFile(path, 'utf8')
  if (createHash('sha256').update(code).digest('hex') !== digest) {
    throw Error('Review the performance integration for the changed Twenty asset: ' + path)
  }
  return code
}

// Twenty's workspace resolvers close over the identity used to construct them.
// Keep that identity and the current metadata revision in the key on every request.
function createWorkspaceSchemaProvider(baseSchema, conditionalSchema, merge) {
  const cache = new Map()
  const pending = new Map()
  let staticSchema
  async function build(request) {
    const extra = typeof conditionalSchema === 'function' ? await conditionalSchema(request) : await conditionalSchema
    return merge({ schemas: [baseSchema, extra].filter(Boolean) })
  }
  return request => {
    if (!conditionalSchema) return staticSchema ??= merge({ schemas: baseSchema ? [baseSchema] : [] })
    const { workspace, workspaceMetadataVersion: version, user, apiKey, workspaceMemberId, baseUrl } = request.req
    const workspaceId = workspace?.id
    if (workspace && (!workspaceId || version == null || (!user?.id && !apiKey?.id))) return build(request)
    const key = JSON.stringify([workspaceId, version, user?.id, apiKey?.id, workspaceMemberId, baseUrl,
      user?.firstName, user?.lastName, apiKey?.name])
    const hit = cache.get(key)
    if (hit) {
      cache.delete(key)
      cache.set(key, hit)
      return hit.schema
    }
    if (pending.has(key)) return pending.get(key)
    const building = build(request).then(schema => {
      // A slow older request must not displace a newer metadata revision.
      for (const entry of cache.values()) {
        if (entry.workspaceId === workspaceId && entry.version > version) return schema
      }
      for (const [previous, entry] of cache) {
        if (entry.workspaceId === workspaceId && entry.version < version) cache.delete(previous)
      }
      cache.set(key, { workspaceId, version, schema })
      if (cache.size > 8) cache.delete(cache.keys().next().value)
      return schema
    }).finally(() => pending.delete(key))
    pending.set(key, building)
    return building
  }
}

for (const [format, hash, merge] of [
  ['cjs', '07090ccec5772415e282914c29d071760cdd524259bfa1e12d3e68d312b9ac43', 'schema_1.mergeSchemas'],
  ['esm', '3584881b5c0341b8f2e427a98d53b2849f1b9303285ea6a87471e29fc79acfcc', 'mergeSchemas'],
]) {
  const path = join(root, 'node_modules/@graphql-yoga/nestjs/dist', format, 'index.js')
  let code = await readPinned(path, hash)
  const provider = /schema: async \(request\) => \{[\s\S]*?\},\n            graphqlEndpoint: options\.path,/g
  if ([...code.matchAll(provider)].length !== 2) throw Error('Expected both Yoga HTTP adapters')
  code = code.replace('schemaCache = new Map();', '')
    .replace(provider, 'schema: createWorkspaceSchemaProvider(options.schema, conditionalSchema, ' + merge + '),\n            graphqlEndpoint: options.path,')
  await writeFile(path, code + '\n' + createWorkspaceSchemaProvider.toString() + '\n')
}

const entry = join(root, 'packages/twenty-server/dist/front/assets/index-BqUDOfxQ.js')
let code = await readPinned(entry, 'd25f92deb1c964bd7ffaaba588e6a26737ec8e82776b3f5c2b3e26439a1d5d8b')
function replace(before, after) {
  if (code.indexOf(before) < 0 || code.indexOf(before) !== code.lastIndexOf(before)) {
    throw Error('Expected exactly one CRM integration point for ' + before)
  }
  code = code.replace(before, () => after)
}

// Reuse immutable record branches, including nested relations. On a miss retain
// the upstream serialization semantics for dates, optional fields and custom values.
for (const [snapshot, set, record, previous] of [['n', 't', 'a', 'o'], ['s', 'i', 'f', 'g']]) {
  const atom = 'Ka(' + record + '.id)'
  const prefix = 'const ' + previous + '=' + snapshot + '.getLoadable('
  replace(prefix + atom + ').getValue();JSON.stringify(' + previous + ')!==JSON.stringify(' + record + ')&&' + set + '(' + atom + ',' + record + ')',
    'const handle=' + atom + ',' + previous + '=' + snapshot + '.getLoadable(handle).getValue();' +
      '!samePlainViewData(' + previous + ',' + record + ')&&JSON.stringify(' + previous + ')!==JSON.stringify(' + record + ')&&' + set + '(handle,' + record + ')')
}

// Recoil subscriptions must stay live as keyboard focus and editing move between cells.
replace('i=Pl(vfe,r),s=Pl(gfe,r),l=ve(i(o)),c=ve(s(o));return k(Fb.Provider,{value:{columnDefinition:t,columnIndex:n,isInEditMode:l,hasSoftFocus:c,cellPosition:o}',
  '[i,s]=I.useMemo(()=>[Pl(vfe,r)(o),Pl(gfe,r)(o)],[r,o]),l=ve(i),c=ve(s),cell=I.useMemo(()=>({columnDefinition:t,columnIndex:n,isInEditMode:l,hasSoftFocus:c,cellPosition:o}),[t,n,l,c,o]);return k(Fb.Provider,{value:cell')

// Rebuild the record selection whenever columns or the relevant object metadata change.
replace('a=ve(t()),o={};le(r)&&(o[r.name]=!0),le(n)&&(o[n.name]=!0);const{objectMetadataItem:i}=Gt({objectNameSingular:Ge.NoteTarget})',
  'a=ve(t());const{objectMetadataItem:i}=Gt({objectNameSingular:Ge.NoteTarget})')
replace('return{id:!0,...Object.fromEntries(a.map(c=>[c.metadata.fieldName,!0])),...o,position:!0,noteTargets:Cc({objectMetadataItem:i}),taskTargets:Cc({objectMetadataItem:s})}',
  'return I.useMemo(()=>{const o={};le(r)&&(o[r.name]=!0),le(n)&&(o[n.name]=!0);return{id:!0,...Object.fromEntries(a.map(c=>[c.metadata.fieldName,!0])),...o,position:!0,noteTargets:Cc({objectMetadataItem:i}),taskTargets:Cc({objectMetadataItem:s})}},[a,r,n,i,s])')
// The parent renders either rows or an empty state once the view has loaded.
function useNotifyFirstRecordPaint(scope, ready) {
  I.useEffect(() => {
    if (!ready || firstRecordPaintReported || String(scope).includes('sign-up-mock-record-table-id') ||
        !location.pathname.startsWith('/objects/')) return
    let second
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => {
        if (firstRecordPaintReported) return
        firstRecordPaintReported = true
        void fetch('/healthz', { method: 'HEAD', headers: { 'X-Twenty-First-View': 'painted' } }).catch(() => {})
      })
    })
    return () => { cancelAnimationFrame(first); if (second !== undefined) cancelAnimationFrame(second) }
  }, [scope, ready])
}
replace('u=!l&&c.length===0&&tt.isNull(d);return tt.isNonEmptyString(n)?k(bAa,',
  'u=!l&&c.length===0&&tt.isNull(d);useNotifyFirstRecordPaint(a,tt.isNonEmptyString(n)&&(!l||c.length>0));return tt.isNonEmptyString(n)?k(bAa,')
replace('mht=({recordId:e,rowIndex:t,isPendingRow:n})=>q(ETa,',
  'mht=I.memo(({recordId:e,rowIndex:t,isPendingRow:n})=>q(ETa,')
replace('k(eTa,{}),k(ob,{recordId:e})]}),CTa=', 'k(eTa,{}),k(ob,{recordId:e})]})),CTa=')
await writeFile(entry, 'let firstRecordPaintReported=false;\n' + useNotifyFirstRecordPaint.toString() + '\n' + code)
