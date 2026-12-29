import { randomUUID } from 'node:crypto'
import { eq, sql } from 'drizzle-orm'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { closeDb, getDb } from '@/db'
import { jobRuns, members, sessions, tonalConnections } from '@/db/schema'
import { pacificInstant } from '@/lib/time'
import { openToken, sealToken } from '@/lib/tonal/token-box'
import { addMember } from '@/server/members'
import { createPlan, followProgram, getProgramUpdates } from '@/server/plans'
import { dismissProgram, dueSync, getNewProgram, getProgramReport, runDueSync, syncEveryone, syncNow } from '@/server/sync'
import { disconnectTonal, setTonalEnabled } from '@/server/tonal'
import { closeDueWeeks, getOwnWeek } from '@/server/weeks'
import { getUnrated, getWorkout, logWorkout, matchToday, setMatch, splitCopy, updateWorkout } from '@/server/workouts'

const WEEK = '2026-06-08'
const at = (date: string, time = '08:00') => pacificInstant(date, time)
const now = at('2026-06-10', '20:00')
const later = (minutes: number) => new Date(now.getTime() + minutes * 60_000)
const fast = { pauseMs: 0 }
let nadia: string
let otis: string
let logged: string[]

// Plays Tonal for any number of invented accounts.
type Reply = [status: number, body: unknown]
let calls: string[]
let refreshes: number
let activities: Record<string, unknown[]>
let override: (path: string) => Reply | undefined
const program = {
  programId: 'prog-1', programName: 'Strong Start', coachName: 'Coach Rowan',
  programWeek: 2, programDay: 1, programWeeks: 4, programWorkoutsPerWeek: 3,
}
let summary: unknown

const activity = (id: string, date: string, time = '07:00', extra = {}) => ({
  id, timestamp: at(date, time).toISOString(), duration: 2400, activityType: 'Internal', name: 'Upper Body',
  completed: true, isInProgram: true, deletedAt: null, totalVolume: 9000.4, deviceId: 'private-device', ...extra,
})
const imported = (id: string, date: string, time: string, extra = {}) => ({
  id, timestamp: at(date, time).toISOString(), duration: 1800, activityType: 'External',
  externalWorkoutType: 'OutdoorRunning', source: 'Apple Health', ...extra,
})

const connect = (memberId: string, user: string) => {
  const { sealed, keyVersion } = sealToken(`${user}-token-0`, memberId)
  return getDb().insert(tonalConnections).values({
    memberId, tonalUserId: user, encryptedRefreshToken: sealed, keyVersion, connectedAt: at(WEEK),
  })
}
const connection = async (memberId: string) =>
  (await getDb().select().from(tonalConnections).where(eq(tonalConnections.memberId, memberId)))[0]
const rows = () => getDb().select().from(sessions).orderBy(sessions.startedAt)
const plan = (memberId: string, weekdays: number[], extra = {}) =>
  createPlan(memberId, {
    name: 'My lifting', kind: 'tonal', startDate: WEEK, weeks: 4,
    days: weekdays.map(weekday => ({ weekday, title: 'Lift', minutes: null })), ...extra,
  }, at(WEEK, '05:00'))
const log = (memberId: string, startedAt: Date, extra = {}) =>
  logWorkout(memberId, {
    logId: randomUUID(), kind: 'tonal', title: '', minutes: 40, rating: 7, distance: null, note: 'Felt good',
    startedAt, plannedId: null, ...extra,
  }, now)

