import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { withWorkspace } from './packaged-workspace.mjs'

const named = name => ({ name, exact: true })
const recordRow = (page, record) => page.getByRole('row').filter({ hasText: record })
const fieldValue = (page, field) => page.locator('div:has(> [id^="label-"][id$="-' + field + '"])')

async function capture(page, filename) {
  const directory = process.env.TWENTY_EVIDENCE_DIR
  if (!directory) return
  await mkdir(directory, { recursive: true })
  await page.screenshot({ path: join(directory, filename + '.png'), animations: 'disabled' })
}

async function verifyListHeader(page) {
  const name = page.getByRole('columnheader', named('Name'))
  const resize = name.getByRole('separator')
  const width = await name.evaluate(cell => Number.parseFloat(getComputedStyle(cell).minWidth))
  const grip = await resize.evaluate(handle => {
    const bounds = handle.getBoundingClientRect()
    const y = bounds.top + bounds.height / 2
    for (let x = Math.ceil(bounds.left); x < bounds.right; x++) {
      if (document.elementFromPoint(x, y) === handle) return { x, y }
    }
  })
  assert.ok(grip, 'Name column resize handle must accept pointer events')
  const { x, y } = grip
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 48, y, { steps: 8 })
  await page.mouse.up()
  const resized = () => page.waitForFunction(minimum => {
    const header = [...document.querySelectorAll('thead th')].find(cell => cell.textContent.trim() === 'Name')
    return header && Number.parseFloat(getComputedStyle(header).minWidth) >= minimum
  }, width + 20)
  await resized()

  const otherColumn = page.locator('#record-table-header th').nth(3)
  await otherColumn.locator('span').filter({ hasText: /.+/ }).first().click()
  const hide = page.getByText('Hide', { exact: true })
  await hide.waitFor()
  await page.keyboard.press('Escape')
  await page.getByRole('link', named('People')).click()
  await page.getByRole('columnheader', { name: /^job title$/i }).waitFor()
  await page.getByRole('link', named('Companies')).click()
  await recordRow(page, 'Airbnb').waitFor()
  await resized()

  await name.hover()
  await name.getByRole('button').click()
  const input = page.getByPlaceholder('Name', { exact: true })
  await input.fill('Header test company')
  await input.press('Enter')
  await recordRow(page, 'Header test company').waitFor()
}

async function measureListSwitches(page, { company, person }) {
  const samples = { People: [], Companies: [] }
  for (let round = 0; round <= 6; round++) {
    for (const [list, record] of [['People', person], ['Companies', company]]) {
      const elapsed = await page.getByRole('link', named(list)).evaluate(async (link, { list, record }) => {
        const frame = () => new Promise(resolve => requestAnimationFrame(resolve))
        const ready = () => {
          if (!location.pathname.endsWith('/objects/' + list.toLowerCase())) return false
          const name = [...document.querySelectorAll('thead th')].find(cell => cell.textContent.trim() === 'Name')
          return name && [...document.querySelectorAll('tbody tr')].some(row =>
            row.cells[name.cellIndex]?.textContent.includes(record) && row.getClientRects().length > 0)
        }
        const start = performance.now()
        link.click()
        while (!ready()) {
          if (performance.now() - start > 30000) throw Error('Timed out displaying ' + record)
          await frame()
        }
        await frame()
        await frame()
        if (!ready()) throw Error('Record disappeared on ' + list)
        return Math.round(performance.now() - start)
      }, { list, record })
      if (round > 0) samples[list].push(elapsed)
    }
  }
  console.log('Warm list navigation in milliseconds', JSON.stringify(samples))
}

async function addNamed(page, name) {
  await page.getByRole('button', named('Add')).click()
  const input = page.getByPlaceholder('Name', { exact: true })
  await input.fill(name)
  await input.press('Enter')
  await recordRow(page, name).waitFor()
}

async function relate(page, record, column, choice) {
  const row = recordRow(page, record)
  const index = await page.getByRole('columnheader', named(column)).evaluate(el => el.cellIndex)
  await row.locator('td').nth(index).dblclick()
  await page.getByPlaceholder('Search', { exact: true }).fill(choice)
  await page.getByText(choice, { exact: true }).last().click()
  await row.getByText(choice, { exact: true }).waitFor()
}

