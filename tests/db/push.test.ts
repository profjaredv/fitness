import { createECDH, randomBytes, randomUUID } from 'node:crypto'
import { createRequire } from 'node:module'
import { eq, sql } from 'drizzle-orm'
import { afterAll, afterEach, beforeEach, expect, it, vi } from 'vitest'
import { closeDb, getDb } from '@/db'
import { authSession, members, messages, pushKeys, pushSubscriptions } from '@/db/schema'
import { addMember } from '@/server/members'
import { sendMessage, sendNudge } from '@/server/messages'
import { confirmPush, getPushKey, hasPush, notifyMessage, removePush, savePush, subscriptionInput } from '@/server/push'

// The library that made the encryption, used here the way a phone would.
const ece = createRequire(createRequire(import.meta.url).resolve('web-push'))('http_ece') as {
  decrypt: (body: Buffer, options: object) => Buffer
}
const now = new Date()
let nadia: string
let otis: string
let omar: string
let sent: { url: string; headers: Record<string, string>; body: Buffer }[]
let status: number
let logged: string

function phone(name: string) {
  const keys = createECDH('prime256v1')
  const auth = randomBytes(16)
  const input = {
    endpoint: `https://fcm.googleapis.com/fcm/send/${name}`,
    keys: { p256dh: keys.generateKeys().toString('base64url'), auth: auth.toString('base64url') },
  }
  const read = (body: Buffer) =>
    JSON.parse(ece.decrypt(body, { version: 'aes128gcm', privateKey: keys, authSecret: auth.toString('base64url') }).toString()) as object
  return { input, read }
}
async function signIn(memberId: string, id: string, expiresAt = new Date(now.getTime() + 86_400_000)) {
  const [member] = await getDb().select().from(members).where(eq(members.id, memberId))
  await getDb().insert(authSession).values({ id, token: id, userId: member!.userId!, expiresAt, createdAt: now, updatedAt: now })
  return id
}
const to = (name: string) => sent.filter(s => s.url.endsWith(`/${name}`))

beforeEach(async () => {
  await getDb().execute(sql`truncate auth_user, members, board_settings, push_keys cascade`)
  for (const name of ['Nadia', 'Otis', 'Omar']) await addMember({ name, email: `${name.toLowerCase()}@example.com` })
  // `now` is fixed before these people exist, and older messages never count as unread.
  await getDb().update(members).set({ createdAt: new Date(now.getTime() - 86_400_000) })
  const people = await getDb().select().from(members)
  ;[nadia, otis, omar] = ['Nadia', 'Otis', 'Omar'].map(n => people.find(p => p.displayName === n)!.id) as [string, string, string]
  vi.stubEnv('TOKEN_ENCRYPTION_KEY', Buffer.alloc(32, 7).toString('base64'))
  vi.stubEnv('BETTER_AUTH_URL', 'https://board.example.com')
  sent = []
  status = 201
  logged = ''
  vi.spyOn(console, 'error').mockImplementation((...args) => void (logged += args.join(' ')))
  vi.stubGlobal('fetch', vi.fn<typeof fetch>(async (input, init) => {
    sent.push({ url: String(input), headers: init!.headers as Record<string, string>, body: Buffer.from(init!.body as Uint8Array<ArrayBuffer>) })
    return new Response(null, { status })
  }))
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})
afterAll(closeDb)

it('makes one key pair, even when asked twice at once, and encrypts the private half', async () => {
  const keys = await Promise.all([getPushKey(), getPushKey(), getPushKey()])
  expect(new Set(keys).size).toBe(1)
  const rows = await getDb().select().from(pushKeys)
  expect(rows).toHaveLength(1)
  expect(Buffer.from(keys[0]!, 'base64url')).toHaveLength(65)
  vi.stubEnv('TOKEN_ENCRYPTION_KEY', '')
  expect(await getPushKey()).toBeNull()
})

