export function createCsvNumberRowHook(fields, previousHook) {
  const required = fields.filter(field => field.isNullable === false &&
    (field.type === 'NUMBER' || field.type === 'NUMERIC'))
  if (!required.length) return previousHook

  return (row, addError, table) => {
    let result = previousHook ? previousHook(row, addError, table) : row
    for (const { name, label } of required) {
      // The mapper includes a key for each mapped column, even when its cell is empty.
      if (!Object.prototype.hasOwnProperty.call(result, name)) continue
      const value = result[name]
      if (value != null && String(value).trim() !== '') continue
      addError(name, { level: 'error', missingRequiredNumber: true, message: label + ' is required' })
      // The stock number-format validator runs after row hooks. Let a whitespace-only
      // cell keep its more specific missing-value error.
      if (typeof value === 'string' && value.length) result = { ...result, [name]: '' }
    }
    return result
  }
}

export function stopIncompleteCsvImport(rows, enqueueDialog) {
  for (const row of rows) {
    const missing = Object.values(row.__errors || {}).find(error => error.missingRequiredNumber)
    if (!missing) continue
    enqueueDialog({
      title: 'Missing required number',
      message: missing.message + '. Correct the highlighted cells before importing.',
      buttons: [{ title: 'Back to preview' }],
    })
    return true
  }
  return false
}
