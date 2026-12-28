import { sql } from 'drizzle-orm'
import { afterAll, afterEach, beforeEach, expect, it, vi } from 'vitest'
import { closeDb, getDb } from '@/db'
import { members, tonalConnections } from '@/db/schema'
import { pacificInstant } from '@/lib/time'
import { openToken } from '@/lib/tonal/token-box'
import { addMember } from '@/server/members'
import { connectTonal, disconnectTonal, getTonalConnection, getTonalSettings, setTonalEnabled } from '@/server/tonal'

const now = pacificInstant('2026-06-08', '20:00')
const later = (minutes: number) => new Date(now.getTime() + minutes * 60_000)
const input = { email: 'tonal@example.com', password: 'hunter2' }
let nadia: string
let logged: string[]

beforeEach(async () => {
  await getDb().execute(sql`truncate auth_user, members, board_settings cascade`)
  await addMember({ name: 'Nadia', email: 'nadia@example.com' })
  nadia = (await getDb().select().from(members))[0]!.id
  vi.stubEnv('TOKEN_ENCRYPTION_KEY', Buffer.alloc(32, 7).toString('base64'))
  logged = []
  vi.spyOn(console, 'error').mockImplementation((...args) => void logged.push(args.join(' ')))
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})
afterAll(closeDb)

/** Plays Tonal: one answer for sign-in and one for the profile. */
function tonal(signIn: [number, unknown], profile: [number, unknown] = [200, { id: 'tonal-1' }]) {
  const fake = vi.fn<typeof fetch>(async url => {
    const [status, body] = String(url).includes('auth0') ? signIn : profile
    return Response.json(body, { status })
  })
  vi.stubGlobal('fetch', fake)
  return fake
}
const good: [number, unknown] = [200, { id_token: 'id-token', refresh_token: 'refresh-token' }]

it('saves an encrypted token and nothing else private', async () => {
  tonal(good, [200, { id: 'tonal-1', email: 'tonal@example.com', weightPounds: 150 }])
  await connectTonal(nadia, input, now)
  const [row] = await getDb().select().from(tonalConnections)
  expect(row).toMatchObject({ tonalUserId: 'tonal-1', status: 'connected' })
  expect(openToken(row!.encryptedRefreshToken, row!.keyVersion, nadia)).toBe('refresh-token')
  expect(JSON.stringify(row)).not.toMatch(/refresh-token|id-token|hunter2|tonal@example|150/)
  expect(await getTonalConnection(nadia)).toEqual({
    status: 'connected', connectedAt: now, lastSyncedAt: null, failed: false,
  })
  await disconnectTonal(nadia)
  expect(await getDb().select().from(tonalConnections)).toHaveLength(0)
})

it('allows 5 failed tries an hour, even when they arrive together', async () => {
  const fake = tonal([403, { error: 'invalid_grant' }])
  const results = await Promise.allSettled(Array.from({ length: 8 }, () => connectTonal(nadia, input, now)))
  expect(results.filter(r => r.status === 'rejected')).toHaveLength(8)
  expect(fake).toHaveBeenCalledTimes(5)
  tonal(good)
  await expect(connectTonal(nadia, input, later(59))).rejects.toThrow('Wait an hour')
  await connectTonal(nadia, input, later(61))
  expect(logged.join()).not.toMatch(/hunter2|example/)
})

it('stops everyone until the next night when Tonal blocks a request', async () => {
  const fake = tonal(good, [403, {}])
  await expect(connectTonal(nadia, input, now)).rejects.toThrow('refused')
  expect(await getTonalConnection(nadia)).toBeNull()
  const calls = fake.mock.calls.length
  await expect(connectTonal(nadia, input, later(5))).rejects.toThrow('refused')
  expect(fake).toHaveBeenCalledTimes(calls)
  expect((await getTonalSettings(now)).blockedUntil).toEqual(pacificInstant('2026-06-09', '02:00'))
  expect((await getTonalSettings(pacificInstant('2026-06-09', '02:00'))).blockedUntil).toBeNull()
  expect(logged).toEqual(['Tonal connection failed at profile: 403'])
})

it('contacts nobody while the admin has Tonal turned off', async () => {
  const fake = tonal(good)
  await setTonalEnabled(false)
  await expect(connectTonal(nadia, input, now)).rejects.toThrow('turned Tonal off')
  expect(fake).not.toHaveBeenCalled()
})
