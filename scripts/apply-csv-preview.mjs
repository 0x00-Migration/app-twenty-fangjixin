import { createHash } from 'node:crypto'
import { copyFile, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

// The migration distributes Twenty's pinned Vite build. Wire its existing rowHook
// and validation-step onContinue to the same readable module exercised by the tests.
const assets = process.argv[2]
const entry = join(assets, 'index-BqUDOfxQ.js')
let code = await readFile(entry, 'utf8')
const digest = createHash('sha256').update(code).digest('hex')
if (digest !== '7bc4198372a13065d763ca1c2ad3d83cb4e6e3cdac6a9c55190f601eee7bb1fe') {
  throw Error('Unrecognized Twenty frontend. Check its CSV import hooks before packaging.')
}

function insertAt(anchor, insertion) {
  const start = code.indexOf(anchor)
  if (start < 0 || start !== code.lastIndexOf(anchor)) throw Error('Expected exactly one CSV hook: ' + anchor)
  code = code.slice(0, start) + insertion + code.slice(start)
}

// useOpenObjectRecordsSpreasheetImportDialog: l = importable field metadata, s = caller options.
insertAt('onSubmit:async d=>{const u=d.validStructuredRows.map(h=>v_a(h,l))',
  'rowHook:createCsvNumberRowHook(l,s&&s.rowHook),')
// ValidationStep.onContinue: u = all preview rows, o = the native dialog manager.
insertAt('u.find(O=>{var N;return le(O==null?void 0:O.__errors)',
  'if(stopIncompleteCsvImport(u,o))return;')

await copyFile(new URL('../src/csv-import.mjs', import.meta.url), join(assets, 'dopame-csv-import.js'))
const imports = 'import {createCsvNumberRowHook,stopIncompleteCsvImport} from "./dopame-csv-import.js";\n'
await writeFile(entry, imports + code)
