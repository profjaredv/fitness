import { randomUUID } from 'node:crypto'
import { eq, sql } from 'drizzle-orm'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { closeDb, getDb } from '@/db'
import { googleConnections, members, sessions, weeklyScores } from '@/db/schema'
import { pacificInstant } from '@/lib/time'
import { openToken } from '@/lib/tonal/token-box'
import {
  checkState, connectGoogle, disconnectGoogle, getGoogleConnection, runDueGoogleSync, startGoogle, syncGoogleIfStale, syncGoogleNow,
} from '@/server/google'
import { addMember } from '@/server/members'
import { createPlan } from '@/server/plans'
import { closeDueWeeks, getBoard, getOwnWeek, setVerifiedOnly } from '@/server/weeks'
import { getUnrated, getWorkout, logWorkout, setConfirmed, splitCopy, updateWorkout } from '@/server/workouts'

const WEEK = '2026-06-08'
const at = (date: string, time = '08:00') => pacificInstant(date, time)
const now = at('2026-06-10', '20:00')
const later = (minutes: number) => new Date(now.getTime() + minutes * 60_000)
const SCOPE = 'https://www.googleapis.com/auth/googlehealth.activity_and_fitness.readonly'
let nadia: string
let otis: string
let logged: string[]
let calls: string[]
let points: unknown[]
let token: () => Response

const exercise = (id: string, date: string, time: string, minutes: number, e = {}, source: object = { recordingMethod: 'ACTIVELY_MEASURED' }) => ({
  name: `users/me/dataTypes/exercise/dataPoints/${id}`,
  dataSource: source,
  exercise: {
    exerciseType: 'RUNNING', displayName: 'Run', notes: 'private note',
    interval: { startTime: at(date, time).toISOString(), endTime: new Date(at(date, time).getTime() + minutes * 60_000).toISOString() },
    metricsSummary: { averageHeartRateBeatsPerMinute: '151', caloriesKcal: 400 }, ...e,
  },
})
const rows = () => getDb().select().from(sessions).orderBy(sessions.startedAt)
const log = (memberId: string, startedAt: Date, extra = {}) =>
  logWorkout(memberId, {
    logId: randomUUID(), kind: 'run', title: '', minutes: 40, rating: 7, distance: null, note: '',
    startedAt, plannedId: null, ...extra,
  }, now)
const plan = (memberId: string, weekdays: number[], extra = {}) =>
  createPlan(memberId, {
    name: 'Half Marathon', kind: 'run', startDate: WEEK, weeks: 4,
    days: weekdays.map(weekday => ({ weekday, title: 'Tempo', minutes: 40 })), ...extra,
  }, at(WEEK, '05:00'))
const connect = (memberId = nadia) => connectGoogle(memberId, 'code', 'verifier', at(WEEK))
const verifiedOnly = () => setVerifiedOnly(true, at('2026-06-03'))
const facts = async (memberId = nadia) => (await getOwnWeek(memberId, WEEK, now)).facts

beforeEach(async () => {
  await getDb().execute(sql`truncate auth_user, members, board_settings, job_runs cascade`)
  await addMember({ name: 'Nadia' })
  await addMember({ name: 'Otis' })
  const people = await getDb().select().from(members)
  nadia = people.find(m => m.displayName === 'Nadia')!.id
  otis = people.find(m => m.displayName === 'Otis')!.id
  vi.stubEnv('TOKEN_ENCRYPTION_KEY', Buffer.alloc(32, 7).toString('base64'))
  vi.stubEnv('BETTER_AUTH_URL', 'https://board.example')
  vi.stubEnv('GOOGLE_CLIENT_ID', 'client')
  vi.stubEnv('GOOGLE_CLIENT_SECRET', 'secret-value')
  calls = []
  points = []
  logged = []
  token = () => Response.json({ access_token: 'access-token', refresh_token: 'refresh-token', scope: SCOPE })
  vi.spyOn(console, 'error').mockImplementation((...args) => void logged.push(args.join(' ')))
  vi.stubGlobal('fetch', vi.fn<typeof fetch>(async (input, init) => {
    const url = new URL(String(input))
    calls.push(url.pathname)
    if (url.pathname === '/token') return token()
    if (url.pathname === '/revoke') return Response.json({})
    expect(init?.method).toBe('GET')
    expect(url.pathname).toBe('/v4/users/me/dataTypes/exercise/dataPoints')
    const start = Number(url.searchParams.get('pageToken') ?? 0)
    return Response.json({
      dataPoints: points.slice(start, start + 25),
      ...(points.length > start + 25 && { nextPageToken: String(start + 25) }),
    })
  }))
})
afterEach(() => {
  expect(logged.join()).not.toMatch(/access-token|refresh-token|secret-value|private/)
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})
afterAll(closeDb)

