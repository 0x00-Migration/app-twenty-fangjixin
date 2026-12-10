import assert from 'node:assert/strict'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { join } from 'node:path'

import cache from './verify-schema-cache.cjs'
import auth from './verify-request-auth.cjs'

const [server, directory] = process.argv.slice(2)
const load = createRequire(join(server, 'package.json'))
const modules = './dist/src/modules/'
const { GmailClientProvider } = load(modules + 'messaging/message-import-manager/drivers/gmail/providers/gmail-client.provider')
const { GoogleCalendarClientProvider } = load(modules + 'calendar/calendar-event-import-manager/drivers/google-calendar/providers/google-calendar.provider')
const { GoogleEmailAliasManagerService } = load(modules + 'connected-account/email-alias-manager/drivers/google/google-email-alias-manager.service')
const { GoogleOAuth2ClientManagerService } = load(modules + 'connected-account/oauth2-client-manager/drivers/google/google-oauth2-client-manager.service')
const { compileTypescript } = load('./dist/src/engine/core-modules/serverless/drivers/utils/compile-typescript')
const loaded = Object.keys(load.cache)
assert.equal(loaded.some(id => id.includes('/node_modules/googleapis/')), false, 'Opening the CRM eagerly loaded Google APIs')
assert.equal(loaded.includes(load.resolve('typescript')), false, 'Opening the CRM eagerly loaded the TypeScript compiler')

const oauth = await new GoogleOAuth2ClientManagerService({ get: () => 'test' }).getOAuth2Client('test-token')
assert.equal(oauth.credentials.refresh_token, 'test-token')
oauth.request = async () => ({ data: { emailAddresses: [
  { value: 'owner@example.test', metadata: { primary: true } }, { value: 'alias@example.test' },
] } })
const manager = { getOAuth2Client: async () => oauth }
assert.equal(typeof (await new GmailClientProvider(manager).getGmailClient({})).users.messages.list, 'function')
assert.equal(typeof (await new GoogleCalendarClientProvider(manager).getGoogleCalendarClient({})).events.list, 'function')
assert.deepEqual(await new GoogleEmailAliasManagerService(manager).getHandleAliases({}), ['alias@example.test'])
await mkdir(join(directory, 'src'))
await writeFile(join(directory, 'src/index.ts'), 'export const count: number = 3')
compileTypescript(directory)
assert.match(await readFile(join(directory, 'dist/src/index.js'), 'utf8'), /exports\.count = 3/)

await cache.verifySchemaCache(server)
await auth.verifyRequestAuth(server)