beforeEach(async () => {
  await getDb().execute(sql`truncate auth_user, members, board_settings, job_runs, tonal_programs cascade`)
  await addMember({ name: 'Nadia', email: 'nadia@example.com' })
  await addMember({ name: 'Otis', email: 'otis@example.com' })
  const people = await getDb().select().from(members)
  nadia = people.find(m => m.displayName === 'Nadia')!.id
  otis = people.find(m => m.displayName === 'Otis')!.id
  vi.stubEnv('TOKEN_ENCRYPTION_KEY', Buffer.alloc(32, 7).toString('base64'))
  await connect(nadia, 'tonal-n')
  calls = []
  refreshes = 0
  activities = { 'tonal-n': [], 'tonal-o': [] }
  override = () => undefined
  summary = program
  logged = []
  vi.spyOn(console, 'error').mockImplementation((...args) => void logged.push(args.join(' ')))
  vi.stubGlobal('fetch', vi.fn<typeof fetch>(async (input, init) => {
    const url = String(input)
    const path = url.includes('auth0') ? 'refresh' : url.replace('https://api.tonal.com/v6', '')
    calls.push(path)
    if (path !== 'refresh') expect(init?.method).toBe('GET')
    const special = override(path)
    if (special) return Response.json(special[1], { status: special[0] })
    if (path === 'refresh') {
      const token = JSON.parse(String(init?.body)).refresh_token as string
      return Response.json({ id_token: 'id-token', refresh_token: `${token.split('-token')[0]}-token-${++refreshes}` })
    }
    const list = /^\/users\/([\w-]+)\/activity-summaries$/.exec(path)
    if (list) return Response.json(activities[list[1]!])
    if (path.includes('workout-summaries')) return Response.json(summary)
    return Response.json({}, { status: 404 })
  }))
})
afterEach(() => {
  // Whatever happened, nothing private may reach a log.
  expect(logged.join()).not.toMatch(/token-\d|id-token|example\.com|tonal-n|private/)
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})
afterAll(closeDb)

describe('syncing', () => {
  it('adds each workout once, matches it, and keeps only the fields it needs', async () => {
    await plan(nadia, [1, 3])
    activities['tonal-n'] = [activity('a1', WEEK), activity('a2', '2026-06-10'), activity('old', '2026-05-01')]
    expect(await syncEveryone(now, fast)).toEqual({ people: 1, added: 2, failed: 0 })
    expect(await syncEveryone(later(30), fast)).toEqual({ people: 1, added: 0, failed: 0 })
    const saved = await rows()
    expect(saved.map(s => [s.externalId, s.minutes, s.kind, s.rating])).toEqual([
      ['a1', 40, 'tonal', null], ['a2', 40, 'tonal', null],
    ])
    expect(saved[0]!.details).toEqual({
      volume: 9000, inProgram: true,
      program: { id: 'prog-1', name: 'Strong Start', coach: 'Coach Rowan', week: 2, day: 1, weeks: 4, perWeek: 3 },
    })
    expect(JSON.stringify(saved)).not.toContain('private-device')
    expect((await getOwnWeek(nadia, WEEK, now)).facts).toMatchObject({ planned: 2, done: 2, ratedSessions: 0 })
    // The second sync asked for no details again.
    expect(calls.filter(c => c.includes('workout-summaries'))).toHaveLength(2)
  })

  it('saves each new refresh token before using it', async () => {
    await syncEveryone(now, fast)
    await syncEveryone(later(1), fast)
    const row = await connection(nadia)
    expect(openToken(row!.encryptedRefreshToken, row!.keyVersion, nadia)).toBe('tonal-n-token-2')
    expect(row).toMatchObject({ status: 'connected', syncingSince: null, lastError: null, lastSyncedAt: later(1) })
    override = path => (path.includes('activity') ? [500, {}] : undefined)
    await syncEveryone(later(2), fast)
    const after = await connection(nadia)
    expect(openToken(after!.encryptedRefreshToken, after!.keyVersion, nadia)).toBe('tonal-n-token-3')
    expect(after).toMatchObject({ lastError: 'activities: 500', lastSyncedAt: later(1), syncingSince: null })
  })

  it('keeps ratings and matches when a workout changes, and respects deletions', async () => {
    await plan(nadia, [1])
    activities['tonal-n'] = [activity('a1', WEEK)]
    await syncEveryone(now, fast)
    const [first] = await rows()
    await updateWorkout(nadia, first!.id, { kind: 'run', title: 'Changed', minutes: 600, rating: 8, distance: null, note: 'Hi' }, now)
    activities['tonal-n'] = [activity('a1', WEEK, '07:00', { duration: 3000, name: 'Lower Body' })]
    await syncEveryone(later(30), fast)
    const [second] = await rows()
    expect(second).toMatchObject({ kind: 'tonal', title: 'Lower Body', minutes: 50, rating: 8 })
    expect(second!.details).toMatchObject({ note: 'Hi', program: { id: 'prog-1' } })
    activities['tonal-n'] = [activity('a1', WEEK, '07:00', { deletedAt: now.toISOString() })]
    await syncEveryone(later(60), fast)
    expect((await getOwnWeek(nadia, WEEK, now)).facts).toMatchObject({ done: 0, load: 0 })
  })

  it('leaves a closed week alone', async () => {
    await plan(nadia, [1])
    const tuesday = at('2026-06-16')
    await closeDueWeeks(tuesday)
    activities['tonal-n'] = [activity('a1', WEEK)]
    await syncEveryone(tuesday, fast)
    expect((await getOwnWeek(nadia, WEEK, tuesday)).facts.done).toBe(0)
    expect(await getUnrated(nadia, tuesday)).toHaveLength(0)
  })

  it('records a changed shape and leaves saved data alone', async () => {
    activities['tonal-n'] = [activity('a1', WEEK)]
    await syncEveryone(now, fast)
    activities['tonal-n'] = [activity('a1', WEEK, '07:00', { duration: 'private words' }), activity('a2', WEEK)]
    expect((await syncEveryone(later(30), fast)).failed).toBe(1)
    expect((await connection(nadia))!.lastError).toBe('activities: unexpected answer in duration')
    expect((await rows()).map(r => [r.externalId, r.minutes])).toEqual([['a1', 40]])
  })

  it('does not save anything for someone who disconnects during the sync', async () => {
    activities['tonal-n'] = [activity('a1', WEEK)]
    let gone: Promise<void> | undefined
    override = path => {
      if (path.includes('activity')) gone = disconnectTonal(nadia)
      return undefined
    }
    const slow = globalThis.fetch
    vi.stubGlobal('fetch', async (...args: Parameters<typeof fetch>) => {
      const res = await slow(...args)
      await gone
      return res
    })
    await syncEveryone(now, fast)
    expect(await rows()).toHaveLength(0)
    expect(await connection(nadia)).toBeUndefined()
  })
})