describe('connecting', () => {
  it('accepts only the answer to a request that the same person started', () => {
    const { cookie, url } = startGoogle(nadia)
    const sent = new URL(url).searchParams
    expect(sent.get('scope')).toBe(SCOPE)
    expect(sent.get('redirect_uri')).toBe('https://board.example/api/google/callback')
    expect(url).not.toContain(cookie.split('.')[2])
    expect(checkState(cookie, nadia, sent.get('state'))).toBe(cookie.split('.')[2])
    expect(checkState(cookie, otis, sent.get('state'))).toBeNull()
    expect(checkState(cookie, nadia, 'other')).toBeNull()
    expect(checkState(cookie, nadia, null)).toBeNull()
    expect(checkState(undefined, nadia, 'undefined')).toBeNull()
  })

  it('stores the token encrypted, and refuses a connection without the permission', async () => {
    token = () => Response.json({ access_token: 'access-token', refresh_token: 'refresh-token', scope: 'openid' })
    await expect(connect()).rejects.toThrow('permission not given')
    expect(await getGoogleConnection(nadia)).toBeNull()
    token = () => Response.json({ access_token: 'access-token', refresh_token: 'refresh-token', scope: SCOPE })
    await connect()
    const [row] = await getDb().select().from(googleConnections)
    expect(JSON.stringify(row)).not.toContain('refresh-token')
    expect(openToken(row!.encryptedRefreshToken, 1, nadia, 'google')).toBe('refresh-token')
    expect(() => openToken(row!.encryptedRefreshToken, 1, nadia)).toThrow()
    await disconnectGoogle(nadia)
    expect(calls.at(-1)).toBe('/revoke')
    expect(await getGoogleConnection(nadia)).toBeNull()
  })

  it('asks for a new connection when Google ends it, but not when the board is misconfigured', async () => {
    await connect()
    token = () => Response.json({ error: 'invalid_client' }, { status: 401 })
    await expect(syncGoogleNow(nadia, now)).rejects.toThrow('did not finish')
    expect((await getGoogleConnection(nadia))?.status).toBe('connected')
    token = () => Response.json({ error: 'invalid_grant' }, { status: 400 })
    await expect(syncGoogleNow(nadia, later(6))).rejects.toThrow('connect again')
    expect((await getGoogleConnection(nadia))?.status).toBe('reconnect_needed')
  })
})

