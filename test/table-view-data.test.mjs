import assert from 'node:assert/strict'
import test from 'node:test'
import { samePlainViewData } from '../src/table-view-data.mjs'

test('view comparisons preserve nested values, order, visibility, width and missing fields', () => {
  const view = { id: 'all', fields: [{ id: 'name', size: 180 }, { id: 'owner', isVisible: true }] }
  const equal = { fields: [{ size: 180, id: 'name' }, { isVisible: true, id: 'owner' }], id: 'all' }
  assert.equal(samePlainViewData(view, equal), true)
  for (const edit of [
    copy => copy.fields.reverse(),
    copy => { copy.fields[0].size++ },
    copy => { copy.fields[1].isVisible = false },
    copy => { copy.fields[0].label = undefined },
  ]) {
    const changed = structuredClone(equal)
    edit(changed)
    assert.equal(samePlainViewData(view, changed), false)
  }
  assert.equal(samePlainViewData(['a', 'b'], ['b', 'a']), false)
  assert.equal(samePlainViewData({ scope: 'companies' }, { scope: 'people' }), false)
})

test('values outside the view data fast path defer to upstream equality', () => {
  for (const [left, right] of [
    ['0', 0], [null, undefined], [new Date(1), new Date(2)],
    [new Map([['a', 1]]), new Map([['a', 2]])], [Array(1), [undefined]],
    [Object.create(null), {}],
  ]) {
    assert.equal(samePlainViewData(left, right), false)
  }
  const a = {}, b = {}
  a.ref = a
  b.ref = b
  assert.equal(samePlainViewData(a, b), false)
})
