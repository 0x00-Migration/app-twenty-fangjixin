import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { samePlainViewData } from '../src/table-view-data.mjs'

const entry = join(process.argv[2], 'index-BqUDOfxQ.js')
let code = await readFile(entry, 'utf8')
if (createHash('sha256').update(code).digest('hex') !== 'e514e89f4ca5f455e49065994315574ca332fb335df1c03505fa96d441062221') {
  throw Error('Review record table integration for the changed Twenty production entry')
}
function replace(before, after) {
  if (code.indexOf(before) < 0 || code.indexOf(before) !== code.lastIndexOf(before)) {
    throw Error('Expected one Twenty table integration point for ' + before)
  }
  code = code.replace(before, () => after)
}

// These comparisons take view definitions, dropdown scopes and arrays of row
// IDs. Preserve the upstream comparator whenever the quick equality test misses.
for (const site of [
  'Fo(ue,pe)||ae(r,pe)',
  'Fo(t,r)||a(t)},[r,t,a])},Xgr',
  'if(!Fo(t,r)){if(tt.isUndefined(t))',
  'Fo(C,S)||y(NB,S)',
  'if(Fo(d,h)||i(n,h),u)',
]) {
  replace(site, site.replace('Fo(', 'dopameSameViewData('))
}

// The 27 Recoil handles identify atoms/selectors and contain no business data.
replace('hr=e=>{const t=si(P9,A9(e));return{scopeId:t,',
  'dopameBuildTableHandles=t=>({scopeId:t,')
replace('pendingRecordIdState:fn(D2t,t)}},DEa=',
  'pendingRecordIdState:fn(D2t,t)}),hr=e=>getTableHandles(si(P9,A9(e))),DEa=')
function getTableHandles(scope) {
  if (!previousTableHandles || previousTableHandles.scopeId !== scope) {
    previousTableHandles = dopameBuildTableHandles(scope)
  }
  return previousTableHandles
}

// Each upstream hook already memoizes its active field array. Reuse the filter
// and sort definitions as well so its dependent column definitions stay stable.
replace('n=E2t({fields:t}),r=_2t({fields:t});return{columnDefinitions:I.useMemo',
  'definitions=getFieldDefinitions(t),n=definitions.filters,r=definitions.sorts;return{columnDefinitions:I.useMemo')
function getFieldDefinitions(fields) {
  let definitions = fieldDefinitions.get(fields)
  if (!definitions) {
    definitions = { filters: E2t({ fields }), sorts: _2t({ fields }) }
    fieldDefinitions.set(fields, definitions)
  }
  return definitions
}

// Keep the upstream column menu, resizing, hit targets and Recoil updates.
// All headers in one table share the same metadata and column-change handler.
function useHeaderModel(objectNameSingular) {
  const { resizeFieldOffsetState, tableColumnsState } = hr()
  const { objectMetadataItem } = Gt({ objectNameSingular })
  const columns = ve(tableColumnsState)
  const columnsById = I.useMemo(() => ab(columns, column => column.fieldMetadataId), [columns])
  const { handleColumnsChange } = FW()
  const scrolledLeft = Lfe(Bfe)
  const mobile = Ua()
  return I.useMemo(() => ({
    resizeFieldOffsetState, objectMetadataItem, columns, columnsById, handleColumnsChange, scrolledLeft, mobile,
  }), [resizeFieldOffsetState, objectMetadataItem, columns, columnsById, handleColumnsChange, scrolledLeft, mobile])
}
replace('kAa=({objectMetadataNameSingular:e})=>{const{visibleTableColumnsSelector:t}=hr(),n=ve(t());',
  'kAa=({objectMetadataNameSingular:e})=>{const{visibleTableColumnsSelector:t}=hr(),n=ve(t()),model=useHeaderModel(e);')
replace('n.map(r=>k(aAa,{column:r,objectMetadataNameSingular:e},r.fieldMetadataId))',
  'n.map(r=>k(aAa,{column:r,model},r.fieldMetadataId))')
replace('aAa=({column:e,objectMetadataNameSingular:t})=>{const{resizeFieldOffsetState:n,tableColumnsState:r}=hr(),{objectMetadataItem:a}=Gt({objectNameSingular:t}),[o,i]=Pt(n),s=ve(r),l=I.useMemo(()=>ab(s,({fieldMetadataId:T})=>T),[s]),',
  'aAa=I.memo(({column:e,model})=>{const{resizeFieldOffsetState:n,objectMetadataItem:a,columns:s,columnsById:l,handleColumnsChange:f,scrolledLeft:M,mobile:S}=model,[o,i]=Pt(n),')
replace('[u,h]=I.useState(null),{handleColumnsChange:f}=FW(),g=I.useCallback',
  '[u,h]=I.useState(null),g=I.useCallback')
replace('const M=Lfe(Bfe),S=Ua(),C=e.isLabelIdentifier&&S&&!M,{createNewTableRecord:x}=$W(),E=()=>{x()},_=Pfe(a);',
  'const C=e.isLabelIdentifier&&S&&!M,_=Pfe(a);')