describe('syncing', () => {
  it('adds each workout once over several pages, and keeps only what it needs', async () => {
    await connect()
    points = Array.from({ length: 30 }, (_, i) => exercise(`r${i}`, `2026-06-0${1 + (i % 9)}`, `${String(5 + Math.floor(i / 9) * 3).padStart(2, '0')}:00`, 30))
    await syncGoogleNow(nadia, now)
    await syncGoogleNow(nadia, later(6))
    const saved = await rows()
    expect(saved).toHaveLength(30)
    expect(saved.every(s => s.verified)).toBe(true)
    // Random IDs can hold any digits, so leave them out of the search.
    const text = JSON.stringify(saved.map(s => ({ ...s, id: null, memberId: null })))
    expect(text).not.toMatch(/\b(151|400)\b|private|calories|heart/i)
  })

  it('says what Google sent, and one strange record does not hide the others', async () => {
    await connect()
    points = [exercise('ok', WEEK, '07:00', 40), exercise('short', WEEK, '12:00', 5), { name: 'odd', exercise: 'private' }]
    await syncGoogleNow(nadia, now)
    expect(await rows()).toHaveLength(2)
    expect((await getGoogleConnection(nadia))?.report).toMatchObject({
      received: 2, added: 2, unreadable: 1, newest: { title: 'Run' },
    })
  })

  it('waits between syncs, and opening the app syncs at most once an hour', async () => {
    await syncGoogleIfStale(nadia, now)
    expect(calls).toEqual([])
    await connect()
    await syncGoogleIfStale(nadia, now)
    const count = calls.length
    await syncGoogleIfStale(nadia, later(59))
    await expect(syncGoogleNow(nadia, later(4))).rejects.toThrow('every 5 minutes')
    expect(calls).toHaveLength(count)
    await syncGoogleIfStale(nadia, later(60))
    expect(calls.length).toBeGreaterThan(count)
  })

  it('runs once a night, and one failure does not stop the others', async () => {
    await connect()
    await connect(otis)
    await getDb().update(googleConnections).set({ encryptedRefreshToken: 'broken' }).where(eq(googleConnections.memberId, nadia))
    points = [exercise('r1', WEEK, '07:00', 40)]
    expect(await runDueGoogleSync(at('2026-06-10', '02:00'))).toEqual({ people: 2, added: 1, failed: 1 })
    expect(await runDueGoogleSync(at('2026-06-10', '03:00'))).toBeNull()
  })

  it('replaces a run logged by hand that day, and counts a doubled record once', async () => {
    await plan(nadia, [1, 3])
    const id = await log(nadia, at(WEEK, '09:00'))
    await connect()
    points = [
      exercise('typed', WEEK, '07:00', 40, {}, { recordingMethod: 'MANUAL' }),
      exercise('watch', WEEK, '07:01', 40),
    ]
    await syncGoogleNow(nadia, now)
    const counted = (await rows()).filter(r => !r.duplicateOf)
    expect(counted).toHaveLength(1)
    expect(counted[0]).toMatchObject({ externalId: 'watch', verified: true, rating: 7 })
    expect((await getWorkout(nadia, counted[0]!.id))?.match?.date).toBe(WEEK)
    expect(await facts()).toMatchObject({ done: 1, load: 280 })

    // Splitting a copy cannot make one workout count as two measured ones.
    await verifiedOnly()
    await splitCopy(nadia, id, now)
    const typed = (await rows()).find(r => r.externalId === 'typed')!
    if (typed.duplicateOf) await splitCopy(nadia, typed.id, now)
    await syncGoogleNow(nadia, later(6))
    expect(await facts()).toMatchObject({ done: 1, load: 280 })
  })

  it('gives a planned session to the measured workout instead of a typed one', async () => {
    await plan(nadia, [1])
    await log(nadia, at('2026-06-09', '09:00'))
    await verifiedOnly()
    expect(await facts()).toMatchObject({ planned: 1, done: 0 })
    await connect()
    points = [exercise('watch', WEEK, '07:00', 40)]
    await syncGoogleNow(nadia, now)
    expect(await facts()).toMatchObject({ planned: 1, done: 1 })
  })

  it('counts a walk only toward a planned walk, and does not ask to rate the others', async () => {
    await plan(nadia, [1], { kind: 'other', days: [{ weekday: 1, title: 'Yoga', minutes: null }] })
    await connect()
    points = [exercise('w1', WEEK, '07:00', 30, { exerciseType: 'WALKING', displayName: 'Walking' })]
    await syncGoogleNow(nadia, now)
    expect((await facts()).done).toBe(0)
    expect(await getUnrated(nadia, now)).toHaveLength(0)
    await plan(nadia, [2], { kind: 'other', days: [{ weekday: 2, title: 'Long walk', minutes: null }] })
    points.push(exercise('w2', '2026-06-09', '07:00', 30, { exerciseType: 'WALKING', displayName: 'Walking' }))
    await syncGoogleNow(nadia, later(6))
    expect((await facts()).done).toBe(1)
    expect((await getUnrated(nadia, now)).map(w => w.externalId)).toEqual(['w2'])
  })
})

