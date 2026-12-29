import { eq, sql } from 'drizzle-orm'
import { afterAll, afterEach, beforeEach, expect, it, vi } from 'vitest'
import { closeDb, getDb } from '@/db'
import { authUser, memberInvites, members, sessions } from '@/db/schema'
import { pacificInstant } from '@/lib/time'
import { acceptInvite, createInvite, emailInvite, readInvite } from '@/server/invites'
import { addMember, removeMember, seedAdmin } from '@/server/members'
import { getBoard, getFamilyTotal } from '@/server/weeks'

const now = pacificInstant('2026-06-10', '20:00')
const days = (n: number) => new Date(now.getTime() + n * 86_400_000)
const token = (url: string) => url.split('#')[1]!
const person = async (name: string) =>
  (await getDb().select().from(members).where(eq(members.displayName, name)))[0]!
let omar: string

beforeEach(async () => {
  vi.stubEnv('BETTER_AUTH_URL', 'https://board.example')
  await getDb().execute(sql`truncate auth_user, members cascade`)
  await seedAdmin('admin@example.com')
  await addMember({ name: 'Omar' })
  omar = (await person('Omar')).id
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})
afterAll(closeDb)

it('lets an invited person set their address, and correct it until they sign in', async () => {
  const { url } = await createInvite(omar, now)
  expect(url).toMatch(/^https:\/\/board\.example\/join#[\w-]{43}$/)
  expect(await readInvite(token(url), now)).toEqual({ name: 'Omar', email: null })
  await acceptInvite(token(url), 'omra@example.com', now)
  await acceptInvite(token(url), 'omar@example.com', now)
  expect((await getDb().select().from(authUser)).map(u => u.email).sort()).toEqual(['admin@example.com', 'omar@example.com'])

  await getDb().update(authUser).set({ emailVerified: true }).where(eq(authUser.email, 'omar@example.com'))
  await expect(acceptInvite(token(url), 'thief@example.com', now)).rejects.toThrow('already used')
  await expect(readInvite(token(url), now)).rejects.toThrow('already used')
  await expect(createInvite(omar, now)).rejects.toThrow('already signed in')
})

it('stores only a hash, and stops after 7 days or when the person is removed', async () => {
  const { url } = await createInvite(omar, now)
  expect(JSON.stringify(await getDb().select().from(memberInvites))).not.toContain(token(url))
  await readInvite(token(url), days(6.9))
  await expect(readInvite(token(url), days(7))).rejects.toThrow('expired')
  await expect(readInvite('x'.repeat(43), now)).rejects.toThrow('expired')
  await removeMember((await person('Admin')).id, omar)
  await expect(readInvite(token(url), now)).rejects.toThrow('expired')
})

it('never takes over an address that is already on the board', async () => {
  const { url } = await createInvite(omar, now)
  await expect(acceptInvite(token(url), 'admin@example.com', now)).rejects.toThrow('already on the board')
  expect((await person('Omar')).userId).toBeNull()
})

it('reports an email that could not be sent, without logging the link', async () => {
  const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({}, { status: 403 })))
  await expect(emailInvite(omar, 'Admin', now)).rejects.toThrow('no email address')
  await acceptInvite(token((await createInvite(omar, now)).url), 'omar@example.com', now)
  await expect(emailInvite(omar, 'Admin', now)).rejects.toThrow('Share the link instead')
  expect(logged.mock.calls.flat()).toEqual(['An invitation could not be sent: Resend returned 403'])
})

it('adds up everyone\'s pounds and names only people who share details', async () => {
  const admin = await person('Admin')
  const add = (memberId: string, id: string, date: string, volume?: number, extra = {}) =>
    getDb().insert(sessions).values({
      memberId, source: 'tonal', externalId: id, kind: 'tonal', title: 'Lift', minutes: 40,
      startedAt: pacificInstant(date, '07:00'), details: { volume }, ...extra,
    })
  await add(admin.id, 'a1', '2026-06-08', 9000)
  await add(admin.id, 'a2', '2026-06-01', 1000)
  await add(admin.id, 'a3', '2026-06-09', 5000, { deletedAt: now })
  await add(admin.id, 'a4', '2026-06-09')
  await add(omar, 'o1', '2026-06-09', 12000)

  const mine = await getFamilyTotal('pounds', admin.id, '2026-06-08')
  expect(mine).toMatchObject({ week: 21000, allTime: 22000, hidden: true })
  expect(mine.people.map(p => [p.name, p.amount])).toEqual([['Admin', 9000]])
  const board = await getBoard(admin.id, '2026-06-08', now)
  expect(board.find(m => m.name === 'Omar')).toMatchObject({ pounds: null, workouts: null })

  await getDb().update(members).set({ showDetails: true }).where(eq(members.id, omar))
  const shared = await getFamilyTotal('pounds', admin.id, '2026-06-08')
  expect(shared.people.map(p => p.name)).toEqual(['Omar', 'Admin'])
  expect(shared.hidden).toBe(false)
})
