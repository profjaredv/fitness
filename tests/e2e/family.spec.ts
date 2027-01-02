import { existsSync, readFileSync } from 'node:fs'
import pg from 'pg'
import { type BrowserContext, expect, type Page, test } from '@playwright/test'

const phone = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }

const outbox = () =>
  existsSync('.outbox.e2e.jsonl')
    ? readFileSync('.outbox.e2e.jsonl', 'utf8').trim().split('\n').map(l => JSON.parse(l) as { to: string; text: string })
    : []
const lastCode = (email: string) => outbox().filter(m => m.to === email).at(-1)?.text.match(/\d{6}/)?.[0]

async function askForCode(page: Page, email: string) {
  await page.goto('/sign-in')
  await page.getByLabel('Email address').fill(email)
  await page.getByRole('button', { name: 'Email me a code' }).click()
  await expect(page.getByText('a 6-digit code is on its way')).toBeVisible()
}

async function signIn(page: Page, email: string) {
  await askForCode(page, email)
  await expect.poll(() => lastCode(email)).toBeTruthy()
  await page.getByLabel('Code').fill(lastCode(email)!)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible()
}

test.describe.configure({ mode: 'serial' })

let adminContext: BrowserContext
let nadiaContext: BrowserContext
let admin: Page
let nadia: Page

test.beforeAll(async ({ browser }) => {
  adminContext = await browser.newContext(phone)
  nadiaContext = await browser.newContext(phone)
  admin = await adminContext.newPage()
  nadia = await nadiaContext.newPage()
})
test.afterAll(async () => {
  await adminContext?.close()
  await nadiaContext?.close()
})