describe('counting only verified workouts', () => {
  it('starts next Monday and leaves the current week alone', async () => {
    await plan(nadia, [1])
    await log(nadia, at(WEEK))
    await setVerifiedOnly(true, now)
    expect(await facts()).toMatchObject({ done: 1, load: 280 })
    await setVerifiedOnly(false, now)
    await verifiedOnly()
    expect(await facts()).toMatchObject({ done: 0, load: 0, minutes: 0, ratedMinutes: 0, unexplained: 0 })
  })

  it('needs someone else to confirm a typed workout, and a change removes that', async () => {
    await verifiedOnly()
    await plan(nadia, [1])
    const id = await log(nadia, at(WEEK))
    await expect(setConfirmed(nadia, id, true, now)).rejects.toThrow('Someone else')
    const seen = (await getBoard(otis, WEEK, now)).find(m => m.id === nadia)!
    expect(seen.days[0]).toBe('reported')
    expect(seen.sessions).toEqual([expect.objectContaining({ title: 'Tempo', state: 'reported' })])
    // Details are private, so the button does not name the workout.
    expect(seen.toConfirm).toEqual([{ id, label: 'Monday: a self-reported workout', mine: false }])
    expect((await getBoard(nadia, WEEK, now)).find(m => m.id === nadia)!.toConfirm).toEqual([])

    await setConfirmed(otis, id, true, now)
    expect(await facts()).toMatchObject({ done: 1, load: 280 })
    const same = { kind: 'run' as const, title: '', minutes: 40, distance: null, note: '' }
    await updateWorkout(nadia, id, { ...same, rating: 8 }, now)
    expect((await facts()).done).toBe(1)
    await updateWorkout(nadia, id, { ...same, rating: 8, minutes: 90 }, now)
    expect((await facts()).done).toBe(0)
  })

  it('locks what counted, and nobody can confirm after that', async () => {
    await verifiedOnly()
    await plan(nadia, [1, 2])
    const first = await log(nadia, at(WEEK))
    const second = await log(nadia, at('2026-06-09'))
    await setConfirmed(otis, first, true, now)
    await closeDueWeeks(at('2026-06-15', '12:00'))
    const [score] = await getDb().select().from(weeklyScores).where(eq(weeklyScores.memberId, nadia))
    expect(score).toMatchObject({ done: 1, planned: 2, rulesVersion: 4 })
    await expect(setConfirmed(otis, second, true, at('2026-06-15', '12:01'))).rejects.toThrow('closed')
  })
})

describe('stretching with Bend', () => {
  const bend = { recordingMethod: 'UNKNOWN', application: { packageName: 'com.bowerydigital.bend' } }
  const still = { exerciseType: 'STRETCHING', displayName: 'Stretching', metricsSummary: {} }
  const planBend = (kind: 'stretch' | 'other' = 'stretch') =>
    createPlan(nadia, {
      name: 'Bend', kind, startDate: WEEK, weeks: 4,
      days: [1, 2, 3].map(weekday => ({ weekday, title: 'Bend', minutes: 10 })),
    }, at(WEEK, '05:00'))
  const shown = async () => (await getOwnWeek(nadia, WEEK, now)).planned.map(p => p.status)

  it('fills planned stretches, and trusts Bend but not an unknown app', async () => {
    await planBend()
    points = [
      exercise('b1', WEEK, '07:00', 8, still, bend),
      exercise('b2', '2026-06-09', '07:00', 10, still, { recordingMethod: 'UNKNOWN' }),
      exercise('b3', '2026-06-10', '07:00', 10, still, { ...bend, recordingMethod: 'MANUAL' }),
      exercise('r1', '2026-06-10', '12:00', 30),
    ]
    await connectGoogle(nadia, 'code', 'verifier', at(WEEK))
    await syncGoogleNow(nadia, now)
    expect((await rows()).map(r => [r.title, r.kind, r.minutes, r.verified])).toEqual([
      ['Bend', 'stretch', 8, true], ['Stretching', 'stretch', 10, false], ['Bend', 'stretch', 10, false], ['Run', 'run', 30, true],
    ])
    expect(await shown()).toEqual(['done', 'done', 'done'])
    points = [exercise('b4', '2026-06-10', '19:00', 9, still, bend)]
    await syncGoogleNow(nadia, later(10))
    expect((await getGoogleConnection(nadia))?.report?.newest).toMatchObject({ title: 'Bend', type: 'STRETCHING', app: 'com.bowerydigital.bend' })
  })

  it('sorts stretches saved earlier as Other, and fills a plan that was made that way', async () => {
    points = [exercise('b1', WEEK, '07:00', 8, still, bend)]
    await connectGoogle(nadia, 'code', 'verifier', at(WEEK))
    await syncGoogleNow(nadia, now)
    await getDb().update(sessions).set({ kind: 'other', title: 'Stretching', verified: false })
    await planBend('other')
    expect(await shown()).toEqual(['planned', 'planned', 'planned'])
    await syncGoogleNow(nadia, later(10))
    expect(await rows()).toMatchObject([{ kind: 'stretch', title: 'Bend', verified: true }])
    expect(await shown()).toEqual(['done', 'planned', 'planned'])
  })
})
