const closedStages = new Set(['CUSTOMER', 'WON', 'LOST', 'CLOSED', 'CLOSED_WON', 'CLOSED_LOST'])

export function openOpportunityFilter(companyId, stageOptions) {
  const filter = { companyId: { eq: companyId } }
  // Twenty generates an enum per workspace. Values absent from this workspace
  // are invalid GraphQL input, even when they are valid in another workspace.
  const closed = stageOptions.map(option => option.value).filter(value => closedStages.has(value))
  if (closed.length) {
    filter.or = [{ stage: { is: 'NULL' } }, { not: { stage: { in: closed } } }]
  }
  return filter
}

const companyFields = { id: true, name: true, accountOwner: { id: true, name: true } }
const contactFields = { id: true, name: true, jobTitle: true, emails: true }
const opportunityFields = { id: true, name: true, stage: true }
// The v0.31.3 cursor compares both parts of a full name on the next page.
// A unique scalar cursor keeps contacts with the same first or last name reachable.
const contactOrder = [{ id: 'AscNullsLast' }]
const opportunityOrder = [{ name: 'AscNullsLast' }, { id: 'AscNullsLast' }]
const labels = {
  en: {
    title: 'Handoff checklist', owner: 'Account owner', unassigned: 'Unassigned',
    contacts: 'Contacts', opportunities: 'Open opportunities', more: 'Show more',
    noContacts: 'No linked contacts', noOpportunities: 'No open opportunities',
    loading: 'Loading…', error: 'Could not load the handoff checklist.', retry: 'Retry',
    unnamed: 'Untitled', noStage: 'No stage',
  },
  zh: {
    title: '客户负责人交接清单', owner: '客户负责人', unassigned: '尚未分配',
    contacts: '联系人', opportunities: '未结商机', more: '显示更多',
    noContacts: '尚无关联联系人', noOpportunities: '没有未结商机',
    loading: '正在加载…', error: '交接清单加载失败。', retry: '重试',
    unnamed: '未命名', noStage: '未设置阶段',
  },
}

const fullName = name => [name?.firstName, name?.lastName].filter(Boolean).join(' ').trim()