test('every screen sends a signed-out visitor to sign in', async ({ page, request }) => {
  for (const path of ['/today', '/board', '/log', '/plan', '/plan/new', '/me', '/family', '/check-in', '/workouts/x', '/me/tonal', '/me/google', '/me/activities', '/me/goal', '/messages', '/messages/family']) {
    await page.goto(path)
    await expect(page, path).toHaveURL(/\/sign-in$/)
  }
  expect(await (await request.get('/api/auth/get-session')).json()).toBeNull()
  expect((await request.get('/api/messages/unread')).status()).toBe(401)
  // Google links to this page, so it has to open without signing in.
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('link', { name: 'Privacy' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Privacy' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
  await page.screenshot({ path: 'test-results/shots/privacy-390.png', fullPage: true })
  await page.goto('/sign-in')
  await page.screenshot({ path: 'test-results/shots/sign-in-390.png' })
})

test('an address that is not invited looks the same and gets no email', async ({ page, request }) => {
  await askForCode(page, 'stranger@example.com')
  await page.getByLabel('Code').fill('123456')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByText('That code did not work')).toBeVisible()

  const send = (email: string) =>
    request.post('/api/auth/email-otp/send-verification-otp', { data: { email, type: 'sign-in' } })
  const [known, unknown] = [await send('admin@example.com'), await send('stranger@example.com')]
  expect([unknown.status(), await unknown.text()]).toEqual([known.status(), await known.text()])
  const guess = (email: string) => request.post('/api/auth/sign-in/email-otp', { data: { email, otp: '000000' } })
  const [bad, stranger] = [await guess('admin@example.com'), await guess('stranger@example.com')]
  expect([stranger.status(), await stranger.text()]).toEqual([bad.status(), await bad.text()])
  expect(outbox().filter(m => m.to === 'stranger@example.com')).toHaveLength(0)
})

test('a code stops working after 3 wrong tries', async ({ request }) => {
  await request.post('/api/auth/email-otp/send-verification-otp', { data: { email: 'admin@example.com', type: 'sign-in' } })
  await expect.poll(() => lastCode('admin@example.com')).toBeTruthy()
  const code = lastCode('admin@example.com')!
  const wrong = code === '000000' ? '111111' : '000000'
  const enter = (otp: string) => request.post('/api/auth/sign-in/email-otp', { data: { email: 'admin@example.com', otp } })
  for (let i = 0; i < 3; i++) expect((await enter(wrong)).ok()).toBe(false)
  expect((await enter(code)).ok()).toBe(false)
})

test('the admin signs in and adds a person', async () => {
  await signIn(admin, 'admin@example.com')
  const cookie = (await adminContext.cookies()).find(c => c.name.includes('session_token'))!
  expect(cookie).toMatchObject({ httpOnly: true, secure: true, sameSite: 'Lax' })
  expect(cookie.expires - Date.now() / 1000).toBeGreaterThan(89 * 86400)

  await admin.goto('/me')
  await admin.getByRole('link', { name: 'Manage the family' }).click()
  await expect(admin.getByRole('heading', { level: 1, name: 'Family' })).toBeVisible()
  await admin.getByLabel('Name', { exact: true }).fill('Nadia')
  await admin.getByLabel('Email address, optional').fill('Nadia@Example.com')
  await admin.getByRole('button', { name: 'Add person' }).click()
  await expect(admin.getByRole('heading', { name: 'Nadia' })).toBeVisible()
})

test('an invite link lets someone join with their own address', async ({ browser }) => {
  await admin.getByRole('button', { name: 'Email the invite to Nadia' }).tap()
  await expect(admin.getByText('Invite sent.')).toBeVisible()
  expect(outbox().at(-1)).toMatchObject({ to: 'nadia@example.com' })
  expect(outbox().at(-1)!.text).toContain('/join#')

  await admin.getByLabel('Name', { exact: true }).fill('Omar')
  await admin.getByRole('button', { name: 'Add person' }).tap()
  await admin.getByRole('button', { name: 'Get an invite link for Omar' }).tap()
  const url = await admin.getByRole('textbox', { name: 'Invite link for Omar' }).inputValue()
  await admin.screenshot({ path: 'test-results/shots/family-390.png', fullPage: true })
  // The admin opening the link by mistake must not use it up.
  const own = await adminContext.newPage()
  await own.goto(url)
  await expect(own.getByText('This link is for someone else')).toBeVisible()
  await own.close()

  const context = await browser.newContext(phone)
  const omar = await context.newPage()
  const requested: string[] = []
  omar.on('request', r => requested.push(r.url()))
  await omar.goto(url)
  await expect(omar.getByRole('heading', { name: 'Hi Omar!' })).toBeVisible()
  await omar.screenshot({ path: 'test-results/shots/join-390.png' })
  await omar.getByLabel('Email address').fill('admin@example.com')
  await omar.getByRole('button', { name: 'Email me a code' }).tap()
  await expect(omar.getByText('already on the board')).toBeVisible()
  await omar.getByLabel('Email address').fill('omar@example.com')
  await omar.getByRole('button', { name: 'Email me a code' }).tap()
  await expect.poll(() => lastCode('omar@example.com')).toBeTruthy()
  await omar.getByLabel('Code').fill(lastCode('omar@example.com')!)
  await omar.getByRole('button', { name: 'Sign in' }).tap()
  await expect(omar.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible()
  // The token stays in the browser and in one request body.
  expect(requested.filter(r => new URL(r).pathname.includes(url.split('#')[1]!) || new URL(r).search.includes(url.split('#')[1]!))).toEqual([])
  expect((await omar.goto('/family'))!.status()).toBe(404)
  await context.close()

  const late = await browser.newContext(phone)
  const visitor = await late.newPage()
  await visitor.goto(url)
  await expect(visitor.getByText('expired or was already used')).toBeVisible()
  await late.close()
  const elsewhere = await admin.request.post('/api/invite', { data: { token: 'x' }, headers: { Origin: 'https://evil.example' } })
  expect(elsewhere.status()).toBe(403)
})

test('a member signs in, makes a plan, and cannot open the admin screen', async () => {
  await signIn(nadia, 'nadia@example.com')
  expect((await nadia.goto('/family'))!.status()).toBe(404)

  await nadia.goto('/today')
  await nadia.getByRole('link', { name: 'Make a plan' }).click()
  await nadia.getByLabel('Plan name').fill('Half Marathon')
  for (const day of ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']) {
    await nadia.getByRole('checkbox', { name: day }).check({ force: true })
    // Every day, so that the test works whichever day it runs on.
    await nadia.getByRole('textbox', { name: day }).fill('Hill repeats')
  }
  await nadia.getByRole('button', { name: 'Create plan' }).click()
  await expect(nadia).toHaveURL(/\/plan$/)
  await expect(nadia.getByText('(today)')).toBeVisible()
})

test('logging takes 4 taps or fewer and counts toward the plan', async () => {
  await nadia.goto('/today')
  await nadia.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Log' }).tap()
  await expect(nadia.getByRole('button', { name: 'Save workout' })).toBeInViewport({ ratio: 1 })
  await nadia.getByText('Run', { exact: true }).tap()
  await nadia.getByText('6', { exact: true }).tap()
  await nadia.getByRole('button', { name: 'Save workout' }).tap()
  await expect(nadia.getByRole('status')).toContainText('It counts toward')
  await nadia.waitForTimeout(700)
  await nadia.screenshot({ path: 'test-results/shots/done-390.png' })

  // The next log starts from the last one, so the type is already chosen.
  await nadia.goto('/log')
  await expect(nadia.getByRole('radio', { name: 'Run' })).toBeChecked()
})

test('the board ranks people and hides private details', async () => {
  await nadia.goto('/board')
  await nadia.getByRole('button', { name: /^Nadia/ }).tap()
  await expect(nadia.getByText('30 min, effort 6').filter({ visible: true })).toBeVisible()

  await admin.goto('/board')
  await expect(admin.getByRole('region', { name: 'Pounds lifted' })).toBeVisible()
  await admin.getByRole('button', { name: /^Nadia/ }).tap()
  await expect(admin.getByText('Nadia keeps workout details private.').filter({ visible: true })).toBeVisible()
  expect(await admin.content()).not.toContain('30 min')
  await expect(admin.getByText('Not ranked').first()).toBeVisible()
})

test('someone else confirms a typed workout and sends encouragement', async () => {
  await expect(admin.getByText('Hill repeats').filter({ visible: true }).first()).toBeVisible()
  await admin.getByRole('button', { name: /^Confirm .*a self-reported workout/ }).filter({ visible: true }).tap()
  await expect(admin.getByText('You confirmed this.').filter({ visible: true })).toBeVisible()
  await admin.getByRole('button', { name: 'You’ve got this!' }).filter({ visible: true }).tap()
  await expect(admin.getByText('Sent.').filter({ visible: true })).toBeVisible()
  await admin.screenshot({ path: 'test-results/shots/support-390.png' })
  await nadia.goto('/today')
  await expect(nadia.getByText('Admin: You’ve got this!')).toBeVisible()
  await expect(nadia.getByText('Verified').first()).toBeVisible()
})

test('two people write to each other, and new messages show up by themselves', async () => {
  const inbox = nadia.getByRole('link', { name: 'Messages, 1 new' })
  await expect(inbox).toBeVisible()
  await inbox.tap()
  await nadia.getByRole('link', { name: /Admin.*You’ve got this!/ }).tap()
  await expect(nadia.getByRole('heading', { level: 1, name: 'Admin' })).toBeVisible()
  await expect(nadia.getByRole('link', { name: 'Messages', exact: true })).toBeVisible()
  await nadia.getByLabel('Message Admin').fill('Thanks! Your turn.')
  await expect(nadia.getByRole('button', { name: 'Send', exact: true })).toBeInViewport({ ratio: 1 })
  await nadia.getByRole('button', { name: 'Send', exact: true }).tap()
  const talk = nadia.getByRole('region', { name: 'Conversation' })
  await expect(talk.getByText('Thanks! Your turn.')).toBeVisible()
  await expect(nadia.getByLabel('Message Admin')).toHaveValue('')

  await admin.goto('/today')
  await admin.getByRole('link', { name: /Nadia:.*Your turn/ }).tap()
  const theirs = admin.getByRole('region', { name: 'Conversation' })
  await expect(theirs.getByText('Thanks! Your turn.')).toBeVisible()
  await admin.getByRole('button', { name: 'Nice work!' }).tap()
  await expect(theirs.getByText('Nice work!')).toBeVisible()
  await admin.getByRole('button', { name: 'Nice work!' }).tap()
  await expect(admin.getByText('You already sent that one today.')).toBeVisible()
  // Nadia's phone is still open on the conversation.
  await expect(talk.getByText('Nice work!')).toBeVisible({ timeout: 9000 })
  await nadia.screenshot({ path: 'test-results/shots/thread-390.png' })

  await talk.getByText('Thanks! Your turn.').tap()
  nadia.once('dialog', d => d.accept())
  await talk.getByRole('button', { name: 'Delete message' }).filter({ visible: true }).tap()
  await expect(talk.getByText('Thanks! Your turn.')).toHaveCount(0)

  await nadia.goto('/messages/family')
  await nadia.getByRole('button', { name: 'Who’s working out today?' }).tap()
  await expect(nadia.getByRole('region', { name: 'Conversation' }).getByText('Who’s working out today?')).toBeVisible()
  await admin.goto('/messages/family')
  await admin.getByLabel('Message everyone').fill('Me, after dinner. Anyone want to join for a long walk around the lake?')
  await admin.getByRole('button', { name: 'Send', exact: true }).tap()
  await expect(admin.getByRole('region', { name: 'Conversation' }).getByText('Me, after dinner.')).toBeVisible()
  await nadia.goto('/messages')
  await expect(nadia.getByRole('link', { name: /Everyone/ })).toBeVisible()
  // A long conversation opens at the newest message, with the button in reach.
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL })
  await db.connect()
  await db.query(`insert into messages (from_member_id, body, created_at)
    select m.id, 'Message number ' || n, now() - (41 - n) * interval '1 second' from members m, generate_series(1, 40) n where display_name = 'Omar'`)
  await db.end()
  await nadia.getByRole('link', { name: /Everyone/ }).tap()
  await expect(nadia.getByText('Message number 40', { exact: true })).toBeInViewport({ ratio: 1 })
  await expect(nadia.getByRole('button', { name: 'Send', exact: true })).toBeInViewport({ ratio: 1 })
  await nadia.screenshot({ path: 'test-results/shots/long-thread-390.png' })
  await nadia.goto('/messages/not-a-person')
  await expect(nadia.getByRole('region', { name: 'Conversation' })).toHaveCount(0)
})

