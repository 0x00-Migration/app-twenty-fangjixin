const { randomUUID } = require('node:crypto')
const { forecast, packWeights, validMap, calendarDate, taskDeadline, renewalWindow, closedStages, configuredWeights, uuid } = require('./sales-rules.cjs')

const knownReads = new Set(['forecast', 'renewals', 'renewal', 'map'])
const knownWrites = new Map([['weights','forecast'], ['schedule','renewal'], ['follow','renewal'], ['renew','renewal'], ['map','map']])

async function state(manager, workspaceId, kind, id) {
  const rows = await manager.query(
    'SELECT value, version FROM dopame_crm.state WHERE workspace_id=$1 AND kind=$2 AND record_id=$3',
    [workspaceId, kind, id])
  return rows[0] || { value: {}, version: 0 }
}

async function store(manager, workspaceId, kind, id, value) {
  const [row] = await manager.query(`INSERT INTO dopame_crm.state(workspace_id,kind,record_id,value) VALUES ($1,$2,$3,$4)
    ON CONFLICT (workspace_id,kind,record_id) DO UPDATE SET value=EXCLUDED.value, version=dopame_crm.state.version+1 RETURNING version`,
    [workspaceId, kind, id, JSON.stringify(value)])
  return row.version
}

const stageOptionsQuery = `SELECT f.options FROM metadata."fieldMetadata" f
  JOIN metadata."objectMetadata" o ON o.id=f."objectMetadataId"
  WHERE o."workspaceId"=$1 AND o."nameSingular"='opportunity' AND f.name='stage' AND f."isActive" LIMIT 1`

function openStages(options) {
  return (options || []).filter(stage => !closedStages.has(stage.value)).sort((a, b) => a.position - b.position)
}

function memberQuery(schema) {
  return `SELECT m.id,m."timeZone",trim(concat_ws(' ',m."nameFirstName",m."nameLastName")) AS name
    FROM core."userWorkspace" uw JOIN ${schema}."workspaceMember" m ON m."userId"=uw."userId" AND m."deletedAt" IS NULL
    WHERE uw."workspaceId"=$1 AND uw."userId"=$2 AND uw."deletedAt" IS NULL`
}

function memberZone(member, input) {
  if (!member) throw Error('Workspace member required')
  return member.timeZone && member.timeZone !== 'system' ? member.timeZone : input.zone || 'UTC'
}

async function forecastResult(manager, schema, zone, options, saved) {
  const weights = configuredWeights(options, saved)
  const deals = await manager.query(`SELECT id,name,stage,"closeDate",
    "amountAmountMicros"::text AS "amountMicros","amountCurrencyCode" AS "currencyCode"
    FROM ${schema}.opportunity WHERE "deletedAt" IS NULL AND (stage IS NULL OR stage::text <> ALL($1::text[]))
    ORDER BY name,id`, [[...closedStages]])
  return { options: options.map(({ label, value }) => ({ label, value })), weights, version: saved.version,
    ...forecast(deals, weights, zone) }
}

async function readForecast(source, schema, workspaceId, userId, input) {
  // Membership, settings and the stage definitions come from the same database snapshot.
  const [settings] = await source.query(`SELECT member."timeZone",s.value,s.version,(${stageOptionsQuery}) AS options
    FROM (${memberQuery(schema)}) member LEFT JOIN dopame_crm.state s
    ON s.workspace_id=$1 AND s.kind='forecast' AND s.record_id=$1`, [workspaceId, userId])
  const zone = memberZone(settings, input)
  const saved = { value:settings.value || {}, version:settings.version ?? 0 }
  return forecastResult(source, schema, zone, openStages(settings.options), saved)
}

async function visibleRecord(repo, id, manager) {
  if (!uuid(id)) throw Error('Invalid record')
  const record = await repo.findOneBy({ id }, manager)
  if (!record || record.deletedAt) throw Error('This record is no longer available in this workspace')
  return record
}

async function linkedTask(source, manager, companyId, taskId) {
  if (!taskId) return null
  const target = await source.getRepository('taskTarget').findOneBy({ companyId, taskId }, manager)
  if (!target || target.deletedAt) return null
  const task = await source.getRepository('task').findOneBy({ id:taskId }, manager)
  return task && !task.deletedAt ? task : null
}

async function contacts(manager, schema, companyId) {
  if (!companyId) return { hasCompany:false, people:[] }
  const rows = await manager.query(`SELECT p.id, trim(concat_ws(' ', p."nameFirstName",p."nameLastName")) AS name
    FROM ${schema}.company c LEFT JOIN ${schema}.person p ON p."companyId"=c.id AND p."deletedAt" IS NULL
    WHERE c.id=$1 AND c."deletedAt" IS NULL ORDER BY name,p.id`, [companyId])
  return { hasCompany:rows.length > 0, people:rows.filter(p => p.id) }
}

