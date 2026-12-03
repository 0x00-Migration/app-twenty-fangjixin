import { createHash } from 'node:crypto'
import { copyFile, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const assets = process.argv[2]
const entry = join(assets, 'index-BqUDOfxQ.js')
let code = await readFile(entry, 'utf8')
// Pinned v0.31.3 production entry after the CSV preview integration.
if (createHash('sha256').update(code).digest('hex') !== '3661c3e1d81e6057deba22f414c651c9e24f7f72a9af87467dab50a390faf415') {
  throw Error('Unrecognized Twenty frontend. Review its company record page before packaging.')
}

function insertBefore(anchor, insertion) {
  const offset = code.indexOf(anchor)
  if (offset < 0 || offset !== code.lastIndexOf(anchor)) throw Error('Expected one company page hook: ' + anchor)
  code = code.slice(0, offset) + insertion + code.slice(offset)
}

// ShowPageRightContainer has one shared render path for full pages and drawers.
// Inject the original router, theme and workspace hooks into the readable module.
insertBefore('Dae="show-page-right-tab-list",xfa=',
  'DopameCompanyHandoff=createCompanyHandoff({React:I,styled:P,RecordLink:Km,useFindOneRecord:Ff,useFindManyRecords:so,useObjectMetadataItem:Gt}),')
insertBefore('k(bfa,{children:k(Waa,{loading:o||M,tabListId:',
  'u===Ge.Company&&A&&!A.deletedAt&&k(DopameCompanyHandoff,{companyId:e.id},e.id),')

await copyFile(new URL('../src/company-handoff.mjs', import.meta.url), join(assets, 'dopame-company-handoff.js'))
await writeFile(entry, 'import {createCompanyHandoff} from "./dopame-company-handoff.js";\n' + code)
