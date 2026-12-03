import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const entry = join(process.argv[2], 'index-BqUDOfxQ.js')
const code = await readFile(entry, 'utf8')

// In v0.31.3 the sign-in preview embeds the real table and sort controls. On a
// cold authenticated deep link, these can render while the session is loading.
// Give the preview the same index context as a real list, using its own existing
// table ID. Preview callbacks stay inert and cannot modify workspace records.
const preview = [
  'k(iNa,{children:q(ei.Provider,{value:{instanceId:r},children:[',
  'k(Jht,{viewBarId:r,onCurrentViewChange:async()=>{},optionsDropdownButton:k(iht,{recordIndexId:n,objectNameSingular:t,viewType:Uo.Table})}),',
  'k(eDa,{objectNamePlural:e,recordTableId:n,viewId:r}),',
  'k(Mht,{objectNameSingular:t,recordTableId:n,viewBarId:r,updateRecordMutation:()=>{}})]})})',
].join('')
const scope = 'recordIndexId:n,objectNamePlural:e,objectNameSingular:t,onCreateRecord:()=>{},onIndexIdentifierClick:()=>{},onIndexRecordsLoaded:()=>{}'
const declaration = 'n="sign-up-mock-record-table-id",r="companies-mock";return '
const anchor = declaration + preview
if (code.indexOf(anchor) < 0 || code.indexOf(anchor) !== code.lastIndexOf(anchor)) {
  throw Error('Review the sign-in preview for the pinned Twenty frontend')
}
const scopedPreview = 'k(Of.Provider,{value:{' + scope + '},children:' + preview + '})'
await writeFile(entry, code.replace(anchor, declaration + scopedPreview))