it('sends a private nudge only to that person, readable only on their phone', async () => {
  const [hers, his] = [phone('hers'), phone('his')]
  await savePush(nadia, await signIn(nadia, 'n'), hers.input)
  await savePush(omar, await signIn(omar, 'o'), his.input)
  await notifyMessage((await sendNudge(otis, nadia, 'move', now))!, now)
  expect(sent).toHaveLength(1)
  expect(hers.read(to('hers')[0]!.body)).toEqual({ title: 'Otis', body: 'Time to move!', url: `/messages/${otis}`, tag: otis, unread: 1 })
  expect(sent[0]!.body.toString('latin1')).not.toContain('Time to move')
  expect(sent[0]!.headers.Authorization).toMatch(/^vapid t=/)
})

it('tells everyone but the sender about a family message', async () => {
  const phones = [phone('nadia'), phone('otis'), phone('omar')]
  for (const [i, id] of [nadia, otis, omar].entries()) await savePush(id, await signIn(id, `s${i}`), phones[i]!.input)
  const id = randomUUID()
  await notifyMessage((await sendMessage(otis, 'family', { id, body: 'x'.repeat(500) }, now))!, now)
  expect(sent.map(s => s.url.split('/').at(-1)).sort()).toEqual(['nadia', 'omar'])
  const notice = phones[0]!.read(to('nadia')[0]!.body) as { title: string; body: string; url: string }
  expect(notice).toMatchObject({ title: 'Otis to everyone', url: '/messages/family' })
  expect(notice.body).toHaveLength(181)
  // The same message sent again is not announced again, and a deleted one is not announced at all.
  expect(await sendMessage(otis, 'family', { id, body: 'x' }, now)).toBeNull()
  await getDb().delete(messages)
  await notifyMessage(id, now)
  expect(sent).toHaveLength(2)
})

it('stops for a signed-out, expired, or removed device', async () => {
  await savePush(nadia, await signIn(nadia, 'old', new Date(now.getTime() - 1000)), phone('expired').input)
  await savePush(nadia, await signIn(nadia, 'out'), phone('out').input)
  await getDb().delete(authSession).where(eq(authSession.id, 'out'))
  await notifyMessage((await sendNudge(otis, nadia, 'move', now))!, now)
  expect(sent).toEqual([])
  const { input } = phone('gone')
  await savePush(nadia, await signIn(nadia, 'n'), input)
  await removePush(otis, input.endpoint)
  expect(await hasPush(nadia, input.endpoint)).toBe(true)
  expect(await hasPush(otis, input.endpoint)).toBe(false)
  status = 500
  await notifyMessage((await sendNudge(otis, nadia, 'cheer', now))!, now)
  expect(await hasPush(nadia, input.endpoint)).toBe(true)
  expect(logged).toBe('A notification was refused with 500 by fcm.googleapis.com')
  status = 410
  await notifyMessage((await sendNudge(otis, nadia, 'nice', now))!, now)
  expect((await getDb().select().from(pushSubscriptions)).map(s => s.endpoint.split('/').at(-1))).toEqual(['expired'])
})

it('moves a shared phone to whoever turned it on last', async () => {
  const { input, read } = phone('shared')
  await savePush(nadia, await signIn(nadia, 'n'), input)
  await savePush(omar, await signIn(omar, 'o'), input)
  expect(await hasPush(nadia, input.endpoint)).toBe(false)
  await confirmPush(input)
  expect(read(sent[0]!.body)).toMatchObject({ title: 'Notifications are on' })
})

it('contacts only real notification services', () => {
  const { keys } = phone('x').input
  const ok = (endpoint: string) => subscriptionInput.safeParse({ endpoint, keys }).success
  for (const good of ['https://fcm.googleapis.com/fcm/send/a', 'https://web.push.apple.com/a', 'https://updates.push.services.mozilla.com/a', 'https://wns2-by3p.notify.windows.com/w/?token=a']) {
    expect(ok(good), good).toBe(true)
  }
  for (const bad of ['http://fcm.googleapis.com/a', 'https://localhost/a', 'https://169.254.169.254/a', 'https://evil.example/fcm.googleapis.com', 'https://fcm.googleapis.com.evil.example/a', 'https://evilpush.apple.com/a', 'https://fcm.googleapis.com:8443/a', 'https://a@fcm.googleapis.com/a', 'nope']) {
    expect(ok(bad), bad).toBe(false)
  }
})