replace('onMouseEnter:()=>m(!0),onMouseLeave:()=>m(!1),children:[q(nAa,',
  'onMouseEnter:e.isLabelIdentifier?()=>m(!0):undefined,onMouseLeave:e.isLabelIdentifier?()=>m(!1):undefined,children:[q(nAa,')
replace('(Ua()||v)&&!!e.isLabelIdentifier&&!_&&k(rAa,{children:k(bs,{Icon:ja,size:"small",accent:"tertiary",onClick:E})})',
  '(S||v)&&!!e.isLabelIdentifier&&!_&&k(rAa,{children:k(DopameHeaderAdd,{})})')
replace('}})]},e.fieldMetadataId)},oAa=', '}})]},e.fieldMetadataId)}),oAa=')
function DopameHeaderAdd() {
  const { createNewTableRecord } = $W()
  return k(bs, { Icon: ja, size: 'small', accent: 'tertiary', onClick: createNewTableRecord })
}

// Both width branches style the sticky final header with theme.background.primary.
// Reading clientWidth/scrollWidth during render forces a synchronous layout.
replace('mAa=()=>{var o,i;const{theme:e}=I.useContext(bu),t=fAa("recordTableWithWrappers"),n=(((o=t.ref.current)==null?void 0:o.clientWidth)??0)<(((i=t.ref.current)==null?void 0:i.scrollWidth)??0),{hiddenTableColumnsSelector:r}=hr(),a=ve(r());return k(pAa,{theme:e,isTableWiderThanScreen:n,',
  'mAa=()=>{const{theme:e}=I.useContext(bu),{hiddenTableColumnsSelector:r}=hr(),a=ve(r());return k(pAa,{theme:e,isTableWiderThanScreen:false,')

// Selection sets for list and detail queries repeatedly sort the same immutable
// schema. The requested fields, arguments, records and permissions remain live.
replace('t.fields.filter(i=>i.isActive).sort((i,s)=>i.name.localeCompare(s.name)).filter(i=>Mer',
  'getActiveFields(t.fields).filter(i=>Mer')
function getActiveFields(fields) {
  let sorted = activeFields.get(fields)
  if (!sorted) {
    sorted = fields.filter(field => field.isActive).sort((a, b) => a.name.localeCompare(b.name))
    activeFields.set(fields, sorted)
  }
  return sorted
}

// useRecordTable creates all setters, selection actions and keyboard callbacks.
// Subscribe each of these nine consumers to the upstream actions it actually uses.
replace('{onColumnsChange:t,setTableColumns:n}=Ou({recordTableId:e==null?void 0:e.recordTableId})',
  '{onColumnsChange:t,setTableColumns:n}=useColumnActions(e?.recordTableId)')
replace('{setPendingRecordId:o}=Ou({recordTableId:n})', 'o=et(hr(n).pendingRecordIdState)')
replace('const{setRecordTableLastRowVisible:e}=Ou()', 'const e=et(hr().tableLastRowVisibleState)')
replace('const{setOnColumnsChange:t}=Ou()', 'const t=et(hr().onColumnsChangeState)')
replace('{selectAllRows:n,resetTableRowSelection:r,setHasUserSelectedAllRows:a}=Ou()',
  '{selectAllRows:n}=e_a(),r=JCa(),a=_oe()')
replace('{resetTableRowSelection:o,setRowSelected:i}=Ou({recordTableId:n})', 'o=JCa(n),i=n_a(n)')
replace('const{resetTableRowSelection:n}=Ou({recordTableId:t})', 'const n=JCa(t)')
replace('{setTableFilters:f,setTableSorts:g,setTableColumns:v}=Ou({recordTableId:r})',
  'table=hr(r),f=et(table.tableFiltersState),g=et(table.tableSortsState),v=et(table.tableColumnsState)')
replace('{setRecordTableData:n,setIsRecordTableInitialLoading:r}=Ou()',
  '{setRecordTableData:n,setIsRecordTableInitialLoading:r}=useListLoadingActions()')

function useColumnActions(tableId) {
  const { tableColumnsState, onColumnsChangeState } = hr(tableId)
  const setTableColumns = et(tableColumnsState)
  const onColumnsChange = ct(({ snapshot }) => columns => {
    pn(snapshot, onColumnsChangeState)?.(columns)
  }, [onColumnsChangeState])
  return { setTableColumns, onColumnsChange }
}
function useListLoadingActions() {
  const { onEntityCountChangeState, isRecordTableInitialLoadingState } = hr()
  const onEntityCountChange = ct(({ snapshot }) => count => {
    pn(snapshot, onEntityCountChangeState)?.(count)
  }, [onEntityCountChangeState])
  return {
    setRecordTableData: t_a({ onEntityCountChange }),
    setIsRecordTableInitialLoading: et(isRecordTableInitialLoadingState),
  }
}

const helpers = [
  samePlainViewData, getTableHandles, getFieldDefinitions, useHeaderModel, DopameHeaderAdd,
  getActiveFields, useColumnActions, useListLoadingActions,
].map(fn => fn.toString()).join('\n')
await writeFile(entry, helpers + '\nlet previousTableHandles;const fieldDefinitions=new WeakMap(),activeFields=new WeakMap();\n' +
  'function dopameSameViewData(a,b){return samePlainViewData(a,b)||Fo(a,b)}\n' + code)
