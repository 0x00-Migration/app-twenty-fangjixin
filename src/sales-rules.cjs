const closedStages = new Set(['CUSTOMER', 'WON', 'LOST', 'CLOSED', 'CLOSED_WON', 'CLOSED_LOST'])
const defaultWeights = { NEW: 10, SCREENING: 30, MEETING: 60, PROPOSAL: 80 }
const roleKeys = ['buyer', 'technical', 'budget']
const uuid = value => typeof value === 'string' && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value)
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value)

function configuredWeights(options, saved) {
  if (saved.value.byOptionId) {
    return Object.fromEntries(options.filter(s => Object.hasOwn(saved.value.byOptionId, s.id || s.value))
      .map(s => [s.value, saved.value.byOptionId[s.id || s.value]]))
  }
  const configured = saved.version === 0 ? defaultWeights : saved.value
  return Object.fromEntries(options.filter(s => Object.hasOwn(configured, s.value)).map(s => [s.value, configured[s.value]]))
}

function packWeights(options, input) {
  const weights = validWeights(input)
  const allowed = new Map(options.map(s => [s.value, s.id || s.value]))
  if (Object.keys(weights).some(s => !allowed.has(s))) throw Error('A sales stage changed. Refresh the forecast.')
  return { byOptionId:Object.fromEntries(Object.entries(weights).map(([s,percent]) => [allowed.get(s),percent])) }
}

function validWeights(input) {
  if (!object(input) || Object.keys(input).length > 200) throw Error('Invalid stage probabilities')
  for (const [stage, percent] of Object.entries(input)) {
    if (!/^[_a-zA-Z][_a-zA-Z0-9]*$/.test(stage) || !Number.isInteger(percent) || percent < 0 || percent > 100) {
      throw Error('Enter a whole percentage from 0 to 100 for each configured stage')
    }
  }
  return { ...input }
}

function calendarDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw Error('Choose a valid calendar date')
  const date = new Date(value + 'T00:00:00Z')
  if (!Number.isFinite(+date) || date.toISOString().slice(0, 10) !== value) throw Error('Choose a valid calendar date')
  return value
}

function taskDeadline(date, zone) {
  // A date-only renewal becomes noon in the same time zone as the native CRM field.
  const target = Date.parse(calendarDate(date) + 'T12:00:00Z')
  const formatter = new Intl.DateTimeFormat('en-GB', { timeZone:zone, hourCycle:'h23',
    year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', second:'2-digit' })
  let instant = target
  for (let i = 0; i < 3; i++) {
    const parts = Object.fromEntries(formatter.formatToParts(instant).map(p => [p.type,p.value]))
    const displayed = Date.parse(parts.year + '-' + parts.month + '-' + parts.day + 'T' + parts.hour + ':' + parts.minute + ':' + parts.second + 'Z')
    if (displayed === target) return new Date(instant).toISOString()
    instant += target - displayed
  }
  throw Error('This calendar day does not exist in the selected time zone')
}

function renewalWindow(due, today) {
  const days = (Date.parse(calendarDate(due)) - Date.parse(calendarDate(today))) / 86400000
  return days < 0 ? 'overdue' : days <= 30 ? 'due' : 'later'
}

function validMap(input) {
  if (!object(input) || Object.keys(input).some(role => !roleKeys.includes(role))) throw Error('Unknown decision role')
  const map = {}
  for (const [role, person] of Object.entries(input)) {
    if (!object(person) || !uuid(person.personId) || (person.to != null && !roleKeys.includes(person.to))) {
      throw Error('Choose a contact and a valid decision role')
    }
    map[role] = { personId: person.personId, to: person.to || null }
  }
  for (const start of Object.keys(map)) {
    const seenPeople = new Set()
    for (let role = start; role; role = map[role].to) {
      if (!map[role]) throw Error('Choose a contact for the next role before connecting it')
      if (seenPeople.has(map[role].personId)) throw Error('The decision chain cannot return to the same person')
      seenPeople.add(map[role].personId)
    }
  }
  return map
}

// PostgreSQL NUMERIC stays text all the way to BigInt. Weighted values accumulate
// in hundredths of a micro-unit, and rounding occurs once per currency and month.
function decimal(micros) {
  const sign = micros < 0n ? '-' : ''
  const magnitude = micros < 0n ? -micros : micros
  const fraction = String(magnitude % 1000000n).padStart(6, '0').replace(/0+$/, '')
  return sign + String(magnitude / 1000000n) + (fraction ? '.' + fraction : '')
}

function moneyMicros(raw) {
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || Math.abs(raw) > Number.MAX_SAFE_INTEGER) return null
    return BigInt(Math.round(Math.abs(raw))) * (raw < 0 ? -1n : 1n)
  }
  if (typeof raw !== 'string' || !/^-?\d+(?:\.\d+)?$/.test(raw)) return null
  const [whole, fraction = ''] = raw.replace(/^-/, '').split('.')
  const rounded = BigInt(whole) + (fraction && fraction[0] >= '5' ? 1n : 0n)
  return raw[0] === '-' ? -rounded : rounded
}

function forecast(records, weights, timeZone) {
  const dates = new Intl.DateTimeFormat('sv-SE', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' })
  const groups = new Map(), issues = []
  for (const record of records) {
    const { id, name, stage, closeDate, amount = record } = record
    if (closedStages.has(stage)) continue
    const time = closeDate == null ? NaN : Date.parse(closeDate)
    const month = !Number.isFinite(time) ? null : (typeof closeDate === 'string' && closeDate.length === 10
      ? calendarDate(closeDate) : dates.format(new Date(time))).slice(0, 7)
    const micros = moneyMicros(amount?.amountMicros)
    const currency = amount?.currencyCode
    const hasAmount = micros !== null && /^[A-Z]{3}$/.test(currency || '')
    const probability = Object.hasOwn(weights, stage) ? weights[stage] : null
    const missing = [!month && 'date', !hasAmount && 'amount', probability == null && 'probability'].filter(Boolean)
    if (missing.length) issues.push({ id, name, missing })
    if (!month || !hasAmount) continue
    const key = month + ' ' + currency
    if (!groups.has(key)) groups.set(key, { month, currency, gross: 0n, weighted: 0n, deals: [] })
    const group = groups.get(key)
    group.gross += micros
    if (probability != null) group.weighted += micros * BigInt(probability)
    group.deals.push({ id, name, stage, probability, amount: decimal(micros) })
  }
  const sorted = [...groups].sort(([a], [b]) => a.localeCompare(b)).map(([, group]) => ({
    ...group, gross: decimal(group.gross),
    weighted: decimal((group.weighted + (group.weighted < 0n ? -50n : 50n)) / 100n),
  }))
  return { groups: sorted, issues }
}

module.exports = { closedStages, configuredWeights, packWeights, roleKeys, uuid, validWeights, calendarDate, taskDeadline, renewalWindow, validMap, forecast }
