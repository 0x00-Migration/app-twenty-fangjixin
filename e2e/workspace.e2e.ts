import { expect, test } from 'acdev/test'
import { randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'

const startupTimeout = Number(process.env.TWENTY_TEST_START_TIMEOUT_MS || 360000)

test('registers a workspace and manages CRM records in the Dopame window', { timeout: Math.max(900000, 2 * startupTimeout) }, async ({ app, acde }) => {
  const window = app!
  const button = (name: string) => window.getByRole('button', { name, exact: true })
  const link = (name: string) => window.getByRole('link', { name, exact: true })
  const text = (value: string) => window.getByText(value, { exact: true })
  const chip = (name: string) => window.getByTestId('chip').filter({ hasText: name }).first()
  const input = (name: string) => window.getByPlaceholder(name, { exact: true })
  const email = 'rancher-' + randomUUID() + '@example.test'
  const password = 'T1!' + randomUUID()
  const visible = (locator: ReturnType<typeof text>) => expect(locator).toBeVisible({ timeout: 90000 })

  async function activate(control: ReturnType<typeof text>) {
    await visible(control)
    await control.evaluate(element => (element as HTMLElement).click())
  }

  // The semantic tree folds the avatar's initial and its label into a single name.
  // Choose the visible UI label itself when navigating menus that also include an avatar.
  async function clickLabel(label: string) {
    await expect.poll(() => window.locator('body').evaluate((body, value) => {
      const matches = Array.from(body.querySelectorAll<HTMLElement>('*')).filter(element =>
        element.getClientRects().length && element.textContent?.trim() === value &&
        !Array.from(element.children).some(child => child.textContent?.trim() === value),
      )
      if (!matches.length) return false
      matches[matches.length - 1].click()
      return true
    }, label), { timeout: 30000 }).toBe(true)
  }

  const signIn = button('Continue With Email')
  await expect.poll(async () => {
    try {
      if (await signIn.isVisible()) return true
    } catch (error) {
      // A cold load can outlast the native driver's 30-second snapshot request.
      if (!(error instanceof Error) || !error.message.includes('did not answer "snapshot"')) throw error
    }
    await delay(1500)
    return false
  }, { timeout: startupTimeout, message: 'Twenty login appears after a cold start' }).toBe(true)
  // The headless runner offers a virtual desktop. A visible device window
  // uses the dimensions its compositor actually provides.
  if (process.env.ACDEV_TEST_HEADLESS !== '0') {
    await window.resize(1440, 1000, { timeout: 60000 })
  }
  await activate(signIn)
  await visible(input('Email'))
  await input('Email').fill(email)
  await input('Email').press('Enter')
  await visible(input('Password'))
  await input('Password').fill(password)
  await input('Password').press('Enter')
  await visible(input('Apple'))
  await input('Apple').fill('Harbor Workspace')
  await activate(button('Continue'))
  await expect(input('Tim')).toBeVisible({ timeout: startupTimeout })
  await input('Tim').fill('Harbor')
  await input('Cook').fill('Tester')
  await activate(button('Continue'))
  const skip = text('Continue without sync')
  await visible(skip.or(button('Finish')).first())
  if (await skip.isVisible()) await activate(skip)
  await visible(button('Finish'))
  try {
    await activate(button('Finish'))
  } catch (error) {
    // Finishing onboarding can replace the document while the driver is reporting the click.
    if (!String(error).includes('the page went away')) throw error
  }
  await visible(text('Harbor Workspace'))
  await expect(button('Finish')).toBeHidden({ timeout: 45000 })

  await activate(link('Companies'))
  // Virtualized rows appear after their headers on a cold desktop.
  await visible(window.getByRole('columnheader', { name: 'Name', exact: true }))
  await visible(window.locator('tbody [data-testid="chip"]').first())
  await activate(button('Add'))
  await visible(input('Name'))
  await input('Name').fill('Rancher Harbor')
  await input('Name').press('Enter')
  await visible(chip('Rancher Harbor'))

  await activate(link('People'))
  await activate(button('Add'))
  const boxes = window.getByRole('textbox')
  await visible(boxes.nth(1))
  await boxes.nth(0).fill('Harbor')
  await boxes.nth(1).fill('Contact')
  await boxes.nth(1).press('Enter')
  async function setRelation(record: string, column: string, value: string) {
    const row = window.getByRole('row').filter({ hasText: record })
    const index = await window.getByRole('columnheader', { name: column, exact: true }).evaluate(
      el => (el as HTMLTableCellElement).cellIndex,
    )
    await activate(row.locator('td').nth(index).locator('div').first())
    await visible(input('Search'))
    await input('Search').fill(value)
    await clickLabel(value)
    await expect(row).toContainText(value, { timeout: 30000 })
  }
  await setRelation('Harbor Contact', 'Company', 'Rancher Harbor')
  await activate(link('Opportunities'))
  await activate(button('Add'))
  await visible(input('Name'))
  await input('Name').fill('Harbor Renewal')
  await input('Name').press('Enter')
  await setRelation('Harbor Renewal', 'Company', 'Rancher Harbor')
  await setRelation('Harbor Renewal', 'Point of Contact', 'Harbor Contact')
  await activate(link('By Stage'))
  const target = window.locator('[data-rfd-droppable-id]').nth(2)
  const card = window.locator('[data-rfd-drag-handle-draggable-id]').filter({ hasText: 'Harbor Renewal' }).first()
  await visible(card)
  const from = await card.evaluate(el => {
    const rect = el.getBoundingClientRect()
    return { x: rect.left + rect.width / 2, y: rect.top + 17, offset: rect.height / 2 - 17 }
  })
  const to = await target.evaluate(el => {
    const rect = el.getBoundingClientRect()
    const top = Math.max(0, rect.top)
    const bottom = Math.min(el.ownerDocument.documentElement.clientHeight, rect.bottom)
    return { x: rect.left + rect.width / 2, y: (top + bottom) / 2, id: el.getAttribute('data-rfd-droppable-id') }
  })
  const announcements = window.locator('[id^="rfd-announcement-"]')
  await window.mouse.move(from.x, from.y)
  await window.mouse.down()
  try {
    await window.mouse.move(from.x + 12, from.y, { steps: 5 })
    await expect(announcements.filter({ hasText: 'You have lifted an item' })).toHaveCount(1, { timeout: 30000 })
    // DnD selects the receiving column by the dragged card's center.
    await window.mouse.move(to.x, to.y - from.offset, { steps: 42 })
    // The accessibility snapshot truncates announcements containing two UUIDs.
    await expect.poll(() => target.evaluate((element, id) =>
      Array.from(element.ownerDocument.querySelectorAll('[id^="rfd-announcement-"]')).some(region =>
        region.textContent?.replace(/\s+/g, ' ').includes('to list ' + id),
      ), to.id), { timeout: 30000 }).toBe(true)
  } finally {
    await window.mouse.up()
  }
  const meetingCard = target.getByRole('button', { name: /Harbor Renewal/ })
  await visible(meetingCard)

  await activate(link('Settings'))
  await clickLabel('Data model')
  await clickLabel('Companies')
  await activate(button('Add Field'))
  await clickLabel('Text')
  await input('Employees').fill('Harbor Tier')
  await activate(button('Save'))
  await visible(window.getByRole('link', { name: /Harbor Tier.*Custom/ }))
  await activate(link('Exit Settings'))
  await visible(link('Opportunities'))
  await activate(link('Companies'))
  await activate(chip('Rancher Harbor'))
  const property = window.locator('div:has(> [id^="label-"][id$="-harborTier"])')
  await activate(property.getByText('Empty', { exact: true }))
  const value = window.getByRole('textbox').last()
  await value.fill('Gold verified')
  await value.press('Enter')
  await visible(property.getByText('Gold verified', { exact: true }))

  await activate(link('Companies'))
  await clickLabel('Options')
  await clickLabel('Import')
  await acde.chooseFiles([fileURLToPath(new URL('./fixtures/companies.csv', import.meta.url))])
  await activate(button('Select file'))
  await clickLabel('Select column...')
  await input('Search').fill('Name')
  await clickLabel('Name')
  await activate(button('Next Step'))
  await visible(text('Harbor Import North'))
  await visible(text('Harbor Import South'))
  await activate(button('Confirm'))
  for (const name of ['Harbor Import North', 'Harbor Import South']) {
    await visible(window.getByRole('row').filter({ hasText: name }))
  }
  await activate(link('Opportunities'))
  await activate(link('By Stage'))
  await visible(meetingCard)
  await activate(link('Companies'))
  await activate(chip('Rancher Harbor'))
  await visible(property.getByText('Gold verified', { exact: true }))
})