test('notifications can be turned on, arrive, and open the conversation', async () => {
  const notices = () =>
    existsSync('.push.e2e.jsonl') ? readFileSync('.push.e2e.jsonl', 'utf8').trim().split('\n').map(l => JSON.parse(l) as Record<string, string>) : []
  await nadiaContext.grantPermissions(['notifications'], { origin: 'http://localhost:3100' })
  // Tests never contact a real notification service, so the browser's own subscription is invented.
  await nadia.addInitScript(() => {
    const fake = {
      endpoint: 'https://fcm.googleapis.com/fcm/send/invented',
      toJSON: () => ({ endpoint: fake.endpoint, keys: { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) } }),
      unsubscribe: async () => (sessionStorage.removeItem('fake-push'), true),
    }
    PushManager.prototype.subscribe = async () => (sessionStorage.setItem('fake-push', 'on'), fake as unknown as PushSubscription)
    PushManager.prototype.getSubscription = async () => (sessionStorage.getItem('fake-push') ? (fake as unknown as PushSubscription) : null)
    Notification.requestPermission = async () => 'granted'
    Object.defineProperty(Notification, 'permission', { get: () => 'granted' })
  })
  await nadia.goto('/today')
  await nadia.screenshot({ path: 'test-results/shots/push-prompt-390.png', fullPage: true })
  await nadia.getByRole('button', { name: 'Turn on notifications' }).tap()
  await expect(nadia.getByText('On for this device.')).toBeVisible()
  await expect.poll(() => notices().at(-1)?.title).toBe('Notifications are on')

  await admin.goto('/messages')
  await admin.getByRole('link', { name: /^Nadia/ }).tap()
  await admin.getByRole('button', { name: 'Need a hand?' }).tap()
  await expect.poll(() => notices().at(-1)?.body).toBe('Need a hand?')
  const notice = notices().at(-1)!
  expect(notice.title).toBe('Admin')

  // The background worker shows what the server sent.
  const cdp = await nadiaContext.newCDPSession(nadia)
  let registrationId = ''
  cdp.on('ServiceWorker.workerRegistrationUpdated', e => (registrationId = e.registrations[0]?.registrationId ?? registrationId))
  await cdp.send('ServiceWorker.enable')
  await expect.poll(() => registrationId).toBeTruthy()
  await nadia.evaluate(async () => void (await navigator.serviceWorker.ready))
  const shown = () =>
    nadia.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map(n => [n.title, n.body, (n.data as { url: string }).url]))
  // Chrome's test command sometimes drops a push, so send it again. The tag keeps it to one notification.
  await expect(async () => {
    await cdp.send('ServiceWorker.deliverPushMessage', { origin: 'http://localhost:3100', registrationId, data: JSON.stringify(notice) })
    await expect.poll(shown, { timeout: 2_000 }).toEqual([['Admin', 'Need a hand?', notice.url]])
  }).toPass({ timeout: 10_000 })
  // Reading the conversation takes the notification away.
  await nadia.goto(notice.url!)
  await expect(nadia.getByRole('region', { name: 'Conversation' }).getByText('Need a hand?')).toBeVisible()
  await expect.poll(shown).toEqual([])

  await nadia.goto('/me')
  await nadia.getByRole('button', { name: 'Turn off on this device' }).tap()
  await expect(nadia.getByRole('button', { name: 'Turn on notifications' })).toBeVisible()
  const before = notices().length
  await admin.getByRole('button', { name: 'Want to work out together?' }).tap()
  await expect(admin.getByRole('region', { name: 'Conversation' }).getByText('Want to work out together?')).toBeVisible()
  await nadia.waitForTimeout(500)
  expect(notices()).toHaveLength(before)
})

