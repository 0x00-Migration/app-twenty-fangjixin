import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createCsvNumberRowHook, stopIncompleteCsvImport } from '../src/csv-import.mjs'

const metadata = [
  { name: 'number', label: 'Registration number', type: 'NUMBER', isNullable: false },
  { name: 'rate', label: 'Rate', type: 'NUMERIC', isNullable: false },
  { name: 'staff', label: 'Staff', type: 'NUMBER', isNullable: true },
]

function validate(row, previousHook) {
  const errors = {}
  const hook = createCsvNumberRowHook(metadata, previousHook)
  const result = hook(row, (key, error) => { errors[key] = error }, [row])
  return { result, errors }
}

test('mapped required numbers distinguish missing cells from zero and omitted columns', () => {
  for (const blank of [undefined, null, '', '  ']) {
    const { errors } = validate({ number: blank, rate: blank, staff: blank })
    assert.deepEqual(Object.keys(errors), ['number', 'rate'])
    assert.equal(errors.number.message, 'Registration number is required')
    assert.equal(errors.number.level, 'error')
  }
  for (const row of [{}, { number: 0, rate: '0' }, { number: '101', staff: '' }]) {
    assert.deepEqual(validate(row), { result: row, errors: {} })
  }
})

test('a missing number keeps the preview open until corrected, while ordinary import errors retain their existing flow', () => {
  const previous = (row, addError) => {
    addError('name', { level: 'error', message: 'Invalid name' })
    return { ...row, name: 'Edited' }
  }
  const { errors, result } = validate({ number: '' }, previous)
  assert.equal(result.name, 'Edited')
  assert.equal(errors.name.message, 'Invalid name')
  const notices = []
  const notify = dialog => notices.push(dialog)
  assert.equal(stopIncompleteCsvImport([{ __errors: null }, { __errors: errors }], notify), true)
  assert.equal(notices[0].message, 'Registration number is required. Correct the highlighted cells before importing.')
  assert.deepEqual(notices[0].buttons, [{ title: 'Back to preview' }])
  const corrected = validate({ number: '102' }, previous)
  assert.equal(stopIncompleteCsvImport([{ __errors: corrected.errors }], notify), false)
  assert.equal(notices.length, 1)
})
