import assert from 'node:assert/strict'
import { test } from 'node:test'
import { openOpportunityFilter } from '../src/company-handoff.mjs'

test('the handoff filters on the company and uses only closed stage values configured in this workspace', () => {
  const stages = [
    { value: 'CUSTOMER', label: 'Signed' }, { value: 'REVIEW', label: 'Review' },
    { value: 'CLOSED_LOST', label: 'Lost' }, { value: 'LEGAL', label: 'Review by counsel' },
  ]
  assert.deepEqual(openOpportunityFilter('company-a', stages), {
    companyId: { eq: 'company-a' },
    or: [{ stage: { is: 'NULL' } }, { not: { stage: { in: ['CUSTOMER', 'CLOSED_LOST'] } } }],
  })
  assert.deepEqual(openOpportunityFilter('company-b', [{ value: 'REVIEW' }]), {
    companyId: { eq: 'company-b' },
  })
})
