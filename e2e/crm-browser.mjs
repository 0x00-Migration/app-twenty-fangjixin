import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdtemp, open, rm } from 'node:fs/promises'
import { connect, createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'

// Use the released package and the SDK's real socket preload. Only the test browser
// needs a loopback bridge. Users open the app through the Dopame runtime.
const backend = resolve(process.argv[2] || '.acde', 'backend')
const directory = await mkdtemp(join(tmpdir(), 'tw-ui-'))
const sockets = join(directory, 'sockets')
const log = await open(join(directory, 'backend.log'), 'w')
const bridge = createServer(browser => {
  const app = connect(join(sockets, '3000.sock'))
  app.on('error', () => browser.destroy())
  browser.on('error', () => app.destroy())
  browser.on('close', () => app.destroy())
  browser.pipe(app).pipe(browser)
})
bridge.listen(0, '127.0.0.1')
await once(bridge, 'listening')
const origin = 'http://127.0.0.1:' + bridge.address().port
let child
let exited
let browser
let passed = false

async function start() {
  child = spawn(process.env.BUN_EXECUTABLE || 'bun', [
    '--preload', join(backend, 'acde-listen.js'), join(backend, 'server.js'),
  ], {
    env: { ...process.env, ACDE_APP_DATA: join(directory, 'data'), ACDE_APP_SOCKETS: sockets,
      PORT: '3000', TWENTY_PUBLIC_ORIGIN: origin },
    stdio: ['ignore', log.fd, log.fd],
  })
  exited = once(child, 'exit')
  const deadline = Date.now() + 240000
  while (Date.now() < deadline) {
    if (child.exitCode !== null || child.signalCode) throw Error('Twenty exited during startup')
    try {
      const health = await fetch(origin + '/healthz', { signal: AbortSignal.timeout(2000) })
      if (health.ok) { await health.text(); return }
      await health.body?.cancel()
    } catch {}
    await delay(500)
  }
  throw Error('Twenty did not become ready')
}

async function stop() {
  if (!child) return
  if (child.exitCode === null && !child.signalCode) child.kill('SIGTERM')
  await exited
  child = undefined
}

const email = 'rancher-' + randomUUID() + '@example.test'
const password = 'T1!' + randomUUID()
const imported = ['Harbor Import North', 'Harbor Import South']
const company = 'Rancher Harbor'
const person = 'Harbor Contact'
const opportunity = 'Harbor Renewal'

async function openSession() {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
  const page = await context.newPage()
  page.setDefaultTimeout(60000)
  await page.goto(origin)
  await page.getByRole('button', { name: 'Continue With Email', exact: true }).click()
  for (const [placeholder, value] of [['Email', email], ['Password', password]]) {
    const field = page.getByPlaceholder(placeholder, { exact: true })
    await field.fill(value)
    await field.press('Enter')
  }
  return page
}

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

try {
  await start()
  browser = await chromium.launch({ executablePath: process.env.CHROME_BIN || undefined })
  const page = await openSession()
  const nav = name => page.getByRole('link', named(name)).click()
  const click = name => page.getByText(name, { exact: true }).click()
  const press = name => page.getByRole('button', named(name)).click()
  await page.getByPlaceholder('Apple').fill('Harbor Workspace')
  await press('Continue')
  await page.getByPlaceholder('Tim').fill('Harbor', { timeout: 180000 })
  await page.getByPlaceholder('Cook').fill('Tester')
  await press('Continue')
  const skip = page.getByText('Continue without sync', { exact: true })
  await skip.or(page.getByRole('button', named('Finish'))).first().waitFor()
  if (await skip.isVisible()) await skip.click()
  await press('Finish')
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

  await page.context().close()
  await stop()
  await start()
  const fresh = await openSession()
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
  passed = true
  console.log('Five CRM flows passed. CSV rows increased by two and survived a full restart and fresh login.')
} catch (error) {
  const page = browser?.contexts().at(-1)?.pages().at(-1)
  if (page && !page.isClosed()) {
    console.error('Last page:', page.url(), (await page.locator('body').innerText()).slice(-1600))
  }
  throw error
} finally {
  await browser?.close()
  await stop()
  bridge.close()
  await log.close()
  if (passed) await rm(directory, { recursive: true, force: true })
  else console.error('Local acceptance diagnostics:', directory)
}
