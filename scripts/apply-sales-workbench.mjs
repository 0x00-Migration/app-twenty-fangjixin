import { copyFile, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
const assets = process.argv[2]
const entry = join(assets,'index-BqUDOfxQ.js')
let code = await readFile(entry,'utf8')
function before(anchor, added) {
  const offset = code.indexOf(anchor)
  if (offset < 0 || code.lastIndexOf(anchor) !== offset) throw Error('Review the pinned Twenty sales workbench hook: ' + anchor)
  code = code.slice(0,offset) + added + code.slice(offset)
}
before('Dae="show-page-right-tab-list",xfa=',
  'DopameSalesPanel=createSalesWorkbench({React:I,styled:P,RecordLink:Km,useMetadataClient:R_,gql:At}),')
before('k(bfa,{children:k(Waa,{loading:o||M,tabListId:',
  'A&&!A.deletedAt&&(u===Ge.Company||u===Ge.Opportunity)&&k(DopameSalesPanel,{feature:u===Ge.Company?"renewal":"map",id:e.id},u+e.id+(A.companyId||"")),')
before('k(UU,{children:k(LYa,{children:k(_Ya,{})})})',
  '(n===Ge.Company||n===Ge.Opportunity)&&k(DopameSalesPanel,{feature:n===Ge.Company?"renewals":"forecast"},n),')
// Notify an open forecast only after Twenty has committed a record change.
before('return((M=b==null?void 0:b.data)==null?void 0:M[y])??null}}},pir=',
  'e===Ge.Opportunity&&b?.data?.[y]&&window.dispatchEvent(new Event("twenty-opportunity-updated"));')
await copyFile(new URL('../src/sales-ui.mjs',import.meta.url),join(assets,'dopame-sales-ui.js'))
await writeFile(entry,'import {createSalesWorkbench} from "./dopame-sales-ui.js";\n' + code)