describe('problems', () => {
  it('stops everyone until the next night after a 429', async () => {
    await connect(otis, 'tonal-o')
    override = path => (path.includes('activity') ? [429, {}] : undefined)
    await syncEveryone(now, fast)
    expect(calls).toEqual(['refresh', '/users/tonal-n/activity-summaries'])
    override = () => undefined
    await expect(syncNow(otis, later(60), fast)).rejects.toThrow('until tomorrow')
    expect(await runDueSync(later(60), fast)).toBeNull()
    expect(calls).toHaveLength(2)
    expect(await runDueSync(at('2026-06-11', '02:00'), fast)).toMatchObject({ people: 2, failed: 0 })
  })

  it('asks for a new sign-in when the token ends, and still syncs the others', async () => {
    await connect(otis, 'tonal-o')
    activities['tonal-o'] = [activity('o1', WEEK)]
    let first = true
    override = path => {
      if (path !== 'refresh' || !first) return undefined
      first = false
      return [403, { error: 'invalid_grant' }]
    }
    expect(await syncEveryone(now, fast)).toEqual({ people: 2, added: 1, failed: 1 })
    expect((await connection(nadia))!.status).toBe('reconnect_needed')
    expect(await syncEveryone(later(30), fast)).toMatchObject({ people: 1 })
  })

  it('contacts nobody while Tonal is off', async () => {
    await setTonalEnabled(false)
    await syncEveryone(now, fast)
    expect(await runDueSync(now, fast)).toBeNull()
    await expect(syncNow(nadia, now, fast)).rejects.toThrow('turned Tonal off')
    expect(calls).toHaveLength(0)
  })

  it('limits Sync now to once every 15 minutes, even for taps sent together', async () => {
    const taps = await Promise.allSettled([1, 2, 3].map(() => syncNow(nadia, now, fast)))
    expect(taps.filter(t => t.status === 'fulfilled')).toHaveLength(1)
    await expect(syncNow(nadia, later(14), fast)).rejects.toThrow('every 15 minutes')
    await syncNow(nadia, later(15), fast)
    expect(refreshes).toBe(2)
  })
})

describe('the hourly job', () => {
  it('is due nightly from 2 a.m. and again on Monday from 11 a.m.', () => {
    expect(dueSync(at('2026-06-09', '01:59'))).toBeNull()
    expect(dueSync(at('2026-06-09', '02:00'))).toEqual({ job: 'tonal-sync', period: '2026-06-09' })
    expect(dueSync(at('2026-06-08', '10:59'))!.job).toBe('tonal-sync')
    expect(dueSync(at('2026-06-08', '11:00'))).toEqual({ job: 'tonal-sync-monday', period: '2026-06-08' })
  })

  it('runs once a night, even when started twice', async () => {
    const runs = await Promise.all([runDueSync(now, fast), runDueSync(now, fast)])
    expect(runs.filter(Boolean)).toHaveLength(1)
    expect(await runDueSync(later(60), fast)).toBeNull()
    expect((await getDb().select().from(jobRuns)).map(r => r.status)).toEqual(['succeeded'])
  })
})

