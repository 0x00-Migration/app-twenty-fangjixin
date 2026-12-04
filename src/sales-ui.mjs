const copy = {
  en: {
    forecast: 'Weighted sales forecast', renewals: 'Renewals due within 30 days', renewal: 'Customer renewal', map: 'Buying decision map',
    refresh: 'Refresh', loading: 'Loading…', saving: 'Saving…', saved: 'Saved', error: 'Could not complete the request',
    weights: 'Stage probabilities', saveWeights: 'Save probabilities', gross: 'Open amount', weighted: 'Weighted amount',
    incomplete: 'Deals needing information', date: 'Close date', amount: 'Amount or currency', probability: 'Stage probability',
    noDeals: 'No forecastable open deals', zero: 'Enter whole percentages from 0 to 100. An unrated deal contributes only to the open amount.',
    dueDate: 'Renewal date', saveDate: 'Save date', follow: 'Create follow-up task', task: 'Open follow-up task', next: 'Next renewal date',
    complete: 'Complete renewal', overdue: 'Overdue', due: 'Due within 30 days', noDue: 'No renewals due', current: 'Current renewal',
    buyer: 'Procurement contact', technical: 'Technical reviewer', budget: 'Budget approver', to: ' refers to',
    vacant: 'Unconfirmed', noNext: 'No next role', noCompany: 'Link this opportunity to a company to select its contacts.',
    noPeople: 'Add contacts to the opportunity’s company to build its decision map.', saveMap: 'Save decision map',
    gap: ' unconfirmed', covered: 'All three roles confirmed', chain: 'Decision relationships', configure: 'Edit roles and relationships',
    checkDate: 'Choose a valid renewal date.', checkNext: 'Choose a next renewal date after the current period.', noName: 'Untitled',
  },
  zh: {
    forecast: '销售阶段加权预测', renewals: '未来 30 天待续约', renewal: '客户续约', map: '客户关键人决策图谱',
    refresh: '刷新', loading: '正在加载…', saving: '正在保存…', saved: '已保存', error: '操作未完成',
    weights: '阶段成交概率', saveWeights: '保存成交概率', gross: '未结商机金额', weighted: '加权预测金额',
    incomplete: '待补信息的商机', date: '预计签约日', amount: '金额或币种', probability: '阶段概率',
    noDeals: '暂无可汇总的未结商机', zero: '填写 0 至 100 的整数。缺少概率的商机只计入未结金额。',
    dueDate: '续约日期', saveDate: '保存日期', follow: '创建跟进任务', task: '打开跟进任务', next: '下一期续约日期',
    complete: '完成本期续约', overdue: '已逾期', due: '30 天内到期', noDue: '暂无到期待续约客户', current: '本期续约日期',
    buyer: '采购经办人', technical: '技术评估人', budget: '预算批准人', to: '提交给',
    vacant: '尚未确认', noNext: '无下一环节', noCompany: '先给商机关联一家公司，再选择其联系人。',
    noPeople: '先向该公司添加联系人，再建立决策关系。', saveMap: '保存决策图谱',
    gap: '尚未确认', covered: '三个决策角色已全部确认', chain: '决策关系', configure: '编辑角色与决策关系',
    checkDate: '请选择有效的续约日期。', checkNext: '下一期续约日期须晚于本期。', noName: '未命名',
  },
}
const roleKeys = ['buyer', 'technical', 'budget']