test('Google Health opens Google\'s own screen and refuses an answer nobody asked for', async ({ request }) => {
  const url = 'http://localhost:3100'
  const elsewhere = await nadiaContext.request.post('/api/google/connect', { headers: { Origin: 'https://evil.example' }, maxRedirects: 0 })
  expect(elsewhere.status()).toBe(403)
  const outsider = await request.post('/api/google/connect', { headers: { Origin: url }, maxRedirects: 0 })
  expect(outsider.headers().location).toBe(`${url}/sign-in`)

  // Stops the redirect here, so that tests never contact Google.
  let asked = ''
  await nadia.route('**/api/google/connect', async route => {
    const response = await route.fetch({ maxRedirects: 0 })
    asked = response.headers().location ?? ''
    const { 'set-cookie': cookie = '' } = response.headers()
    await route.fulfill({ status: 200, contentType: 'text/html', headers: { 'set-cookie': cookie }, body: 'Google' })
  })
  await nadia.goto('/me')
  await nadia.getByRole('link', { name: 'Connect Google Health' }).tap()
  await nadia.getByRole('button', { name: 'Connect Google Health' }).tap()
  await expect.poll(() => asked).toContain('https://accounts.google.com/')
  expect(asked).toContain('googlehealth.activity_and_fitness.readonly')
  const state = new URL(asked).searchParams.get('state')
  await nadia.goto(`/api/google/callback?state=${state}&error=access_denied`)
  await expect(nadia.getByText('the permission was not given')).toBeVisible()
  await nadia.goto(`/api/google/callback?state=${state}&code=stolen`)
  await expect(nadia.getByText('Try connecting again')).toBeVisible()
})

test('the admin can start counting only verified workouts', async () => {
  await admin.goto('/family')
  await admin.getByRole('button', { name: /^Start on Monday/ }).tap()
  await expect(admin.getByText('This week does not change.')).toBeVisible()
  await admin.getByRole('button', { name: 'Count every workout' }).tap()
  await expect(admin.getByText('every workout earns points')).toBeVisible()
})

test('a form keeps what was typed when it cannot save', async () => {
  await nadia.goto('/log')
  await nadia.getByText('Name, distance, and more').tap()
  await nadia.getByLabel('Name', { exact: true }).fill('Track night')
  await nadia.getByText('7', { exact: true }).tap()
  await nadiaContext.setOffline(true)
  await nadia.getByRole('button', { name: 'Save workout' }).tap()
  await expect(nadia.getByText('Check your connection')).toBeVisible()
  await nadiaContext.setOffline(false)
  await expect(nadia.getByLabel('Name', { exact: true })).toHaveValue('Track night')
  await nadia.getByRole('button', { name: 'Save workout' }).tap()
  await expect(nadia.getByRole('status')).toContainText('Saved: Track night')
})