describe('copies of the same workout', () => {
  it('counts a hand-logged Tonal workout once and keeps its rating, note, and match', async () => {
    await plan(nadia, [1, 3])
    const id = await log(nadia, at(WEEK, '18:00'))
    activities['tonal-n'] = [activity('a1', WEEK, '07:00')]
    await syncEveryone(now, fast)
    expect(await getWorkout(nadia, id)).toBeNull()
    const { facts, workouts } = await getOwnWeek(nadia, WEEK, now)
    expect(facts).toMatchObject({ planned: 2, done: 1, load: 280 })
    const found = await getWorkout(nadia, workouts[0]!.id)
    expect(found!.workout).toMatchObject({ source: 'tonal', rating: 7, details: { note: 'Felt good' } })
    expect(found!.copies.map(c => c.id)).toEqual([id])

    await splitCopy(nadia, id, now)
    expect((await getOwnWeek(nadia, WEEK, now)).facts).toMatchObject({ done: 2, load: 560 })
    await syncEveryone(later(30), fast)
    expect((await getOwnWeek(nadia, WEEK, now)).facts.done).toBe(2)
  })

  it('merges a log saved after the sync, and shows the record that counts', async () => {
    await plan(nadia, [1, 3])
    activities['tonal-n'] = [activity('a1', WEEK)]
    await syncEveryone(now, fast)
    const id = await log(nadia, at(WEEK, '07:05'))
    expect((await getWorkout(nadia, id))!.workout.source).toBe('tonal')
    expect((await getOwnWeek(nadia, WEEK, now)).facts).toMatchObject({ done: 1, load: 280 })
  })

  it('pairs two logs with two Tonal workouts, and no more than that', async () => {
    await log(nadia, at(WEEK, '12:00'))
    await log(nadia, at(WEEK, '20:00'))
    activities['tonal-n'] = [activity('a1', WEEK, '07:00')]
    await syncEveryone(now, fast)
    expect((await getOwnWeek(nadia, WEEK, now)).workouts).toHaveLength(2)
    activities['tonal-n']!.push(activity('a2', WEEK, '17:00'))
    await syncEveryone(later(30), fast)
    expect((await getOwnWeek(nadia, WEEK, now)).workouts.map(w => w.source)).toEqual(['tonal', 'tonal'])
  })

  it('prefers Tonal over an import that overlaps it, and keeps a separate run', async () => {
    await plan(nadia, [1], { kind: 'run', name: 'Runs' })
    activities['tonal-n'] = [
      imported('i1', WEEK, '07:05', { externalWorkoutType: 'TraditionalStrengthTraining' }),
      activity('a1', WEEK, '07:00'),
      imported('i2', WEEK, '18:00'),
      activity('a2', '2026-06-09', '07:00', { completed: false }),
    ]
    await syncEveryone(now, fast)
    const { workouts, facts } = await getOwnWeek(nadia, WEEK, now)
    expect(workouts.map(w => [w.externalId, w.kind, w.title])).toEqual([
      ['a1', 'tonal', 'Upper Body'], ['i2', 'run', 'Outdoor Running'],
    ])
    expect(facts.done).toBe(1)
  })

  it('never lets one member split or see another member\'s copy', async () => {
    const id = await log(nadia, at(WEEK, '07:00'))
    activities['tonal-n'] = [activity('a1', WEEK)]
    await syncEveryone(now, fast)
    await expect(splitCopy(otis, id, now)).rejects.toThrow()
    const [w] = (await getOwnWeek(nadia, WEEK, now)).workouts
    expect(await getWorkout(otis, w!.id)).toBeNull()
    await expect(setMatch(otis, w!.id, null, now)).rejects.toThrow('not found')
  })
})