// Use the original React tree, authenticated workspace record hooks, theme and
// router so permissions, record URLs and back navigation match the rest of Twenty.
export function createCompanyHandoff({ React, styled, RecordLink, useFindOneRecord, useFindManyRecords, useObjectMetadataItem }) {
  const h = React.createElement
  const Frame = styled.div(({ theme }) => ({
    flexShrink: 0, color: theme.font.color.primary, borderBottom: '1px solid ' + theme.border.color.light,
    '& button': { font: 'inherit', color: 'inherit', background: 'transparent', cursor: 'pointer' },
    '& button:focus-visible, & a:focus-visible': { outline: '2px solid currentColor', outlineOffset: 2 },
    '& .handoff-toggle': {
      display: 'flex', alignItems: 'center', gap: 8, width: '100%', padding: '11px 16px',
      textAlign: 'left', fontWeight: 500, border: 0,
    },
    '& .handoff-toggle:hover, & .handoff-action:hover': { background: theme.background.tertiary },
    '& .handoff-body': { padding: '0 16px 14px', maxHeight: '52vh', overflowY: 'auto' },
    '& h2': { margin: '4px 0', fontSize: 18, fontWeight: 600, overflowWrap: 'anywhere' },
    '& h3': { fontSize: 14, fontWeight: 600, margin: '4px 0 8px' },
    '& p': { margin: '4px 0', color: theme.font.color.secondary },
    '& .handoff-groups': { display: 'flex', flexWrap: 'wrap', gap: 16, marginTop: 14 },
    '& .handoff-groups > section': { flex: '1 1 200px', minWidth: 0 },
    '& ul': { listStyle: 'none', margin: 0, padding: 0 },
    '& li': { borderTop: '1px solid ' + theme.border.color.light, padding: '7px 0', overflowWrap: 'anywhere' },
    '& li small': { display: 'block', color: theme.font.color.secondary, marginTop: 2 },
    '& li a:hover': { textDecoration: 'underline' },
    '& .handoff-action': { marginTop: 6, border: '1px solid ' + theme.border.color.light, borderRadius: 4, padding: '4px 8px' },
  }))

  function RecordList({ title, result, kind, emptyText, text, describe }) {
    const [gettingMore, setGettingMore] = React.useState(false)
    const rows = result.records.map(record => ({ id: record.id, ...describe(record) }))
    if (kind === 'person') rows.sort((a, b) => a.name.localeCompare(b.name))
    async function showMore() {
      setGettingMore(true)
      try { await result.fetchMoreRecords() } finally { setGettingMore(false) }
    }
    const count = Number.isInteger(result.totalCount) ? ' (' + result.totalCount + ')' : ''
    return h('section', { 'aria-label': title },
      h('h3', null, title + count),
      rows.length ? h('ul', null, rows.map(({ id, name, detail }) =>
        h('li', { key: id },
          h(RecordLink, { to: '/object/' + kind + '/' + encodeURIComponent(id) }, name || text.unnamed),
          detail && h('small', null, detail)))) : h('p', null, emptyText),
      result.hasNextPage && h('button', {
        type: 'button', className: 'handoff-action', disabled: gettingMore, onClick: showMore,
      }, gettingMore ? text.loading : text.more))
  }

  function Checklist({ companyId, text, retry }) {
    const company = useFindOneRecord({ objectNameSingular: 'company', objectRecordId: companyId, recordGqlFields: companyFields })
    const { objectMetadataItem } = useObjectMetadataItem({ objectNameSingular: 'opportunity' })
    const stages = objectMetadataItem.fields.find(field => field.name === 'stage' && field.isActive)?.options ?? []
    const contacts = useFindManyRecords({
      objectNameSingular: 'person', filter: { companyId: { eq: companyId } },
      recordGqlFields: contactFields, orderBy: contactOrder, limit: 20, fetchPolicy: 'cache-and-network',
    })
    const opportunities = useFindManyRecords({
      objectNameSingular: 'opportunity', filter: openOpportunityFilter(companyId, stages),
      recordGqlFields: opportunityFields, orderBy: opportunityOrder, limit: 20, fetchPolicy: 'cache-and-network',
    })
    if (company.error || contacts.error || opportunities.error || (!company.loading && !company.record)) {
      return h('div', { role: 'alert' }, h('p', null, text.error),
        h('button', { type: 'button', className: 'handoff-action', onClick: retry }, text.retry))
    }
    if (company.loading || contacts.loading || opportunities.loading) return h('p', { role: 'status' }, text.loading)
    return h(React.Fragment, null,
      h('h2', null, company.record.name || text.unnamed),
      h('p', null, text.owner + ' · ', h('strong', null, fullName(company.record.accountOwner?.name) || text.unassigned)),
      h('div', { className: 'handoff-groups' },
        h(RecordList, { kind: 'person', title: text.contacts, result: contacts, emptyText: text.noContacts, text,
          describe: record => ({ name: fullName(record.name), detail: [record.jobTitle, record.emails?.primaryEmail].filter(Boolean).join(' · ') }) }),
        h(RecordList, { kind: 'opportunity', title: text.opportunities, result: opportunities, emptyText: text.noOpportunities, text,
          describe: record => ({ name: record.name, detail: stages.find(option => option.value === record.stage)?.label || record.stage || text.noStage }) })))
  }

  return function CompanyHandoff({ companyId }) {
    const [expanded, setExpanded] = React.useState(false)
    const [attempt, setAttempt] = React.useState(0)
    const regionId = React.useId()
    const text = /^zh\b/i.test(navigator.language) ? labels.zh : labels.en
    return h(Frame, null,
      h('button', { type: 'button', className: 'handoff-toggle', 'aria-expanded': expanded,
        'aria-controls': regionId, onClick: () => setExpanded(value => !value) },
      h('span', { 'aria-hidden': true }, expanded ? '▾' : '▸'), text.title),
      expanded && h('section', { id: regionId, className: 'handoff-body', 'aria-label': text.title },
        h(Checklist, { key: attempt, companyId, text, retry: () => setAttempt(value => value + 1) })))
  }
}