async function moveCard(page, opportunity) {
  const card = page.locator('[data-rfd-draggable-id]').filter({ hasText: opportunity }).first()
  const target = page.locator('[data-rfd-droppable-id]').nth(2)
  await card.waitFor()
  const from = await card.boundingBox()
  const to = await target.boundingBox()
  assert.ok(from && to)
  const startX = from.x + from.width / 2
  const startY = from.y + 17
  await page.mouse.move(startX, startY)
  await page.mouse.down()
  await page.mouse.move(startX + 12, startY, { steps: 5 })
  await page.mouse.move(to.x + to.width / 2, to.y + 16, { steps: 42 })
  await page.mouse.up()
  await target.getByText(opportunity, { exact: true }).waitFor()
  assert.match(await target.locator('..').innerText(), /Meeting/)
}

const rounds = [
  { company:'Rancher Harbor', person:'Harbor Contact', opportunity:'Harbor Renewal',
    csv:'companies.csv', label:'Harbor Tier', field:'harborTier', value:'Gold verified', imported:['Harbor Import North','Harbor Import South'] },
  { company:'Seaward Shipping', person:'Seaward Buyer', opportunity:'Seaward Fleet',
    csv:'seaward-companies.csv', label:'Review Segment', field:'reviewSegment', value:'Enterprise verified', imported:['Seaward Import East','Seaward Import West'] },
]

async function exerciseRound(page, round) {
  const { company, person, opportunity, label, field, value, imported } = round
  const nav = name => page.getByRole('link', named(name)).click()
  const click = name => page.getByText(name, { exact: true }).click()
  const press = name => page.getByRole('button', named(name)).click()
  await nav('Companies')
  await addNamed(page, company)
  await nav('People')
  await press('Add')
  const names = page.getByRole('textbox')
  await names.nth(0).fill(person.split(' ')[0])
  await names.nth(1).fill(person.split(' ')[1])
  await names.nth(1).press('Enter')
  await relate(page, person, 'Company', company)
  await nav('Opportunities')
  // Twenty remembers the last view. Both rounds create their records in the native table.
  await nav('All')
  const emptyTable = page.getByText('Add your first Opportunity', { exact: true })
  await emptyTable.or(page.getByRole('columnheader', named('Company'))).first().waitFor()
  await addNamed(page, opportunity)
  await relate(page, opportunity, 'Company', company)
  await relate(page, opportunity, 'Point of Contact', person)
  await nav('By Stage')
  await moveCard(page, opportunity)
  await nav('Settings')
  await click('Data model')
  await click('Companies')
  await press('Add Field')
  await page.waitForURL('**/settings/objects/companies/new-field/select')
  await page.locator('a[href$="new-field/configure?fieldType=TEXT"]').getByText('Text', { exact: true }).click()
  await page.getByPlaceholder('Employees').fill(label)
  await press('Save')
  await page.getByRole('link', { name: new RegExp(label + '.*Custom') }).waitFor()
  await nav('Exit Settings')
  await page.getByRole('link', named('Opportunities')).waitFor()
  await nav('Companies')
  await click(company)
  await fieldValue(page, field).getByText('Empty', { exact: true }).click()
  const editor = page.getByRole('textbox').last()
  await editor.fill(value)
  await editor.press('Enter')
  await fieldValue(page, field).getByText(value, { exact: true }).waitFor()
  await nav('Companies')
  await recordRow(page, company).waitFor()
  const before = await page.locator('tbody tr').count()
  await click('Options')
  await click('Import')
  const fixture = fileURLToPath(new URL('./fixtures/' + round.csv, import.meta.url))
  await page.locator('input[type=file]').setInputFiles(fixture)
  await click('Select column...')
  await page.getByPlaceholder('Search', { exact: true }).fill('Name')
  await page.getByText('Name', { exact: true }).last().click()
  await press('Next Step')
  for (const name of imported) await page.getByText(name, { exact: true }).waitFor()
  await press('Confirm')
  for (const name of imported) await recordRow(page, name).waitFor()
  assert.equal(await page.locator('tbody tr').count(), before + imported.length)
}