test('next week can be planned, and a workout can be changed and deleted', async () => {
  await nadia.goto('/plan')
  await nadia.getByRole('link', { name: 'Week after' }).tap()
  await nadia.getByText('Hill repeats').first().tap()
  await nadia.getByLabel('Name', { exact: true }).first().fill('Easy jog')
  await nadia.getByRole('button', { name: 'Save changes' }).first().tap()
  await expect(nadia.getByText('Easy jog').first()).toBeVisible()
  const jogs = await nadia.getByText('Easy jog').count()
  nadia.once('dialog', d => d.accept())
  await nadia.locator('details[open]').getByRole('button', { name: 'Remove from plan' }).first().tap()
  await expect(nadia.getByText('Easy jog')).toHaveCount(jogs - 1)
  await nadia.getByRole('button', { name: 'Make this a recovery week' }).tap()
  await expect(nadia.getByRole('button', { name: 'Stop using this as a recovery week' })).toBeVisible()

  await nadia.goto('/me')
  await nadia.getByRole('link', { name: /Track night/ }).tap()
  await nadia.getByLabel('Planned session').selectOption('')
  await nadia.getByRole('button', { name: 'Change', exact: true }).tap()
  await expect(nadia.getByRole('status')).toHaveText('Saved.')
  await nadia.reload()
  await expect(nadia.getByLabel('Planned session')).toHaveValue('')
  nadia.once('dialog', d => d.accept())
  await nadia.getByRole('button', { name: 'Delete workout' }).tap()
  await expect(nadia).toHaveURL(/\/today$/)
})

test('the Tonal password goes to its own route once and leaves the screen', async ({ request }) => {
  const url = 'http://localhost:3100'
  const data = { email: 'tonal@example.com', password: 'hunter2' }
  const outsider = await request.post('/api/tonal/connect', { data, headers: { Origin: url } })
  expect(outsider.status()).toBe(401)
  const elsewhere = await nadiaContext.request.post('/api/tonal/connect', { data, headers: { Origin: 'https://evil.example' } })
  expect(elsewhere.status()).toBe(403)

  // Answered here, so that tests never contact Tonal.
  const sent: unknown[] = []
  await nadia.route('**/api/tonal/connect', route => {
    sent.push(route.request().postDataJSON())
    return route.fulfill({ status: 422, json: { error: 'Tonal did not accept that email and password.' } })
  })
  await nadia.goto('/me')
  await nadia.getByRole('link', { name: 'Connect Tonal' }).tap()
  await nadia.getByLabel('Tonal email address').fill(data.email)
  await nadia.getByLabel('Tonal password').fill(data.password)
  await nadia.getByRole('button', { name: 'Connect Tonal' }).tap()
  await expect(nadia.getByText('did not accept')).toBeVisible()
  expect(sent).toEqual([data])
  await expect(nadia.getByLabel('Tonal password')).toHaveValue('')
  await expect(nadia.getByLabel('Tonal email address')).toHaveValue(data.email)
  expect(nadia.url()).not.toContain('hunter2')
})

test('the admin can turn Tonal off for everyone', async () => {
  await admin.goto('/family')
  await admin.getByRole('button', { name: 'Turn Tonal off' }).tap()
  await expect(admin.getByRole('button', { name: 'Turn Tonal on' })).toBeVisible()
  await nadia.goto('/me/tonal')
  await expect(nadia.getByText('The admin has turned Tonal off.')).toBeVisible()
  await expect(nadia.getByLabel('Tonal password')).toHaveCount(0)
  await admin.getByRole('button', { name: 'Turn Tonal on' }).tap()
  await expect(admin.getByRole('button', { name: 'Turn Tonal off' })).toBeVisible()
})

