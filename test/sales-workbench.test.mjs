import assert from 'node:assert/strict'
import { test } from 'node:test'
import sales from '../src/sales-rules.cjs'

const deal = (id, stage, closeDate, micros, currencyCode) => ({
  id, name: id, stage, closeDate, amount: { amountMicros: micros, currencyCode },
})
test('forecast weights open deals by local close month without adding currencies or silently pricing incomplete deals', () => {
  const report = sales.forecast([
    deal('first', 'NEW', '2030-09-30T18:00:00Z', '100000000000', 'CNY'),
    deal('second', 'MEETING', '2030-10-15', 500000000, 'USD'),
    deal('nil', 'NEW', '2030-10-15', 0, 'USD'),
    deal('done', 'CUSTOMER', '2030-10-10', 900000000, 'CNY'),
    deal('undated', 'NEW', null, 100, 'CNY'),
    deal('unpriced', 'NEW', '2030-10-05', null, 'USD'),
    deal('unrated', 'CUSTOM', '2030-10-05', 8000000, 'USD'),
  ], { NEW: 30, MEETING: 60 }, 'Asia/Shanghai')
  assert.deepEqual(report.groups.map(g => [g.month, g.currency, g.gross, g.weighted, g.deals.map(d => d.id)]),
    [['2030-10', 'CNY', '100000', '30000', ['first']], ['2030-10', 'USD', '508', '300', ['second', 'nil', 'unrated']]])
  assert.deepEqual(report.issues.map(d => d.id).sort(), ['undated', 'unpriced', 'unrated'])
})
test('forecast retains integer precision beyond JS safe integer and rounds once for the whole group', () => {
  const deals = ['9007199254740993', '1', '1'].map((x, i) => deal(String(i), 'NEW', '2030-01-02', x, 'USD'))
  const [group] = sales.forecast(deals, { NEW: 50 }, 'UTC').groups
  assert.equal(group.gross, '9007199254.740995')
  assert.equal(group.weighted, '4503599627.370498')
})
test('stage weights accept zero, reject out-of-range or non-numeric percentages', () => {
  assert.deepEqual(sales.validWeights({ NEW: 0, MEETING: 100 }), { NEW: 0, MEETING: 100 })
  for (const value of [-1, 101, null, '', 0.1]) assert.throws(() => sales.validWeights({ NEW: value }))
})
test('renewal window includes overdue accounts and the thirtieth calendar day, even across DST', () => {
  const dates = ['2030-02-28','2030-03-01','2030-03-31','2030-04-01']
  assert.deepEqual(dates.map(d => sales.renewalWindow(d, '2030-03-01')), ['overdue','due','due','later'])
  assert.throws(() => sales.renewalWindow('2030-02-30', '2030-03-01'))
})
test('decision chain permits unfilled roles and rejects cycles, dangling links and self approval', () => {
  const one = '11111111-1111-4111-8111-111111111111', two = '22222222-2222-4222-8222-222222222222'
  const roles = { buyer: { personId: one, to: 'technical' }, technical: { personId: two, to: null } }
  assert.deepEqual(sales.validMap(roles), roles)
  for (const map of [
    { buyer: { personId: one, to: 'budget' } },
    { ...roles, technical: { personId: two, to: 'buyer' } },
    { ...roles, technical: { personId: one, to: null } },
    { other: { personId: two } },
  ]) assert.throws(() => sales.validMap(map))
})

test('clearing the default chance leaves a deal unrated after reload', () => {
  const options = ['NEW', 'MEETING', 'customReview'].map(value => ({ value }))
  assert.deepEqual(sales.configuredWeights(options, { version:0, value:{} }), { NEW:10, MEETING:60 })
  assert.deepEqual(sales.configuredWeights(options, { version:8, value:{ MEETING:44, customReview:0 } }),
    { MEETING:44, customReview:0 })
  assert.deepEqual(sales.validWeights({ customReview:0 }), { customReview:0 })
})

test('a renewal task is due on the selected calendar day in the member’s CRM time zone', () => {
  assert.equal(sales.taskDeadline('2030-01-01','Pacific/Auckland'), '2029-12-31T23:00:00.000Z')
  assert.equal(sales.taskDeadline('2030-03-10','America/Los_Angeles'), '2030-03-10T19:00:00.000Z')
})

test('native decimal currency inputs keep their cent value in the forecast', () => {
  const entries = ['2009999.9999999998','16010000.000000002','-19999.5'].map((v,i) => deal(String(i),'NEW','2030-02-02',v,'EUR'))
  const result = sales.forecast(entries, { NEW:100 }, 'UTC')
  assert.deepEqual(result.issues, [])
  assert.deepEqual(result.groups[0].deals.map(d => d.amount), ['2.01','16.01','-0.02'])
  assert.equal(result.groups[0].gross, '18')
})

test('a saved stage probability follows the original option through a rename', () => {
  const original = [{ id:'stage-one',value:'REVIEW' }]
  const saved = { version:1,value:sales.packWeights(original,{ REVIEW:47 }) }
  assert.deepEqual(sales.configuredWeights([{ id:'stage-one',value:'TECH' },{id:'second',value:'REVIEW'}], saved), { TECH:47 })
})

test('forecast accepts PostgreSQL amount columns with full micro-unit precision', () => {
  const common = { id: 'deal', name: 'Invoice', stage: 'NEW', closeDate: '2036-03-01' }
  const amount = { amountMicros: '9007199254740993', currencyCode: 'USD' }
  const expected = sales.forecast([{ ...common, amount }], { NEW: 65 }, 'UTC')
  assert.deepEqual(sales.forecast([{ ...common, ...amount }], { NEW: 65 }, 'UTC'), expected)
})