async function verifyRound(fresh, { company, person, opportunity, field, value, imported }) {
  await fresh.getByText('Harbor Workspace', { exact: true }).waitFor()
  await fresh.getByRole('link', named('Companies')).click()
  for (const name of imported) {
    await recordRow(fresh, name).waitFor()
    assert.equal(await recordRow(fresh, name).count(), 1)
  }
  await fresh.getByText(company, { exact: true }).click()
  await fieldValue(fresh, field).getByText(value, { exact: true }).waitFor()
  await fresh.getByRole('link', named('People')).click()
  await recordRow(fresh, person).getByText(company, { exact: true }).waitFor()
  await fresh.getByRole('link', named('Opportunities')).click()
  await fresh.getByRole('link', named('By Stage')).click()
  const savedCard = fresh.locator('[data-rfd-droppable-id]').nth(2).locator('[data-rfd-draggable-id]').filter({ hasText: opportunity })
  await savedCard.getByText(company, { exact: true }).waitFor()
  await savedCard.getByText(person, { exact: true }).waitFor()
}

test('five CRM flows run twice on the same workspace and survive two full restarts', t => withWorkspace(async ({ page, restartAndLogin, createAnotherWorkspace, verifyOptionalDrivers, verifyFirstPaint, verifyWorkspaceWarmup }) => {
  await t.test('optional SDKs load on demand and their packaged drivers still work', verifyOptionalDrivers)
  const workspaceName = page.getByText('Harbor Workspace', { exact: true })
  await workspaceName.waitFor()
  const logo = await workspaceName.evaluate(async element => {
    const style = getComputedStyle(element.previousElementSibling).backgroundImage
    const source = /^url\(["']?(.*?)["']?\)$/.exec(style)?.[1]
    if (!source || new URL(source).origin !== window.location.origin) return false
    const image = new Image()
    image.src = source
    await image.decode()
    return image.naturalWidth > 0
  })
  assert.ok(logo, 'The navigation header must display its default workspace logo offline')
  await page.getByRole('link', named('Companies')).click()
  const airbnb = page.getByRole('row').filter({ has: page.getByText('Airbnb', { exact: true }) })
  await airbnb.getByText('A', { exact: true }).waitFor()
  await t.test('column resizing, the column menu and header creation work across list switches', () => verifyListHeader(page))
  const workspace = async tab => (await graphql(tab, '/metadata', '{ currentWorkspace { id displayName } }')).currentWorkspace
  const first = await workspace(page)
  await t.test('an empty table acknowledges its first paint on a direct visit', async () => {
    await page.getByRole('link', named('Opportunities')).click()
    await page.getByRole('link', named('All')).click()
    const empty = tab => tab.getByText('Add your first Opportunity', { exact: true })
    await empty(page).waitFor()
    const direct = await page.context().newPage()
    try {
      const [response] = await Promise.all([
        direct.waitForResponse(reply => new URL(reply.url()).pathname === '/healthz' &&
          reply.request().headers()['x-twenty-first-view'] === 'painted'),
        direct.goto(page.url()),
        empty(direct).waitFor(),
      ])
      assert.equal(response.status(), 204)
    } finally {
      await direct.close()
    }
  })
  await exerciseRound(page, rounds[0])
  if (process.env.TWENTY_MEASURE_SWITCHES === '1' || process.env.CI === 'true') {
    await measureListSwitches(page, rounds[0])
    verifyFirstPaint(page)
  }
  page = await restartAndLogin()
  await verifyRound(page, rounds[0])
  await t.test('reopening one active workspace prewarms its data source and type document', verifyWorkspaceWarmup)
  const second = await createAnotherWorkspace()
  assert.notEqual((await workspace(second)).id, first.id)
  await second.getByRole('link', named('Companies')).click()
  await second.getByRole('columnheader', named('Name')).waitFor()
  const isolated = await graphql(second, '/graphql',
    'query($name:String!){companies(filter:{name:{eq:$name}}){edges{node{id}}}}', { name:rounds[0].company })
  assert.deepEqual(isolated.companies.edges, [])
  assert.equal(await recordRow(second, rounds[0].company).count(), 0)
  await second.context().close()
  assert.deepEqual(await workspace(page), first)
  await exerciseRound(page, rounds[1])
  page = await restartAndLogin()
  await page.getByRole('link', named('Companies')).waitFor()
  assert.deepEqual(await workspace(page), first)
  for (const round of rounds) await verifyRound(page, round)
  await capture(page, 'two-rounds-board')
}))

async function graphql(page, endpoint, query, variables = {}) {
  const cookie = (await page.context().cookies(page.url())).find(item => item.name === 'tokenPair')
  assert.ok(cookie, 'The new workspace has an authenticated session')
  const { accessToken } = JSON.parse(decodeURIComponent(cookie.value))
  const readOnly = /^(?:query\b|\{)/.test(query.trimStart())
  const response = await page.request.post(new URL(endpoint, page.url()).href, {
    headers: { authorization: 'Bearer ' + accessToken.token },
    data: { query, variables },
    maxRetries: readOnly ? 1 : 0,
  }).catch(error => {
    // Playwright's full transport error contains the session headers.
    throw new Error(String(error.message).split('\n')[0])
  })
  assert.equal(response.status(), 200)
  const { data, errors } = await response.json()
  assert.equal(errors, undefined, errors?.map(error => error.message).join('\n'))
  return data
}

// Exercise the same metadata operation as the open panel and validate the two
// edited currency totals before counting each request in the timing sample.
async function measureForecast(page) {
  const query = 'query SalesForecast($input:JSONObject!){salesWorkbench(feature:"forecast",input:$input)}'
  async function request() {
    const start = performance.now()
    const { salesWorkbench } = await graphql(page, '/metadata', query, { input: { zone: 'UTC' } })
    for (const [currency, weighted] of [['CNY', '65000'], ['USD', '325']]) {
      assert.equal(salesWorkbench.groups.find(group => group.month === '2033-05' && group.currency === currency)?.weighted, weighted)
    }
    return Math.round(performance.now() - start)
  }
  await request()
  for (const concurrency of [1, 3]) {
    const samples = []
    for (let count = 0; count < 18; count += concurrency) {
      samples.push(...await Promise.all(Array.from({ length: concurrency }, request)))
    }
    samples.sort((a, b) => a - b)
    console.log('Validated forecast requests in milliseconds', JSON.stringify({
      concurrency, count: samples.length, p50: samples[8], p90: samples[16], max: samples.at(-1),
    }))
  }
}

test('CSV preview blocks a missing required number until corrected and preserves an explicit zero', () => withWorkspace(async ({ page }) => {
  const { objects } = await graphql(page, '/metadata',
    '{ objects(paging: { first: 100 }) { edges { node { id nameSingular } } } }')
  const companyMetadata = objects.edges.find(({ node }) => node.nameSingular === 'company').node
  // Twenty requires a default for non-nullable custom fields. The CSV explicitly
  // supplies the column, including a blank cell and a deliberately entered zero.
  const { createOneField } = await graphql(page, '/metadata', `
    mutation($objectId: String!) { createOneField(input: {field: {
      objectMetadataId: $objectId, name: "registrationNumber", label: "Registration number",
      type: NUMBER, icon: "IconNumber123", isNullable: false, defaultValue: 900
    }}) { isNullable defaultValue } }`, { objectId: companyMetadata.id })
  assert.equal(createOneField.isNullable, false)
  assert.equal(createOneField.defaultValue, 900)
  await page.goto(new URL('/objects/companies', page.url()).href)
  const byName = (a, b) => a.name.localeCompare(b.name)
  const records = async () => {
    const { companies } = await graphql(page, '/graphql',
      '{ companies { edges { node { name registrationNumber } } pageInfo { hasNextPage } } }')
    assert.equal(companies.pageInfo.hasNextPage, false)
    return companies.edges.map(edge => edge.node).sort(byName)
  }
  const before = await records()
  await page.getByText('Options', { exact: true }).click()
  await page.getByText('Import', { exact: true }).click()
  await page.locator('input[type=file]').setInputFiles({
    name: 'companies.csv', mimeType: 'text/csv',
    buffer: Buffer.from('name,registrationNumber\nDock A,101\nDock B,\nDock C,0\n'),
  })
  await page.getByRole('button', named('Next Step')).click()
  const grid = page.getByRole('grid')
  const missingRow = grid.getByRole('row').filter({ hasText: 'Dock B' })
  const invalidCell = missingRow.locator('.rdg-cell-error').filter({ has: page.locator('[id^="registrationNumber-"]') })
  await invalidCell.waitFor()
  assert.equal(await grid.locator('.rdg-cell-error').count(), 1)
  const confirm = page.getByRole('button', named('Confirm'))
  await confirm.click()
  await page.getByText('Registration number is required. Correct the highlighted cells before importing.', { exact: true }).waitFor()
  assert.deepEqual(await records(), before, 'No part of the batch may be written with a missing required number')
  await page.getByRole('button', named('Back to preview')).click()
  await invalidCell.click()
  const editor = missingRow.getByRole('textbox')
  await editor.fill('102')
  await editor.press('Enter')
  await missingRow.getByText('102', { exact: true }).waitFor()
  assert.equal(await grid.locator('.rdg-cell-error').count(), 0)
  const [saved] = await Promise.all([
    page.waitForResponse(response => new URL(response.url()).pathname === '/graphql' &&
      response.request().postDataJSON()?.query?.includes('createCompanies(')),
    confirm.click(),
  ])
  assert.equal((await saved.json()).errors, undefined)
  await recordRow(page, 'Dock B').waitFor()
  assert.deepEqual(await records(), [...before,
    { name: 'Dock A', registrationNumber: 101 },
    { name: 'Dock B', registrationNumber: 102 },
    { name: 'Dock C', registrationNumber: 0 },
  ].sort(byName))
}))

test('worker writes a company creation event to the correct activity timeline', () => withWorkspace(async ({ page }) => {
  const name = 'Harbor Timeline Check'
  await page.getByRole('link', named('Companies')).click()
  await addNamed(page, name)
  await recordRow(page, name).getByText(name, { exact: true }).click()
  await page.waitForURL('**/object/company/*')
  const companyId = new URL(page.url()).pathname.split('/').at(-1)
  const query = `query($id: ID!) {
    timelineActivities(filter: { companyId: { eq: $id }, name: { eq: "company.created" } }) {
      edges { node { name companyId workspaceMember { name { firstName lastName } } } }
    }
  }`
  // Only the queue worker persists this event. Scope the read to the record
  // just created so that seeded data or another company's activity cannot pass.
  const deadline = Date.now() + 60000
  let events
  do {
    const { timelineActivities } = await graphql(page, '/graphql', query, { id: companyId })
    events = timelineActivities.edges.map(edge => edge.node)
    if (events.length) break
    await delay(500)
  } while (Date.now() < deadline)
  assert.deepEqual(events, [{
    name: 'company.created', companyId, workspaceMember: { name: { firstName: 'Harbor', lastName: 'Tester' } },
  }])
  await page.reload()
  await page.getByText('was created by', { exact: true }).waitFor()
}))

test('company handoff checklist shows the account owner, related contacts and only open deals', () => withWorkspace(async ({ page }) => {
  const api = (query, variables) => graphql(page, '/graphql', query, variables)
  const { workspaceMembers } = await api('{ workspaceMembers { edges { node { id name { firstName lastName } } } } }')
  const owner = workspaceMembers.edges.map(edge => edge.node).find(member => member.name.firstName === 'Harbor' && member.name.lastName === 'Tester')
  assert.ok(owner)
  const { account, other, empty } = await api(`mutation($owner: UUID!) {
    account: createCompany(data: {name: "Handoff Harbor", accountOwnerId: $owner}) { id }
    other: createCompany(data: {name: "Other Harbor"}) { id }
    empty: createCompany(data: {name: "Empty Harbor"}) { id }
  }`, { owner: owner.id })
  const { contact, openDeal } = await api(`mutation($account: UUID!, $other: UUID!) {
    contact: createPerson(data: {companyId: $account, name: {firstName: "Mia", lastName: "Porter"}, jobTitle: "Buyer"}) { id }
    otherContact: createPerson(data: {companyId: $other, name: {firstName: "Other", lastName: "Buyer"}}) { id }
    openDeal: createOpportunity(data: {companyId: $account, name: "Harbor Renewal", stage: MEETING}) { id }
    closed: createOpportunity(data: {companyId: $account, name: "Completed Sale", stage: CUSTOMER}) { id }
    otherDeal: createOpportunity(data: {companyId: $other, name: "Unrelated Sale", stage: NEW}) { id }
  }`, { account: account.id, other: other.id })

  await page.goto(new URL('/objects/companies', page.url()).href)
  await recordRow(page, 'Handoff Harbor').getByText('Handoff Harbor', { exact: true }).click()
  const toggle = page.getByRole('button', named('Handoff checklist'))
  await toggle.click()
  const checklist = page.getByRole('region', named('Handoff checklist'))
  await checklist.getByRole('heading', named('Handoff Harbor')).waitFor()
  await checklist.getByText('Harbor Tester', { exact: true }).waitFor()
  const personLink = checklist.getByRole('link', named('Mia Porter'))
  await personLink.waitFor()
  assert.equal(await personLink.getAttribute('href'), '/object/person/' + contact.id)
  await checklist.getByText('Buyer', { exact: true }).waitFor()
  const dealLink = checklist.getByRole('link', named('Harbor Renewal'))
  await dealLink.waitFor()
  assert.equal(await dealLink.getAttribute('href'), '/object/opportunity/' + openDeal.id)
  await checklist.getByText('Meeting', { exact: true }).waitFor()
  assert.deepEqual(await checklist.getByRole('link').allTextContents(), ['Mia Porter', 'Harbor Renewal'])
  await capture(page, 'handoff-checklist')
  await dealLink.click()
  await page.waitForURL('**/object/opportunity/' + openDeal.id)
  assert.equal(await toggle.count(), 0)

  await page.goto(new URL('/object/company/' + empty.id, page.url()).href)
  await toggle.click()
  await checklist.getByText('Unassigned', { exact: true }).waitFor()
  await checklist.getByText('No linked contacts', { exact: true }).waitFor()
  await checklist.getByText('No open opportunities', { exact: true }).waitFor()
  assert.equal(await checklist.getByRole('link').count(), 0)

  const suffixes = Array.from({ length: 21 }, (_, i) => String(i + 1).padStart(2, '0'))
  await api(`mutation($people: [PersonCreateInput!]!, $deals: [OpportunityCreateInput!]!) {
    createPeople(data: $people) { id }
    createOpportunities(data: $deals) { id }
  }`, {
    people: suffixes.map(n => ({ companyId: empty.id, name: { firstName: 'Buyer', lastName: n } })),
    deals: suffixes.map(n => ({ companyId: empty.id, name: 'Renewal ' + n, stage: 'NEW' })),
  })
  await page.reload()
  await toggle.click()
  for (const [section, prefix] of [['Contacts', 'Buyer'], ['Open opportunities', 'Renewal']]) {
    const group = checklist.getByRole('region', named(section))
    const links = group.getByRole('link')
    const more = group.getByRole('button', named('Show more'))
    await more.waitFor()
    const firstPage = await links.allTextContents()
    const expected = suffixes.map(n => prefix + ' ' + n)
    const missing = expected.filter(name => !firstPage.includes(name))
    assert.equal(firstPage.length, 20)
    assert.equal(missing.length, 1)
    await more.click()
    await group.getByRole('link', named(missing[0])).waitFor()
    assert.deepEqual(await links.allTextContents(), expected)
    assert.equal(await more.count(), 0)
  }
}))

test('sales workbench uses the same workspace after restart', async t => withWorkspace(async session => {
  let page = session.page
  async function caseInWorkspace(name, run) {
    let failure
    await t.test(name, async () => {
      try { await run() } catch (error) { failure = error; throw error }
    })
    // Node reports nested failures on the parent without rejecting t.test().
    // Propagate them to the fixture so it keeps the failing page and backend log.
    if (failure) throw failure
  }
  const api = (query, variables) => graphql(page, '/graphql', query, variables)
  const go = path => page.goto(new URL(path, page.url()).href)
  const open = async title => {
    await page.getByRole('button', named(title)).click()
    return page.getByRole('region', named(title))
  }
  const { account, other } = await api('mutation { account: createCompany(data:{name:"Orchid Marine"}){id} other: createCompany(data:{name:"Other Marine"}){id} }')
  const { buyer, tech, approver, stranger, deal } = await api(`mutation($company: UUID!, $other: UUID!) {
    buyer:createPerson(data:{companyId:$company, name:{firstName:"Jess",lastName:"Buyer"}}){id}
    tech:createPerson(data:{companyId:$company, name:{firstName:"Li",lastName:"Tech"}}){id}
    approver:createPerson(data:{companyId:$company, name:{firstName:"Aya",lastName:"Finance"}}){id}
    stranger:createPerson(data:{companyId:$other, name:{firstName:"Outside",lastName:"Contact"}}){id}
    deal:createOpportunity(data:{companyId:$company,name:"Orchid Offshore",stage:SCREENING,closeDate:"2033-05-12T12:00:00Z",amount:{amountMicros:100000000000,currencyCode:"CNY"}}){id}
    dollars:createOpportunity(data:{companyId:$company,name:"Orchid Dollars",stage:MEETING,closeDate:"2033-05-17T12:00:00Z",amount:{amountMicros:500000000,currencyCode:"USD"}}){id}
  }`, { company: account.id, other: other.id })
  const dateAfter = days => { const d = new Date(); d.setDate(d.getDate() + days); return d.toLocaleDateString('sv-SE') }
  const due = dateAfter(20), next = dateAfter(385)
  let taskId

  await caseInWorkspace('weighted forecast separates currencies and reacts to stage changes', async () => {
    await go('/objects/opportunities')
    const view = await open('Weighted sales forecast')
    await view.getByLabel('Screening (%)', { exact: true }).fill('35')
    await view.getByLabel('Meeting (%)', { exact: true }).fill('65')
    await view.getByRole('button', named('Save probabilities')).click()
    await view.getByText('Saved', { exact:true }).waitFor()
    const cny = view.getByRole('group', named('2033-05 · CNY'))
    const usd = view.getByRole('group', named('2033-05 · USD'))
    await cny.getByText('35000', { exact: true }).waitFor()
    await usd.getByText('325', { exact: true }).waitFor()
    assert.equal(await cny.getByRole('link', named('Orchid Offshore')).getAttribute('href'), '/object/opportunity/' + deal.id)
    await page.getByRole('link', named('By Stage')).click()
    const forecastToggle = page.getByRole('button', named('Weighted sales forecast'))
    if (await forecastToggle.getAttribute('aria-expanded') === 'false') await forecastToggle.click()
    await moveCard(page, 'Orchid Offshore')
    await cny.getByText('65000', { exact: true }).waitFor()
    await usd.getByText('325', { exact: true }).waitFor()
    if (process.env.TWENTY_MEASURE_SWITCHES === '1' || process.env.CI === 'true') await measureForecast(page)
    await capture(page, 'weighted-forecast')
  })

  await caseInWorkspace('renewal warnings create one linked task for the period', async () => {
    await go('/object/company/' + account.id)
    const view = await open('Customer renewal')
    await view.getByLabel('Renewal date', { exact: true }).fill(due)
    await view.getByRole('button', named('Save date')).click()
    const follow = view.getByRole('button', named('Create follow-up task'))
    await follow.click()
    const task = view.getByRole('link', named('Open follow-up task'))
    await task.waitFor()
    taskId = (await task.getAttribute('href')).split('/').at(-1)
    assert.ok(taskId)
    const followRequest = () => graphql(page, '/metadata', `mutation($input:JSONObject!){
      updateSalesWorkbench(action:"follow",input:$input)
    }`, { input:{ id:account.id,due } })
    const retried = await Promise.all([followRequest(), followRequest()])
    assert.ok(retried.every(result => result.updateSalesWorkbench.taskId === taskId))
    await go('/objects/companies')
    const queue = await open('Renewals due within 30 days')
    const row = queue.getByRole('listitem').filter({ hasText: 'Orchid Marine' })
    await row.getByText(due, { exact: true }).waitFor()
    await capture(page, 'renewal-queue')
    await row.getByRole('link', named('Orchid Marine')).click()
    const again = await open('Customer renewal')
    await again.getByRole('link', named('Open follow-up task')).waitFor()
    const { taskTargets } = await api('query($c:ID!){taskTargets(filter:{companyId:{eq:$c}}){edges{node{taskId}}}}', { c: account.id })
    assert.deepEqual(taskTargets.edges.map(e => e.node.taskId), [taskId])
    // A fresh period has no task yet. Two simultaneous first requests (valid UUID
    // spellings with different case) must create exactly one task and one target.
    const change = async (action, input) => (await graphql(page, '/metadata',
      'mutation($action:String!,$input:JSONObject!){updateSalesWorkbench(action:$action,input:$input)}',
      { action,input })).updateSalesWorkbench
    await change('schedule',{ id:other.id, due:next, version:0 })
    const [lower,upper] = await Promise.all([other.id, other.id.toUpperCase()].map(id => change('follow',{ id,due:next })))
    assert.equal(lower.taskId,upper.taskId)
    const targets = await api('query($c:ID!){taskTargets(filter:{companyId:{eq:$c}}){edges{node{id taskId}}}}',{ c:other.id })
    assert.deepEqual(targets.taskTargets.edges.map(e => e.node.taskId),[lower.taskId])
    // A detached task no longer belongs to that company's renewal. Advancing the
    // period must leave the task's independently managed status untouched.
    await api('mutation($id:ID!){deleteTaskTarget(id:$id){id}}',{ id:targets.taskTargets.edges[0].node.id })
    await change('renew',{ id:other.id, due:dateAfter(750),version:lower.version })
    const detached = await api('query($id:ID!){tasks(filter:{id:{eq:$id}}){edges{node{status}}}}',{ id:lower.taskId })
    assert.equal(detached.tasks.edges[0].node.status,'TODO')
  })

  await caseInWorkspace('decision map records approvers and restricts contacts to the deal company', async () => {
    await go('/object/opportunity/' + deal.id)
    const map = await open('Buying decision map')
    await map.getByText('Budget approver unconfirmed', { exact: true }).waitFor()
    const picker = role => map.getByRole('combobox', named(role))
    await picker('Procurement contact').selectOption(buyer.id)
    await picker('Technical reviewer').selectOption(tech.id)
    await picker('Procurement contact refers to').selectOption('technical')
    await map.getByRole('button', named('Save decision map')).click()
    await map.getByText('Budget approver unconfirmed', { exact: true }).waitFor()
    await map.getByRole('listitem').filter({ hasText:'Jess Buyer' }).getByRole('link', named('Li Tech')).waitFor()
    assert.equal(await picker('Budget approver').locator('option[value="' + stranger.id + '"]').count(), 0)
    await picker('Budget approver').selectOption(approver.id)
    await picker('Technical reviewer refers to').selectOption('budget')
    await map.getByRole('button', named('Save decision map')).click()
    await map.getByText('All three roles confirmed', { exact: true }).waitFor()
    await capture(page, 'decision-map')
  })

  await caseInWorkspace('forecast, renewal task and decision links survive a full restart and renewal advances the period', async () => {
    page = await session.restartAndLogin()
    await page.getByRole('link', named('Companies')).waitFor()
    await go('/objects/opportunities')
    const forecastView = await open('Weighted sales forecast')
    await forecastView.getByRole('group', named('2033-05 · CNY')).getByText('65000', { exact: true }).waitFor()
    assert.equal(await forecastView.getByLabel('Screening (%)', { exact:true }).inputValue(), '35')
    assert.equal(await forecastView.getByLabel('Meeting (%)', { exact:true }).inputValue(), '65')
    await go('/object/opportunity/' + deal.id)
    const map = await open('Buying decision map')
    await map.getByText('All three roles confirmed', { exact: true }).waitFor()
    const relationships = [
      ['Procurement contact', 'Jess Buyer', 'technical', 'Li Tech', tech.id],
      ['Technical reviewer', 'Li Tech', 'budget', 'Aya Finance', approver.id],
    ]
    for (const [role, from, toRole, to, id] of relationships) {
      assert.equal(await map.getByRole('combobox', named(role + ' refers to')).inputValue(), toRole)
      const edge = map.getByRole('listitem').filter({ hasText:from }).filter({ hasText:to })
      assert.equal(await edge.getByRole('link', named(to)).getAttribute('href'), '/object/person/' + id)
    }
    await go('/object/company/' + account.id)
    const renewal = await open('Customer renewal')
    await renewal.getByRole('link', named('Open follow-up task')).waitFor()
    assert.equal(await renewal.getByLabel('Renewal date', { exact: true }).inputValue(), due)
    await renewal.getByLabel('Next renewal date', { exact: true }).fill(next)
    await renewal.getByRole('button', named('Complete renewal')).click()
    await renewal.getByText(next, { exact: true }).waitFor()
    const { tasks } = await api('query($id:ID!){tasks(filter:{id:{eq:$id}}){edges{node{id status}}}}', { id: taskId })
    assert.deepEqual(tasks.edges.map(e => e.node.status), ['DONE'])
    await go('/objects/companies')
    const queue = await open('Renewals due within 30 days')
    await queue.getByText('No renewals due', { exact: true }).waitFor()
    assert.equal(await queue.getByRole('link', named('Orchid Marine')).count(), 0)
  })
}))