test('a synced workout can be rated, and its program becomes a plan', async () => {
  // Saved straight to the database, as the nightly sync would, so that tests never contact Tonal.
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL })
  await db.connect()
  const { rows } = await db.query("select id from members where display_name = 'Nadia'")
  await db.query(
    `insert into tonal_connections (member_id, tonal_user_id, encrypted_refresh_token, key_version, last_synced_at, last_attempt_at)
     values ($1, 'tonal-1', 'not-a-token', 1, now(), now())`,
    [rows[0].id],
  )
  const details = {
    volume: 9000, inProgram: true,
    program: { id: 'prog-1', name: 'Strong Start', coach: 'Coach Rowan', week: 1, day: 1, weeks: 4, perWeek: 3 },
  }
  await db.query(
    `insert into sessions (member_id, source, external_id, kind, title, started_at, minutes, verified, details)
     values ($1, 'tonal', 'a1', 'tonal', 'Upper Body', now(), 40, true, $2)`,
    [rows[0].id, JSON.stringify(details)],
  )
  const report = {
    received: 2, added: 1, unreadable: 0, field: null, newest: { title: 'Treadmill', at: new Date().toISOString() },
  }
  await db.query(
    `insert into google_connections (member_id, encrypted_refresh_token, key_version, last_synced_at, last_attempt_at, last_report)
     values ($1, 'not-a-token', 1, now(), now(), $2)`,
    [rows[0].id, JSON.stringify(report)],
  )
  const schedule = [1, 2, 3, 4].flatMap(week => [
    { week, day: 1, title: 'Push Power', minutes: 30 }, { week, day: 3, title: 'Leg Day', minutes: 45 },
    { week, day: 5, title: 'Full Body Finish', minutes: 35 },
  ])
  await db.query(
    "insert into tonal_programs (id, name, schedule, fetched_at) values ('prog-1', 'Strong Start', $1, now()) on conflict do nothing",
    [JSON.stringify(schedule)],
  )
  await db.end()

  await nadia.goto('/today')
  await nadia.getByRole('link', { name: 'Rate Upper Body' }).tap()
  await expect(nadia.getByText('9,000 pounds lifted')).toBeVisible()
  await expect(nadia.getByLabel('Minutes')).toHaveCount(0)
  await nadia.screenshot({ path: 'test-results/shots/synced-390.png', fullPage: true })
  await nadia.getByText('6', { exact: true }).tap()
  await nadia.getByRole('button', { name: 'Save changes' }).tap()
  await expect(nadia).toHaveURL(/\/today$/)
  await expect(nadia.getByRole('link', { name: 'Rate Upper Body' })).toHaveCount(0)

  await nadia.getByRole('link', { name: 'Choose your days for Strong Start' }).tap()
  await expect(nadia.getByText('This program has 3 workouts a week.')).toBeVisible()
  await expect(nadia.getByLabel('Plan name')).toHaveValue('Strong Start')
  for (const day of ['Monday', 'Sunday']) await nadia.getByRole('checkbox', { name: day }).check({ force: true })
  await expect(nadia.getByText('Choose 3 days to fit every workout.')).toBeVisible()
  await nadia.getByText('See every workout').tap()
  await expect(nadia.getByText('Push Power').first()).toBeVisible()
  await nadia.screenshot({ path: 'test-results/shots/program-390.png', fullPage: true })
  await nadia.getByRole('button', { name: 'Create plan' }).tap()
  await expect(nadia).toHaveURL(/\/plan$/)
  await expect(nadia.getByText('with Coach Rowan')).toBeVisible()
  await expect(nadia.getByText('Found on Tonal')).toHaveCount(0)
  await nadia.goto('/me')
  await nadia.getByRole('link', { name: 'See all my activities' }).tap()
  await expect(nadia.getByRole('heading', { level: 1, name: 'My activities' })).toBeVisible()
  await expect(nadia.getByRole('link', { name: /Upper Body.*9,000 lb, effort 6/ })).toBeVisible()
  await nadia.goto('/board')
  const track = nadia.getByRole('region', { name: 'Consistency' }).locator('details', { hasText: 'Nadia' })
  await track.getByText('Nadia').tap()
  await expect(track.getByText(/active day/).first()).toBeVisible()
  const pounds = nadia.getByRole('region', { name: 'Pounds lifted' })
  await expect(pounds).toContainText('9,000')
  await expect(pounds).toContainText('2 cars')
  await admin.goto('/board')
  await expect(admin.getByRole('region', { name: 'Pounds lifted' })).toContainText('9,000')
  await expect(admin.getByRole('region', { name: 'Pounds lifted' })).not.toContainText('Nadia')
  await nadia.goto('/me/google')
  await expect(nadia.getByText('The newest is Treadmill')).toBeVisible()
  // Both apps synced a moment ago, so each one answers without contacting anybody.
  await nadia.goto('/me')
  await nadia.getByRole('button', { name: 'Sync all' }).tap()
  await expect(nadia.getByText('Google Health: You can sync once every 5 minutes.')).toBeVisible()
  await expect(nadia.getByText('Tonal: You can sync once every 15 minutes.')).toBeVisible()
  await nadia.goto('/me/tonal')
  await expect(nadia.getByRole('button', { name: 'Sync now' })).toBeVisible()
  await expect(nadia.getByText('Last synced')).toBeVisible()

  // Ending the plan takes its workouts off the coming weeks.
  await nadia.goto('/plan')
  nadia.once('dialog', d => d.accept())
  await nadia.getByRole('button', { name: 'End Strong Start' }).tap()
  await expect(nadia.getByRole('button', { name: 'End Strong Start' })).toHaveCount(0)
  await nadia.getByRole('link', { name: 'Week after' }).tap()
  await expect(nadia.getByRole('heading', { level: 2 }).first()).toBeVisible()
  await expect(nadia.getByText('Push Power')).toHaveCount(0)
})

test('a Bend plan is ready to go in two taps', async () => {
  await nadia.goto('/plan')
  await nadia.getByRole('link', { name: 'Plan stretches with Bend' }).tap()
  await expect(nadia.getByRole('radio', { name: 'Stretch' })).toBeChecked()
  await nadia.screenshot({ path: 'test-results/shots/bend-390.png', fullPage: true })
  await nadia.getByRole('button', { name: 'Create plan' }).tap()
  await expect(nadia).toHaveURL(/\/plan$/)
  await expect(nadia.getByRole('button', { name: 'End Bend' })).toBeVisible()
  await expect(nadia.getByText('Bend, 10').first()).toBeVisible()
  await nadia.screenshot({ path: 'test-results/shots/bend-plan-390.png', fullPage: true })
  // The later checks count sessions, so this plan ends here.
  nadia.once('dialog', d => d.accept())
  await nadia.getByRole('button', { name: 'End Bend' }).tap()
  await expect(nadia.getByRole('button', { name: 'End Bend' })).toHaveCount(0)
})