export function createSalesWorkbench({ React, styled, RecordLink, useMetadataClient, gql }) {
  const h = React.createElement
  const get = gql`query SalesWorkbench($feature:String!, $input:JSONObject!) { salesWorkbench(feature:$feature, input:$input) }`
  const update = gql`mutation UpdateSalesWorkbench($action:String!, $input:JSONObject!) { updateSalesWorkbench(action:$action, input:$input) }`
  const Frame = styled.div(({ theme }) => ({
    flexShrink: 0, minWidth: 0, color: theme.font.color.primary, borderBottom: '1px solid ' + theme.border.color.light,
    '& .sales-trigger': { display:'block', width:'100%', border:0, textAlign:'left', padding:'10px 16px', fontWeight:500 },
    '& button, & input, & select': { font:'inherit', color:'inherit', background:theme.background.primary,
      border:'1px solid ' + theme.border.color.medium, borderRadius:4, padding:'5px 8px' },
    '& button': { cursor:'pointer' }, '& button:hover': { background:theme.background.tertiary },
    '& :focus-visible': { outline:'2px solid currentColor', outlineOffset:2 },
    '& button:disabled': { opacity:.6, cursor:'default' },
    '& section.sales-body': { maxHeight:'48vh', overflow:'auto', padding:'0 16px 12px' },
    '& h3, & h4, & p': { margin:'6px 0' }, '& h3': { fontSize:15 }, '& h4': { fontSize:14 },
    '& .sales-fields, & .sales-totals': { display:'flex', flexWrap:'wrap', gap:'8px 15px', alignItems:'end', margin:'8px 0' },
    '& label': { display:'grid', gap:4 }, '& input[type=number]': { maxWidth:78 },
    '& .sales-group': { borderTop:'1px solid ' + theme.border.color.light, padding:'8px 0', overflowWrap:'anywhere' },
    '& ul': { margin:'5px 0', paddingLeft:20 }, '& li': { margin:'4px 0' }, '& a': { textDecoration:'underline' },
    '& [role=alert]': { color:theme.font.color.primary, fontWeight:600 },
  }))
  const button = (label, onClick, disabled = false, props = {}) => h('button', { type:'button', onClick, disabled, ...props }, label)
  const link = (kind, id, label) => h(RecordLink, { to:'/object/' + kind + '/' + encodeURIComponent(id) }, label)
  const field = (label, control) => h('label', { key:label }, label, control)
  const input = (type, value, onChange, attrs = {}) => h('input', { type, value, onChange:e => onChange(e.target.value), ...attrs })
  const option = (value, label) => h('option', { key:value, value }, label)

  function Forecast({ data, save, busy, text }) {
    const [values,setValues] = React.useState(data.weights)
    const saveValues = () => save('weights', { weights:Object.fromEntries(Object.entries(values)
      .filter(([,v]) => v !== '').map(([stage,v]) => [stage, Number(v)])) })
    return h(React.Fragment, null,
      h('h3', null, text.weights), h('p', null, text.zero),
      h('div', { className:'sales-fields' }, data.options.map(s => field(s.label + ' (%)',
        input('number', values[s.value] ?? '', v => setValues({ ...values,[s.value]:v }), { min:0,max:100,step:1 }))),
      button(text.saveWeights, saveValues, busy || Object.values(values).some(v => v !== '' && (!Number.isInteger(+v) || +v < 0 || +v > 100)))),
      data.groups.length ? data.groups.map(g => {
        const name = g.month + ' · ' + g.currency
        return h('div', { key:name, className:'sales-group', role:'group','aria-label':name }, h('h3', null, name),
          h('div', { className:'sales-totals' }, h('span', null, text.gross + ' ', h('strong', null, g.gross)),
            h('span', null, text.weighted + ' ', h('strong', null, g.weighted))),
          h('ul', null, g.deals.map(d => h('li', { key:d.id }, link('opportunity',d.id,d.name || text.noName),
            ' · ' + d.amount + ' ' + g.currency + ' · ' + (d.probability == null ? '—' : d.probability + '%')))))
      }) : h('p', null, text.noDeals),
      data.issues.length > 0 && h('div', { className:'sales-group' }, h('h3', null, text.incomplete),
        h('ul', null, data.issues.map(r => h('li', { key:r.id }, link('opportunity',r.id,r.name || text.noName),
          ' · ' + r.missing.map(m => text[m]).join(' / '))))))
  }

  function Renewal({ data, save, busy, text }) {
    const [date,setDate] = React.useState(data.due || '')
    const [next,setNext] = React.useState('')
    return h(React.Fragment, null,
      data.due && h('p', null, text.current + ' ', h('strong', null, data.due)),
      h('div', { className:'sales-fields' }, field(text.dueDate,input('date',date,setDate)),
        button(text.saveDate, () => save('schedule', { due:date }), busy || !date || date === data.due)),
      data.due && h('div', { className:'sales-fields' },
        data.taskId ? link('task',data.taskId,text.task) : button(text.follow, () => save('follow',{ due:data.due }),busy)),
      data.due && h('div', { className:'sales-fields' }, field(text.next,input('date',next,setNext)),
        button(text.complete, () => save('renew',{ due:next }),busy || !next || next <= data.due)),
      next && next <= data.due && h('p', { role:'alert' }, text.checkNext))
  }

  function DecisionMap({ data, save, busy, text }) {
    const [roles,setRoles] = React.useState(data.roles)
    const byId = new Map(data.people.map(p => [p.id,p.name || text.noName]))
    const missing = roleKeys.filter(r => !data.roles[r])
    function edit(role, key, value) {
      const next = { ...roles, [role]:{ ...(roles[role] || { to:null }), [key]:value || null } }
      if (!next[role].personId) {
        delete next[role]
        for (const [k,p] of Object.entries(next)) if (p.to === role) next[k] = { ...p,to:null }
      }
      setRoles(next)
    }
    return h(React.Fragment,null,
      h('p',null, missing.length ? missing.map(r => h('span',{ key:r, style:{ marginRight:12 } },text[r] + text.gap)) : text.covered),
      h('h3',null,text.chain),
      h('ul',null,roleKeys.filter(r => data.roles[r]).map(r => {
        const { personId,to } = data.roles[r]
        return h('li',{ key:r },text[r] + ' · ',link('person',personId,byId.get(personId)),
          to && h('span',null,' → ' + text[to] + ' · ', link('person',data.roles[to].personId,byId.get(data.roles[to].personId))))
      })),
      !data.people.length ? h('p',null,data.hasCompany ? text.noPeople : text.noCompany) :
        h('div',null,h('h3',null,text.configure), roleKeys.map(r => h('div',{ key:r,className:'sales-fields' },
          field(text[r],h('select',{ value:roles[r]?.personId || '',onChange:e => edit(r,'personId',e.target.value) },
            option('',text.vacant),data.people.map(p => option(p.id,p.name || text.noName)))),
          field(text[r] + text.to,h('select',{ value:roles[r]?.to || '',disabled:!roles[r],onChange:e => edit(r,'to',e.target.value) },
            option('',text.noNext),roleKeys.filter(k => k !== r && roles[k]).map(k => option(k,text[k])))))),
        button(text.saveMap,() => save('map',{ roles }),busy)))
  }

  function Queue({ data,text }) {
    return data.rows.length ? h('ul',null,data.rows.map(r => h('li',{ key:r.id },
      link('company',r.id,r.name || text.noName), ' · ',h('time',{ dateTime:r.due },r.due),' · ' + text[r.window])))
      : h('p',null,text.noDue)
  }
  const views = { forecast:Forecast,renewal:Renewal,renewals:Queue,map:DecisionMap }
  function Body({ feature,id,text }) {
    const client = useMetadataClient()
    const [data,setData] = React.useState(null), [busy,setBusy] = React.useState(false)
    const [error,setError] = React.useState(''), [status,setStatus] = React.useState('')
    const operation = React.useRef(0), pending = React.useRef(false), needsRefresh = React.useRef(false)
    const run = async (action,values) => {
      if (pending.current) return
      const serial = ++operation.current
      pending.current = true
      setBusy(true); setError(''); setStatus('')
      const base = { id,zone:Intl.DateTimeFormat().resolvedOptions().timeZone }
      try {
        const result = action
          ? await client.mutate({ mutation:update,fetchPolicy:'no-cache',variables:{ action,input:{ ...base,version:data.version,...values } } })
          : await client.query({ query:get,fetchPolicy:'no-cache',variables:{ feature,input:base } })
        if (operation.current !== serial) return
        setData(result.data[action ? 'updateSalesWorkbench' : 'salesWorkbench'])
        if (action) setStatus(text.saved)
      } catch (reason) {
        if (operation.current === serial) setError(reason.message)
      } finally {
        if (operation.current === serial) {
          pending.current = false
          setBusy(false)
          if (needsRefresh.current) { needsRefresh.current = false; void run() }
        }
      }
    }
    React.useEffect(() => {
      void run()
      function opportunityUpdated() {
        if (pending.current) needsRefresh.current = true
        else void run()
      }
      if (feature === 'forecast') window.addEventListener('twenty-opportunity-updated', opportunityUpdated)
      return () => {
        operation.current++
        pending.current = false
        needsRefresh.current = false
        window.removeEventListener('twenty-opportunity-updated', opportunityUpdated)
      }
    }, [feature,id,client])
    return h(React.Fragment,null,
      button(text.refresh,() => run(),busy),
      h('span',{ role:'status','aria-live':'polite',style:{ paddingLeft:8 } },busy ? (data ? text.saving : text.loading) : status),
      error && h('p',{ role:'alert' },text.error + ' · ' + error),
      data && h(views[feature],{ key:data.version,data,busy,text,save:run }))
  }
  return function SalesPanel({ feature, id }) {
    const [expanded,setExpanded] = React.useState(false)
    const region = React.useId(), text = /^zh\b/i.test(navigator.language) ? copy.zh : copy.en
    return h(Frame,null,
      button(text[feature],() => setExpanded(v => !v),false,{ className:'sales-trigger','aria-expanded':expanded,'aria-controls':region }),
      expanded && h('section',{ className:'sales-body',id:region,'aria-label':text[feature] },h(Body,{ feature,id,text })))
  }
}