describe('the Tonal program', () => {
  it('offers the program, and creates a plan with its coach and week', async () => {
    activities['tonal-n'] = [activity('a1', WEEK)]
    await syncEveryone(now, fast)
    const found = await getNewProgram(nadia, now)
    expect(found).toMatchObject({ name: 'Strong Start', perWeek: 3, startDate: '2026-06-01', replaces: [] })
    expect(await getNewProgram(otis, now)).toBeNull()
    await createPlan(nadia, {
      name: found!.name, kind: 'tonal', startDate: found!.startDate, weeks: 4,
      days: [{ weekday: 5, title: 'Lift', minutes: null }],
    }, now, found)
    expect((await getOwnWeek(nadia, WEEK, now)).plans).toEqual([{ name: 'Strong Start', week: 2, weeks: 4 }])
    expect(await getNewProgram(nadia, now)).toBeNull()
  })

  it('counts a workout from today toward a plan made after it, but not an earlier one', async () => {
    activities['tonal-n'] = [activity('a1', WEEK), activity('a2', '2026-06-10')]
    await syncEveryone(now, fast)
    await createPlan(nadia, {
      name: 'Strong Start', kind: 'tonal', startDate: WEEK, weeks: 4,
      days: [3, 5].map(weekday => ({ weekday, title: 'Lift', minutes: null })),
    }, now)
    await matchToday(nadia, now)
    expect((await getOwnWeek(nadia, WEEK, now)).planned.map(p => p.status)).toEqual(['done', 'planned'])
  })

  const full = {
    name: 'Strong Start', weeks: 4, workoutsPerWeek: 2,
    workouts: [{ id: 'w1', title: 'Push Power' }, { id: 'w2', title: 'Leg Day' }],
    programWorkouts: [
      { workoutId: 'w2', programWeek: 2, programDay: 3, workoutTitle: 'D2A', duration: 2700 },
      { workoutId: 'w1', programWeek: 2, programDay: 1, workoutTitle: 'D1A', duration: 1800 },
      { workoutId: 'w1', programWeek: 2, programDay: 1, workoutTitle: 'D1B', duration: 9999 },
      { workoutId: 'w9', programWeek: 3, programDay: 1, workoutTitle: 'D1A', duration: 1800 },
      { odd: true },
    ],
  }

  it('puts the workouts of the program on the chosen days', async () => {
    activities['tonal-n'] = [activity('a1', WEEK)]
    override = path => (path === '/programs/prog-1' ? [200, full] : undefined)
    await syncEveryone(now, fast)
    await syncEveryone(later(30), fast)
    expect(calls.filter(c => c.startsWith('/programs/'))).toHaveLength(1)
    const found = await getNewProgram(nadia, now)
    await createPlan(nadia, {
      name: 'Strong Start', kind: 'tonal', startDate: found!.startDate, weeks: 4,
      days: [6, 4].map(weekday => ({ weekday, title: 'Strong Start', minutes: null })),
    }, now, found)
    const shown = async (week: string) => (await getOwnWeek(nadia, week, now)).planned.map(p => [p.date, p.title, p.targetMinutes])
    expect(await shown(WEEK)).toEqual([['2026-06-11', 'Push Power', 30], ['2026-06-13', 'Leg Day', 45]])
    expect(await shown('2026-06-15')).toEqual([['2026-06-18', 'Workout 1', 30]])
    expect(await shown('2026-06-22')).toHaveLength(2)
    expect(await getProgramUpdates(nadia, now)).toEqual([])
  })

  it('offers the workouts to a plan that was made without them', async () => {
    activities['tonal-n'] = [activity('a1', WEEK)]
    await syncEveryone(now, fast)
    const found = await getNewProgram(nadia, now)
    expect(found!.schedule).toEqual([])
    const id = await createPlan(nadia, {
      name: 'Strong Start', kind: 'tonal', startDate: found!.startDate, weeks: 4,
      days: [4, 6].map(weekday => ({ weekday, title: 'Lift', minutes: null })),
    }, now, found)
    override = path => (path === '/programs/prog-1' ? [200, full] : undefined)
    await syncEveryone(later(60), fast)
    expect(await getProgramUpdates(nadia, now)).toEqual([])
    await syncEveryone(later(25 * 60), fast)
    expect(await getProgramUpdates(nadia, now)).toEqual([{ id, name: 'Strong Start' }])
    await expect(followProgram(otis, id, now)).rejects.toThrow('not found')
    await followProgram(nadia, id, now)
    expect((await getOwnWeek(nadia, WEEK, now)).planned.map(p => p.title)).toEqual(['Push Power', 'Leg Day'])
    expect(await getProgramUpdates(nadia, now)).toEqual([])
  })

  it('replaces the plan name with the workout names once Tonal sends them', async () => {
    activities['tonal-n'] = [activity('a1', WEEK)]
    await syncEveryone(now, fast)
    const found = await getNewProgram(nadia, now)
    // Made on Wednesday, so Monday's workout is already over.
    await createPlan(nadia, {
      name: 'Strong Start', kind: 'tonal', startDate: found!.startDate, weeks: 4,
      days: [1, 4].map(weekday => ({ weekday, title: 'Strong Start', minutes: null })),
    }, now, found)
    const names = async () => (await getOwnWeek(nadia, WEEK, now)).planned.map(p => p.title)
    expect(await names()).toEqual(['Strong Start'])
    expect(await getProgramReport(nadia, now)).toMatchObject({ count: 0, names: [] })
    // Sync now asks again right away.
    override = path => (path === '/programs/prog-1' ? [200, full] : undefined)
    await syncNow(nadia, later(30), fast)
    expect(await names()).toEqual(['Leg Day'])
    expect(await getProgramReport(nadia, now)).toMatchObject({ name: 'Strong Start', names: ['Push Power', 'Leg Day'] })
    expect(await getProgramUpdates(nadia, now)).toEqual([])
  })

  it('connects a plan typed in by hand, and leaves names that the person chose', async () => {
    const days = (title: string) => [1, 3].map(weekday => ({ weekday, title, minutes: null }))
    await plan(nadia, [], { name: 'strong start', startDate: '2026-06-01', days: [...days('strong start'), { weekday: 5, title: 'Arms', minutes: 20 }] })
    override = path => (path === '/programs/prog-1' ? [200, full] : undefined)
    activities['tonal-n'] = [activity('a1', WEEK)]
    await syncEveryone(now, fast)
    // Monday was done, so it takes the name of the workout itself.
    expect((await getOwnWeek(nadia, WEEK, now)).planned.map(p => p.title)).toEqual(['Upper Body', 'Leg Day', 'Arms'])
    expect(await getNewProgram(nadia, now)).toBeNull()
  })

  it('stops for everyone when Tonal refuses the program', async () => {
    activities['tonal-n'] = [activity('a1', WEEK)]
    override = path => (path.startsWith('/programs/') ? [403, {}] : undefined)
    expect(await syncEveryone(now, fast)).toMatchObject({ failed: 1 })
    expect(await rows()).toHaveLength(1)
  })

  it('replaces the old plan from next Monday, so this week does not change', async () => {
    await plan(nadia, [1, 3, 5])
    activities['tonal-n'] = [activity('a1', WEEK)]
    await syncEveryone(now, fast)
    const found = await getNewProgram(nadia, now)
    expect(found!.replaces.map(p => p.name)).toEqual(['My lifting'])
    await createPlan(nadia, {
      name: found!.name, kind: 'tonal', startDate: found!.startDate, weeks: 4,
      days: [{ weekday: 2, title: 'Lift', minutes: null }],
    }, now, found)
    expect((await getOwnWeek(nadia, WEEK, now)).planned).toHaveLength(3)
    expect((await getOwnWeek(nadia, '2026-06-15', now)).planned.map(p => p.date)).toEqual(['2026-06-16'])
  })

  it('stays quiet about a dismissed program, and asks again about a new one', async () => {
    activities['tonal-n'] = [activity('a1', WEEK)]
    await syncEveryone(now, fast)
    await dismissProgram(nadia, 'prog-1')
    expect(await getNewProgram(nadia, now)).toBeNull()
    summary = { ...program, programId: 'prog-2', programName: 'Next Level', programWeek: 1 }
    activities['tonal-n']!.push(activity('a2', '2026-06-10'))
    await syncEveryone(later(30), fast)
    expect((await getNewProgram(nadia, now))!.name).toBe('Next Level')
  })

  it('uses the fallback address and the program itself for missing details', async () => {
    activities['tonal-n'] = [activity('a1', WEEK)]
    summary = { programId: 'prog-1', programWeeks: 0 }
    override = path => {
      if (path.startsWith('/users/') && path.includes('workout-summaries')) return [404, {}]
      if (path === '/programs/prog-1') return [200, { name: 'Strong Start', weeks: 4, workoutsPerWeek: 3 }]
      return undefined
    }
    await syncEveryone(now, fast)
    expect(await getNewProgram(nadia, now)).toMatchObject({ name: 'Strong Start', weeks: 4, perWeek: 3, coach: null })
  })
})