test('a weekly goal starts from a suggestion and shows on the board', async () => {
  await nadia.goto('/today')
  await nadia.getByRole('link', { name: /Set your weekly goal/ }).tap()
  await nadia.getByText('Training for something').tap()
  await expect(nadia.getByLabel('Minutes a week')).toHaveValue('240')
  await nadia.getByLabel('Age, optional').selectOption('65 or older')
  await expect(nadia.getByLabel('Minutes a week')).toHaveValue('200')
  await nadia.getByLabel('Your goal, optional').fill('Run a half marathon in May')
  await nadia.getByLabel('Show this to my family').check()
  await nadia.getByLabel('Minutes a week').fill('180')
  await nadia.getByRole('button', { name: 'Save goal' }).tap()
  await expect(nadia.getByText('A new minutes goal starts next Monday.')).toBeVisible()
  await admin.goto('/board')
  await expect(admin.getByText(/of 180 min goal/)).toBeVisible()
  await admin.getByRole('button', { name: /^Nadia/ }).tap()
  await expect(admin.getByText('Run a half marathon in May')).toBeVisible()
  await expect(admin.getByText('Reached the goal')).toBeVisible()
  await expect(admin.getByText('65 or older')).toHaveCount(0)
  await admin.screenshot({ path: 'test-results/shots/goal-panel-390.png' })
})

test('a question mark explains the score, on its own and over a person', async () => {
  const help = nadia.getByRole('dialog', { name: 'How scores work' })
  await nadia.goto('/today')
  await nadia.getByRole('button', { name: 'How scores work' }).tap()
  await expect(help.getByText('Reached the goal').first()).toBeVisible()
  await nadia.waitForTimeout(400)
  await nadia.screenshot({ path: 'test-results/shots/help-390.png' })
  expect(await help.evaluate(d => d.scrollWidth - d.clientWidth)).toBeLessThanOrEqual(0)
  await help.getByRole('button', { name: 'Close' }).tap()
  await expect(help).toBeHidden()
  await nadia.goto('/board')
  await nadia.getByRole('button', { name: /^Nadia/ }).tap()
  const panel = nadia.getByRole('dialog', { name: 'Nadia' })
  await panel.getByRole('button', { name: 'How scores work' }).tap()
  await expect(help).toBeVisible()
  await help.getByRole('button', { name: 'Close' }).tap()
  await expect(help).toBeHidden()
  // Long enough for the panel to close too, if the two are ever linked again.
  await nadia.waitForTimeout(500)
  await expect(panel).toBeVisible()
})

test('the dots show three weeks for everyone', async () => {
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL })
  await db.connect()
  // Everyone planned Monday, Wednesday, and Saturday for the last two weeks. Each person did a different share.
  await db.query(`
    with days as (
      select m.id as member_id, row_number() over (order by m.created_at) as n, w, d,
        (date_trunc('week', now() at time zone 'America/Los_Angeles')::date - 7 * w + d) as date
      from members m, generate_series(1, 2) w, unnest(array[0, 2, 5]) d where m.active
    ), trained as (
      insert into sessions (member_id, source, external_id, kind, title, started_at, minutes, distance, verified)
      select member_id, 'google', 'h' || w || d, 'run', 'Run', (date + time '12:00') at time zone 'America/Los_Angeles', 30, 3.2, true
      from days where (n * w + d) % 4 <> 0 returning id, member_id, external_id
    )
    insert into planned_sessions (member_id, date, title, kind, status, session_id)
    select days.member_id, date, 'Run', 'run', (case when t.id is null then 'planned' else 'done' end)::planned_status, t.id
    from days left join trained t on t.member_id = days.member_id and t.external_id = 'h' || w || d`)
  // One person is behind this week. Nothing can be behind on a Monday.
  await db.query(`
    insert into planned_sessions (member_id, date, title, kind)
    select id, (date_trunc('week', now() at time zone 'America/Los_Angeles')::date + d), 'Run', 'run'
    from members, generate_series(0, 6, 2) d where display_name = 'Omar'`)
  await db.end()
  await nadia.goto('/board')
  await expect(nadia.getByRole('region', { name: 'Race' }).getByRole('button', { name: /Open details$/ })).toHaveCount(3)
  await expect(nadia.getByText(/^You (lead|are)/)).toBeVisible()
  const track = nadia.getByRole('region', { name: 'Consistency' }).locator('details', { hasText: 'Nadia' })
  await track.getByText('Nadia').tap()
  await expect(track.getByText(/of 3 planned done, \d active day/).first()).toBeVisible()

  // A finished week ends on a podium.
  await nadia.getByRole('link', { name: 'Week before' }).tap()
  await expect(nadia.getByRole('list', { name: 'Podium' }).getByRole('button')).toHaveCount(3)
  await nadia.waitForTimeout(1800)
  await nadia.screenshot({ path: 'test-results/shots/podium-390.png' })
  await nadia.getByRole('list', { name: 'Podium' }).getByRole('button', { name: /Omar/ }).tap()
  const panel = nadia.getByRole('dialog', { name: 'Omar' })
  await expect(panel).toBeVisible()
  await nadia.waitForTimeout(600)
  await nadia.screenshot({ path: 'test-results/shots/panel-390.png' })
  await panel.getByRole('button', { name: 'Close' }).tap()
  await expect(panel).toHaveCount(0)
})