async function read(kind, input, ctx) {
  const { manager, source, workspaceId, schema, zone } = ctx
  if (kind === 'renewals') {
    const today = new Intl.DateTimeFormat('sv-SE', { timeZone:zone, year:'numeric', month:'2-digit', day:'2-digit' }).format(new Date())
    const rows = await manager.query(`SELECT c.id,c.name,s.value->>'due' AS due,s.value->>'taskId' AS "taskId"
      FROM dopame_crm.state s JOIN ${schema}.company c ON c.id=s.record_id AND c."deletedAt" IS NULL
      WHERE s.workspace_id=$1 AND s.kind='renewal' AND (s.value->>'due')::date <= $2::date + 30
      ORDER BY due,c.name,c.id`, [workspaceId, today])
    return { rows: rows.map(r => ({ ...r, window: renewalWindow(r.due, today) })) }
  }
  const { id } = input
  const record = await visibleRecord(source.getRepository(kind === 'map' ? 'opportunity' : 'company'), id, manager)
  const saved = await state(manager, workspaceId, kind, id)
  if (kind === 'map') {
    const { hasCompany, people } = await contacts(manager, schema, record.companyId)
    // Ignore a removed/moved contact on read, including connections leading to that vacant role.
    const visible = new Set(people.map(p => p.id))
    const roles = Object.fromEntries(Object.entries(saved.value).filter(([, p]) => visible.has(p.personId)))
    for (const p of Object.values(roles)) if (!roles[p.to]) p.to = null
    return { roles, people, hasCompany, version: saved.version }
  }
  const task = await linkedTask(source, manager, id, saved.value.taskId)
  return { due: saved.value.due || null, taskId: task?.id || null, version: saved.version }
}

async function write(action, kind, input, ctx) {
  const { manager, source, workspaceId, schema, member, zone } = ctx
  const requestedId = kind === 'forecast' ? workspaceId : input.id
  if (!uuid(requestedId)) throw Error('Invalid record')
  const id = requestedId.toLowerCase()
  // Serialize even the first insert for this workspace/record. Follow-up retries then
  // see the original task, and a failed task/link/schedule transaction rolls back together.
  await manager.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [[workspaceId, kind, id].join('/')])
  const saved = await state(manager, workspaceId, kind, id)
  const conflict = () => { throw Error('This record changed. Refresh before saving again.') }
  if (action !== 'follow' && saved.version !== input.version) conflict()
  if (kind === 'forecast') {
    const [row] = await manager.query(stageOptionsQuery, [workspaceId])
    const options = openStages(row?.options)
    const value = packWeights(options, input.weights)
    const version = await store(manager, workspaceId, kind, id, value)
    return forecastResult(manager, schema, zone, options, { value, version })
  } else if (kind === 'map') {
    const deal = await visibleRecord(source.getRepository('opportunity'), id, manager)
    const roles = validMap(input.roles)
    const company = await contacts(manager, schema, deal.companyId)
    const people = new Set(company.people.map(p => p.id))
    if (Object.values(roles).some(p => !people.has(p.personId))) throw Error('Choose contacts belonging to this opportunity’s company')
    const version = await store(manager, workspaceId, kind, id, roles)
    return { ...company, roles, version }
  } else {
    const company = await visibleRecord(source.getRepository('company'), id, manager)
    const taskRepo = source.getRepository('task')
    const previous = saved.value
    const liveTaskId = (await linkedTask(source, manager, id, previous.taskId))?.id
    let taskId = liveTaskId, version = saved.version
    const due = calendarDate(input.due)
    if (action === 'follow') {
      if (due !== previous.due) conflict()
      if (!liveTaskId) {
        taskId = randomUUID()
        await taskRepo.insert({ id: taskId, title: 'Renewal · ' + company.name + ' · ' + due, status: 'TODO',
          dueAt: taskDeadline(due, zone), assigneeId: company.accountOwnerId || member.id,
          createdBy: { source: 'MANUAL', name: member.name, workspaceMemberId: member.id } }, manager)
        await source.getRepository('taskTarget').insert({ id: randomUUID(), taskId, companyId: id }, manager)
        version = await store(manager, workspaceId, kind, id, { due, taskId })
      }
    } else if (action === 'renew') {
      if (!previous.due || due <= previous.due) throw Error('Choose a next renewal date after the current period')
      if (liveTaskId) await taskRepo.update(liveTaskId, { status: 'DONE' }, manager)
      taskId = null
      version = await store(manager, workspaceId, kind, id, { due })
    } else {
      if (liveTaskId && due !== previous.due) await taskRepo.update(liveTaskId, {
        dueAt: taskDeadline(due, zone), title: 'Renewal · ' + company.name + ' · ' + due,
      }, manager)
      version = await store(manager, workspaceId, kind, id, { due, taskId })
    }
    return { due, taskId:taskId || null, version }
  }
}

async function workbench(orm, workspace, user, action, input, mutation) {
  if (!workspace?.id || !user?.id || !input || typeof input !== 'object') throw Error('Workspace member required')
  const kind = mutation ? knownWrites.get(action) : action
  if (!knownReads.has(kind)) throw Error('Unknown CRM operation')
  const source = await orm.getDataSourceForWorkspace(workspace.id)
  // The schema comes from Twenty's authenticated workspace data source, never from a caller.
  const name = source.options.schema
  if (!name || !/^[a-zA-Z_][a-zA-Z_0-9]*$/.test(name)) throw Error('Workspace data source unavailable')
  const schema = '"' + name + '"'
  if (!mutation && kind === 'forecast') return readForecast(source, schema, workspace.id, user.id, input)
  return source.transaction(async manager => {
    const [member] = await manager.query(memberQuery(schema), [workspace.id, user.id])
    const zone = memberZone(member, input)
    const ctx = { source, manager, workspaceId:workspace.id, schema, member, zone }
    return mutation ? write(action, kind, input, ctx) : read(kind, input, ctx)
  })
}

module.exports = { workbench }
