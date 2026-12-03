import assert from 'node:assert/strict'
import { test } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { withWorkspace } from './packaged-workspace.mjs'

const imported = ['Harbor Import North', 'Harbor Import South']
const company = 'Rancher Harbor'
const person = 'Harbor Contact'
const opportunity = 'Harbor Renewal'

const named = name => ({ name, exact: true })
const recordRow = (page, record) => page.getByRole('row').filter({ hasText: record })
const fieldValue = page => page.locator('div:has(> [id^="label-"][id$="-harborTier"])')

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

async function moveCard(page) {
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

test('five CRM flows persist across a full restart', () => withWorkspace(async ({ page, restartAndLogin }) => {
  const nav = name => page.getByRole('link', named(name)).click()
  const click = name => page.getByText(name, { exact: true }).click()
  const press = name => page.getByRole('button', named(name)).click()
  await nav('Companies')
  await addNamed(page, company)
  await nav('People')
  await press('Add')
  const names = page.getByRole('textbox')
  await names.nth(0).fill('Harbor')
  await names.nth(1).fill('Contact')
  await names.nth(1).press('Enter')
  await relate(page, person, 'Company', company)
  await nav('Opportunities')
  await addNamed(page, opportunity)
  await relate(page, opportunity, 'Company', company)
  await relate(page, opportunity, 'Point of Contact', person)
  await nav('By Stage')
  await moveCard(page)
  await nav('Settings')
  await click('Data model')
  await click('Companies')
  await press('Add Field')
  await click('Text')
  await page.getByPlaceholder('Employees').fill('Harbor Tier')
  await press('Save')
  await page.getByRole('link', { name: /Harbor Tier.*Custom/ }).waitFor()
  await nav('Exit Settings')
  await page.getByRole('link', named('Opportunities')).waitFor()
  await nav('Companies')
  await click(company)
  await fieldValue(page).getByText('Empty', { exact: true }).click()
  const editor = page.getByRole('textbox').last()
  await editor.fill('Gold verified')
  await editor.press('Enter')
  await fieldValue(page).getByText('Gold verified', { exact: true }).waitFor()
  await nav('Companies')
  await recordRow(page, company).waitFor()
  const before = await page.locator('tbody tr').count()
  await click('Options')
  await click('Import')
  await page.locator('input[type=file]').setInputFiles(fileURLToPath(new URL('./fixtures/companies.csv', import.meta.url)))
  await click('Select column...')
  await page.getByPlaceholder('Search', { exact: true }).fill('Name')
  await page.getByText('Name', { exact: true }).last().click()
  await press('Next Step')
  for (const name of imported) await page.getByText(name, { exact: true }).waitFor()
  await press('Confirm')
  for (const name of imported) await recordRow(page, name).waitFor()
  assert.equal(await page.locator('tbody tr').count(), before + imported.length)

  const fresh = await restartAndLogin()
  await fresh.getByText('Harbor Workspace', { exact: true }).waitFor()
  await fresh.getByRole('link', named('Companies')).click()
  for (const name of imported) {
    await recordRow(fresh, name).waitFor()
    assert.equal(await recordRow(fresh, name).count(), 1)
  }
  await fresh.getByText(company, { exact: true }).click()
  await fieldValue(fresh).getByText('Gold verified', { exact: true }).waitFor()
  await fresh.getByRole('link', named('People')).click()
  await recordRow(fresh, person).getByText(company, { exact: true }).waitFor()
  await fresh.getByRole('link', named('Opportunities')).click()
  await fresh.getByRole('link', named('By Stage')).click()
  const savedCard = fresh.locator('[data-rfd-droppable-id]').nth(2).locator('[data-rfd-draggable-id]').filter({ hasText: opportunity })
  await savedCard.getByText(company, { exact: true }).waitFor()
  await savedCard.getByText(person, { exact: true }).waitFor()
}))

async function graphql(page, endpoint, query, variables = {}) {
  const cookie = (await page.context().cookies(page.url())).find(item => item.name === 'tokenPair')
  assert.ok(cookie, 'The new workspace has an authenticated session')
  const { accessToken } = JSON.parse(decodeURIComponent(cookie.value))
  const response = await page.request.post(new URL(endpoint, page.url()).href, {
    headers: { authorization: 'Bearer ' + accessToken.token },
    data: { query, variables },
  })
  assert.equal(response.status(), 200)
  const { data, errors } = await response.json()
  assert.equal(errors, undefined, errors?.map(error => error.message).join('\n'))
  return data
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