/** Finds text that is hard to read on its background. It runs in the page. */
function faintText() {
  const pen = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!
  const rgba = (color: string) => {
    pen.clearRect(0, 0, 1, 1)
    pen.fillStyle = color
    pen.fillRect(0, 0, 1, 1)
    return [...pen.getImageData(0, 0, 1, 1).data] as [number, number, number, number]
  }
  const light = ([r, g, b]: number[]) => {
    const [x, y, z] = [r!, g!, b!].map(v => v / 255).map(v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    return 0.2126 * x! + 0.7152 * y! + 0.0722 * z!
  }
  const behind = (e: Element | null): number[] => {
    if (!e) return [255, 255, 255]
    const color = rgba(getComputedStyle(e).backgroundColor)
    return color[3] > 250 ? color : behind(e.parentElement)
  }
  return [...document.querySelectorAll('body *')]
    .filter(e => [...e.childNodes].some(n => n.nodeType === 3 && n.textContent!.trim()))
    .filter(e => e.checkVisibility() && e.getBoundingClientRect().width > 2 && !e.closest('script, style, option'))
    .flatMap(e => {
      const [a, b] = [light(rgba(getComputedStyle(e).color)), light(behind(e))].sort((x, y) => y - x)
      const ratio = (a! + 0.05) / (b! + 0.05)
      return ratio < 4.5 ? [`${ratio.toFixed(1)} ${e.textContent!.trim().slice(0, 40)}`] : []
    })
}

test('every screen fits at every width, in light and dark', async () => {
  test.setTimeout(90_000)
  // Side by side, because each width has a page of its own.
  await Promise.all([320, 390, 768, 1200, 1440].map(async width => {
    const page = await nadiaContext.newPage()
    await page.setViewportSize({ width, height: 844 })
    for (const path of ['/today', '/board', '/log', '/plan', '/plan/new', '/me', '/me/tonal', '/me/google', '/me/activities', '/me/goal', '/check-in', '/messages', '/messages/family']) {
      for (const colorScheme of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
        await page.goto(path)
        await page.screenshot({ path: `test-results/shots/${path.slice(1).replace('/', '-')}-${width}-${colorScheme}.png`, fullPage: true })
        const extra = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
        expect(extra, `${path} at ${width}`).toBeLessThanOrEqual(0)
        if (width === 390) expect(await page.evaluate(faintText), `${path} in ${colorScheme}`).toEqual([])
      }
      const small = await page.evaluate(() =>
        [...document.querySelectorAll('main button, main select, main input:not(.sr-only), main textarea, nav a')]
          .filter(e => e.checkVisibility())
          .filter(e => (e.closest('label') ?? e).getBoundingClientRect().height < 47.5)
          .map(e => e.outerHTML.slice(0, 80)),
      )
      expect(small, `${path} at ${width}`).toEqual([])
      const spilling = await page.evaluate(() =>
        [...document.querySelectorAll('main button, main label')]
          .filter(e => e.checkVisibility() && e.scrollWidth > e.clientWidth + 1)
          .map(e => e.textContent!.trim().slice(0, 40)),
      )
      expect(spilling, `${path} at ${width}`).toEqual([])
    }
    await page.close()
  }))
})

test('removing a person signs them out right away', async () => {
  await admin.goto('/family')
  admin.once('dialog', d => d.accept())
  await admin.getByRole('button', { name: 'Remove Nadia' }).tap()
  await expect(admin.getByRole('heading', { name: 'Nadia' })).toBeHidden()
  await nadia.goto('/today')
  await expect(nadia).toHaveURL(/\/sign-in$/)
})

test('signing out everywhere ends other devices too', async ({ browser }) => {
  const other = await browser.newContext(phone)
  const tablet = await other.newPage()
  await signIn(tablet, 'admin@example.com')
  await admin.goto('/me')
  await admin.getByRole('button', { name: 'Sign out of all devices' }).tap()
  await expect(admin).toHaveURL(/\/sign-in$/)
  await tablet.goto('/today')
  await expect(tablet).toHaveURL(/\/sign-in$/)
  await other.close()
})

test('asking for too many codes is refused', async ({ request }) => {
  const statuses = []
  for (let i = 0; i < 13; i++) {
    const res = await request.post('/api/auth/email-otp/send-verification-otp', {
      data: { email: 'stranger@example.com', type: 'sign-in' },
      headers: { 'x-real-ip': '203.0.113.9' },
    })
    statuses.push(res.status())
  }
  expect(statuses.slice(0, 12).every(s => s === 200)).toBe(true)
  expect(statuses[12]).toBe(429)
})
