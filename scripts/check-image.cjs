const { createHash } = require('node:crypto')
const { existsSync, readFileSync, readdirSync, writeFileSync } = require('node:fs')
const { join } = require('node:path')

const serverSrc = 'packages/twenty-server/src/'
const root = '/app'
const overrides = new Set([
  'engine/api/graphql/graphql-query-runner/graphql-query-runner.service.ts',
  'engine/api/graphql/graphql-query-runner/graphql-query-parsers/graphql-query-filter/graphql-query-filter-field.parser.ts',
  'engine/api/graphql/graphql-query-runner/utils/compute-where-condition-parts.ts',
].map(path => serverSrc + path))
const expected = new Set()
for (const line of readFileSync('/stage/source-tree.txt', 'utf8').trim().split('\n')) {
  const [metadata, file] = line.split('\t')
  const [mode, , sha] = metadata.split(' ')
  if (mode !== '100644' && mode !== '100755') throw Error('Unexpected upstream source mode ' + file)
  expected.add(file)
  if (overrides.has(file)) {
    const compiled = file.slice(serverSrc.length).replace(/\.ts$/, '.js')
    if (!existsSync(join('/stage/overrides', compiled))) throw Error('Missing patch-level source override: ' + file)
    continue
  }
  const original = readFileSync(join(root, file))
  const actual = createHash('sha1').update('blob ' + original.length + '\0').update(original).digest('hex')
  if (actual !== sha) throw Error('Source differs from the pinned tag: ' + file)
}
function checkTree(path) {
  for (const file of readdirSync(join(root, path), { withFileTypes: true })) {
    const name = path + '/' + file.name
    if (file.isDirectory()) checkTree(name)
    else if (!expected.has(name)) throw Error('Unexpected upstream source file: ' + name)
  }
}
checkTree('packages/twenty-server/src')
checkTree('packages/twenty-emails/src')

// The frontend and UI trees are identical between the image's source revision and v0.31.3.
// The settings link is the only place that imports a package version into the frontend.
const assets = join(root, 'packages/twenty-server/dist/front/assets')
let replacements = 0
for (const name of readdirSync(assets).filter(name => name.endsWith('.js'))) {
  const path = join(assets, name)
  const code = readFileSync(path, 'utf8')
  const old = '"0.32.0-canary"'
  if (!code.includes(old)) continue
  replacements += code.split(old).length - 1
  writeFileSync(path, code.replaceAll(old, '"0.31.3"'))
}
if (replacements !== 1) throw Error('Unexpected number of embedded upstream version strings: ' + replacements)

const indexPath = join(assets, '../index.html')
const html = readFileSync(indexPath, 'utf8')
const fontUrl = 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&display=swap'
if (!html.includes(fontUrl)) throw Error('Unexpected frontend font reference')
writeFileSync(indexPath, html.replace(fontUrl, '/fonts/inter.css'))
