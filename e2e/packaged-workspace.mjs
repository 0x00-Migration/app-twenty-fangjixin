import { execFile, spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdtemp, open, readFile, rm, writeFile } from 'node:fs/promises'
import { connect, createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { chromium } from 'playwright-core'

// Run each case on its own installation data, bundled services and browser profile.
export async function withWorkspace(scenario) {
  const backend = resolve(process.env.TWENTY_PACKAGE_DIR || process.argv[2] || '.acde', 'backend')
  const startTimeout = Number(process.env.TWENTY_TEST_START_TIMEOUT_MS || 240000)
  if (!Number.isSafeInteger(startTimeout) || startTimeout <= 0) throw Error('Invalid TWENTY_TEST_START_TIMEOUT_MS')
  const directory = await mkdtemp(join(tmpdir(), 'tw-ui-'))
  const sockets = join(directory, 'sockets')
  const log = await open(join(directory, 'backend.log'), 'w')
  // Chromium reaches the same private socket that Dopame uses to serve the app.
  const bridge = createServer(browser => {
    const app = connect(join(sockets, '3000.sock'))
    app.on('error', () => browser.destroy())
    browser.on('error', () => app.destroy())
    browser.on('close', () => app.destroy())
    browser.pipe(app).pipe(browser)
  })
  let origin
  let child
  let exited
  let startLogOffset
  let browser
  const firstPaintStatuses = new WeakMap()
  let passed = false
  let stopping = false
  let rejectBackend
  const backendFailure = new Promise((_, reject) => { rejectBackend = reject })

  async function start() {
    stopping = false
    startLogOffset = (await log.stat()).size
    child = spawn(process.env.BUN_EXECUTABLE || 'bun', [
      '--preload', join(backend, 'acde-listen.js'), join(backend, 'server.js'),
    ], {
      env: { ...process.env, ACDE_APP_DATA: join(directory, 'data'), ACDE_APP_SOCKETS: sockets,
        PORT: '3000', TWENTY_PUBLIC_ORIGIN: origin },
      stdio: ['ignore', log.fd, log.fd],
    })
    exited = once(child, 'exit')
    exited.then(([code, signal]) => {
      if (!stopping) rejectBackend(Error('Twenty exited unexpectedly: ' + (signal || code)))
    }, rejectBackend)
    const deadline = Date.now() + startTimeout
    while (Date.now() < deadline) {
      if (child.exitCode !== null || child.signalCode) throw Error('Twenty exited during startup')
      try {
        const health = await fetch(origin + '/healthz', { signal: AbortSignal.timeout(2000) })
        if (health.ok) { await health.text(); return }
        await health.body?.cancel()
      } catch {}
      await delay(500)
    }
    throw Error('Twenty did not become ready within ' + startTimeout + ' ms')
  }

  async function stop() {
    if (!child) return
    stopping = true
    if (child.exitCode === null && !child.signalCode) child.kill('SIGTERM')
    await exited
    child = undefined
  }

  const email = 'rancher-' + randomUUID() + '@example.test'
  const password = 'T1!' + randomUUID()

  async function openSession(loginEmail = email, loginPassword = password) {
    browser ||= await chromium.launch({ executablePath: process.env.CHROME_BIN || undefined })
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
    const page = await context.newPage()
    page.setDefaultTimeout(60000)
    page.on('request', request => {
      if (new URL(request.url()).hostname === 'favicon.twenty.com') {
        rejectBackend(Error('Opening CRM records requested an external company favicon'))
      }
    })
    page.on('response', response => {
      if (new URL(response.url()).pathname === '/healthz' && response.request().headers()['x-twenty-first-view'] === 'painted') {
        firstPaintStatuses.set(page, response.status())
      }
    })
    page.on('crash', () => rejectBackend(Error('Chromium renderer crashed')))
    page.on('pageerror', error => rejectBackend(Error('Unhandled browser exception: ' + error.message)))
    page.on('dialog', async dialog => {
      if (dialog.type() !== 'beforeunload') rejectBackend(Error('Unexpected browser dialog: ' + dialog.message()))
      await dialog.dismiss().catch(() => {})
    })
    await page.goto(origin, { timeout: startTimeout })
    await page.getByRole('button', { name: 'Continue With Email', exact: true }).click({ timeout: startTimeout })
    for (const [placeholder, value] of [['Email', loginEmail], ['Password', loginPassword]]) {
      const field = page.getByPlaceholder(placeholder, { exact: true })
      await field.fill(value)
      await field.press('Enter')
    }
    return page
  }

  async function onboard(page, workspaceName) {
    const press = name => page.getByRole('button', { name, exact: true }).click()
    await page.getByPlaceholder('Apple').fill(workspaceName)
    await press('Continue')
    // Activating a new workspace creates its schema before the profile form appears.
    await page.getByPlaceholder('Tim').fill('Harbor', { timeout: startTimeout })
    await page.getByPlaceholder('Cook').fill('Tester')
    await press('Continue')
    const skip = page.getByText('Continue without sync', { exact: true })
    await skip.or(page.getByRole('button', { name: 'Finish', exact: true })).first().waitFor()
    if (await skip.isVisible()) await skip.click()
    await press('Finish')
    await page.getByText(workspaceName, { exact: true }).waitFor({ timeout: startTimeout })
  }

  async function runScenario() {
    await start()
    const page = await openSession()
    await onboard(page, 'Harbor Workspace')
    async function createAnotherWorkspace() {
      const second = await openSession('rancher-' + randomUUID() + '@example.test', 'T1!' + randomUUID())
      await onboard(second, 'Seaward Workspace')
      return second
    }
    async function restartAndLogin() {
      await browser.close()
      browser = undefined
      await stop()
      await start()
      const reopened = await openSession()
      // The signed-out welcome screen previews the navigation links too. Wait for
      // this account's workspace before a deep link can interrupt authentication.
      await reopened.getByText('Harbor Workspace', { exact: true }).waitFor({ timeout: startTimeout })
      return reopened
    }
    async function verifyOptionalDrivers() {
      const digest = (await readFile(join(backend, 'runtime/twenty.sha256'), 'utf8')).trim()
      const server = join(directory, 'data/runtime', digest, 'packages/twenty-server')
      const probe = fileURLToPath(new URL('./verify-optional-drivers.mjs', import.meta.url))
      await promisify(execFile)(process.env.BUN_EXECUTABLE || 'bun', [probe, server, directory], {
        env: { ...process.env, PG_DATABASE_URL: 'postgres://twenty@localhost/postgres',
          SERVER_URL: origin, FRONT_BASE_URL: origin, ACCESS_TOKEN_SECRET: 'test', REFRESH_TOKEN_SECRET: 'test' },
      })
    }
    const verifyFirstPaint = page => {
      if (firstPaintStatuses.get(page) !== 204) throw Error('The rendered record list did not notify the desktop supervisor')
    }
    async function verifyWorkspaceWarmup() {
      const output = (await readFile(join(directory, 'backend.log'))).subarray(startLogOffset).toString()
      if (!output.includes('[twenty] Workspace data source and schema document ready')) {
        throw Error('The restarted single-workspace installation did not prewarm its cached workspace')
      }
    }
    await scenario({ page, restartAndLogin, createAnotherWorkspace, verifyOptionalDrivers, verifyFirstPaint, verifyWorkspaceWarmup })
  }

  try {
    bridge.listen(0, '127.0.0.1')
    await once(bridge, 'listening')
    origin = 'http://127.0.0.1:' + bridge.address().port
    await Promise.race([runScenario(), backendFailure])
    passed = true
  } finally {
    try {
      if (!passed) {
        const page = browser?.contexts().flatMap(context => context.pages()).at(-1)
        if (page) await Promise.allSettled([
          page.screenshot({ path: join(directory, 'last-screen.png'), timeout: 20000 }),
          page.locator('body').innerText({ timeout: 10000 }).then(body =>
            writeFile(join(directory, 'last-page.txt'), new URL(page.url()).pathname + '\n' + body)),
        ])
      }
      await browser?.close()
    } finally {
      await stop()
      bridge.close()
      await log.close()
      if (passed) await rm(directory, { recursive: true, force: true })
      else console.error('Local acceptance diagnostics:', directory)
    }
  }
}
