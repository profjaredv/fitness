import { randomUUID } from 'node:crypto'
import { eq, sql } from 'drizzle-orm'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { closeDb, getDb } from '@/db'
import { authSession, authUser, members, plannedSessions, sessions, weeklyScores, plans } from '@/db/schema'
import { pacificInstant } from '@/lib/time'
import { checkInWeek, sendCheckIn } from '@/server/check-ins'
import { getGoals, setGoal } from '@/server/goals'
import { addMember, removeMember, seedAdmin } from '@/server/members'
import {
  addPlanned, clearLeftovers, confirmWeek, copyWeek, createPlan, endPlan, excusePlanned, explainPlanned, getLeftovers, movePlanned,
  passesLeft, removePlanned, setRecovery, undoPlanned,
} from '@/server/plans'
import { closeDueWeeks, closeReopenedWeek, getBoard, getConsistency, getOwnWeek, reopenWeek, setVerifiedOnly } from '@/server/weeks'
import { deleteWorkout, getWorkout, logWorkout, setMatch } from '@/server/workouts'

// Monday, June 8, 2026 starts the main test week.
const WEEK = '2026-06-08'
const NEXT = '2026-06-15'
const at = (date: string, time = '08:00') => pacificInstant(date, time)

let nadia: string
let otis: string

beforeEach(async () => {
  await getDb().execute(sql`truncate auth_user, members, board_settings, auth_rate_limit, auth_verification cascade`)
  await addMember({ name: 'Nadia', email: 'nadia@example.com' })
  await addMember({ name: 'Otis', email: 'otis@example.com' })
  const rows = await getDb().select().from(members)
  nadia = rows.find(m => m.displayName === 'Nadia')!.id
  otis = rows.find(m => m.displayName === 'Otis')!.id
})
afterAll(closeDb)

const run = (weekday: number, title = 'Run') => ({ weekday, title, minutes: 40 })
const plan = (memberId: string, weekdays: number[], extra = {}, now = at(WEEK, '06:00')) =>
  createPlan(memberId, {
    name: 'Half Marathon', kind: 'run', startDate: WEEK, weeks: 3, days: weekdays.map(d => run(d)), ...extra,
  }, now)
const log = (memberId: string, now: Date, extra = {}) =>
  logWorkout(memberId, {
    logId: randomUUID(), kind: 'run', title: '', minutes: 40, rating: 5, distance: null, note: '',
    startedAt: null, plannedId: null, ...extra,
  }, now)
const week = (memberId: string, start = WEEK, now = at(WEEK)) => getOwnWeek(memberId, start, now)

describe('consistency dots', () => {
  const dots = async (id: string, now: Date) =>
    (await getConsistency(WEEK, now)).people.find(p => p.id === id)!.weeks.map(w => ({
      ...w, dots: w.dots.map(d => d.state).join(' '),
    }))

  it('shows trained, missed, planned, and free days, and counts only what is due', async () => {
    await plan(nadia, [1, 2, 5])
    await log(nadia, at(WEEK))
    await log(nadia, at('2026-06-11'), { kind: 'other' })
    const weeks = await dots(nadia, at('2026-06-11', '20:00'))
    expect(weeks.map(w => w.start)).toEqual(['2026-05-25', '2026-06-01', WEEK])
    expect(weeks[2]).toMatchObject({ dots: 'active missed off active planned off off', done: 1, due: 2, active: 2 })
    expect(weeks[0]).toMatchObject({ dots: 'off off off off off off off', due: 0, active: 0 })
    expect((await dots(otis, at('2026-06-11')))[2]!.active).toBe(0)
  })

  it('leaves out everyday walks, and marks self-reported ones once only verified workouts count', async () => {
    await log(nadia, at(WEEK))
    await getDb().insert(sessions).values({
      memberId: nadia, source: 'google', externalId: 'w', kind: 'other', title: 'Walk', startedAt: at('2026-06-09'),
      minutes: 4, verified: true, details: { walk: true },
    })
    expect((await dots(nadia, at('2026-06-10')))[2]!.dots).toBe('active off off off off off off')
    await setVerifiedOnly(true, at('2026-06-01'))
    expect((await dots(nadia, at('2026-06-10')))[2]!.dots).toBe('reported off off off off off off')
  })
})

describe('plans', () => {
  it('creates dated sessions from today on and keeps the week number', async () => {
    await plan(nadia, [1, 3, 5], { startDate: '2026-05-25', weeks: 4 }, at('2026-06-10'))
    const w = await week(nadia)
    expect(w.planned.map(p => p.date)).toEqual(['2026-06-10', '2026-06-12'])
    expect(w.plans).toEqual([{ name: 'Half Marathon', week: 3, weeks: 4 }])
  })

  it('removes one upcoming session, but not a finished or missed one', async () => {
    const id = await plan(nadia, [1, 2, 3, 5])
    await log(nadia, at(WEEK))
    const wed = at('2026-06-10')
    const [mon, tue, today, fri] = (await week(nadia)).planned
    await expect(removePlanned(nadia, mon!.id, at(WEEK))).rejects.toThrow('already settled')
    await expect(removePlanned(nadia, tue!.id, wed)).rejects.toThrow('day is over')
    await removePlanned(nadia, today!.id, wed)
    await removePlanned(nadia, fri!.id, wed)
    expect((await week(nadia)).planned.map(p => p.date)).toEqual(['2026-06-08', '2026-06-09'])
    expect((await week(nadia, NEXT)).planned).toHaveLength(4)
    await expect(endPlan(otis, id, wed)).rejects.toThrow('not found')
  })

  it('removes upcoming sessions when a plan ends, and keeps finished and missed ones', async () => {
    const id = await plan(nadia, [1, 2, 3, 5])
    await log(nadia, at(WEEK))
    // Monday is done, Tuesday was missed, and today is Wednesday.
    await endPlan(nadia, id, at('2026-06-10'))
    expect((await week(nadia)).planned.map(p => p.date)).toEqual(['2026-06-08', '2026-06-09'])
    expect((await week(nadia, NEXT)).planned).toHaveLength(0)
    expect(await getLeftovers(nadia, at('2026-06-10'))).toEqual([])
  })

  it('clears what an ended plan left behind, for its owner only', async () => {
    const id = await plan(nadia, [1, 3, 5], { weeks: 1 })
    const now = at('2026-06-09')
    await expect(clearLeftovers(nadia, id, now)).rejects.toThrow('not found')
    await getDb().update(plans).set({ status: 'archived' })
    expect(await getLeftovers(nadia, now)).toMatchObject([{ id, count: 2 }])
    expect(await getLeftovers(otis, now)).toEqual([])
    await expect(clearLeftovers(otis, id, now)).rejects.toThrow('not found')
    await clearLeftovers(nadia, id, now)
    expect((await week(nadia)).planned.map(p => p.date)).toEqual(['2026-06-08'])
    expect(await getLeftovers(nadia, now)).toEqual([])
  })

  it('copies a week over the next one', async () => {
    await plan(nadia, [1, 3], { weeks: 2 })
    await copyWeek(nadia, WEEK, at(WEEK))
    expect((await week(nadia, NEXT)).planned.map(p => p.date)).toEqual(['2026-06-15', '2026-06-17'])
    await addPlanned(nadia, { title: 'Long run', kind: 'run', date: '2026-06-21', minutes: 90 }, at(WEEK))
    expect((await week(nadia, NEXT)).facts.planned).toBe(3)
  })

  it('confirms next week only, until Sunday at 9 p.m.', async () => {
    await plan(nadia, [1])
    await expect(confirmWeek(nadia, WEEK, at(WEEK))).rejects.toThrow('only confirm next week')
    await expect(confirmWeek(nadia, NEXT, at('2026-06-14', '21:01'))).rejects.toThrow('deadline')
    await confirmWeek(nadia, NEXT, at('2026-06-14', '20:59'))
    expect((await week(nadia, NEXT)).facts.confirmed).toBe(true)
  })

  it('allows one recovery week in any 4', async () => {
    await setRecovery(nadia, NEXT, true, at(WEEK))
    await expect(setRecovery(nadia, '2026-07-06', true, at(WEEK))).rejects.toThrow('one recovery week')
    await setRecovery(nadia, '2026-07-13', true, at(WEEK))
    await expect(setRecovery(nadia, WEEK, true, at(WEEK))).rejects.toThrow('has started')
  })
})

describe('missed sessions', () => {
  it('moves within the week, or into the next one', async () => {
    await plan(nadia, [1, 2], { weeks: 1 })
    const [mon, tue] = (await week(nadia)).planned
    const wed = at('2026-06-10')
    await movePlanned(nadia, mon!.id, '2026-06-11', wed)
    await movePlanned(nadia, tue!.id, '2026-06-16', wed)
    const w = await week(nadia, WEEK, wed)
    expect(w.facts).toMatchObject({ planned: 2, unexplained: 0 })
    expect((await week(nadia, NEXT, wed)).planned).toHaveLength(1)
    await expect(movePlanned(nadia, mon!.id, '2026-06-09', wed)).rejects.toThrow('today or a later day')
  })

  it('gives 2 passes a month and never limits illness', async () => {
    await plan(nadia, [1, 2, 3, 4])
    const p = (await week(nadia)).planned
    await excusePlanned(nadia, p[0]!.id, 'travel', at(WEEK))
    await excusePlanned(nadia, p[1]!.id, 'conflict', at(WEEK))
    expect(await passesLeft(nadia, WEEK)).toBe(0)
    await expect(excusePlanned(nadia, p[2]!.id, 'travel', at(WEEK))).rejects.toThrow('passes')
    await excusePlanned(nadia, p[2]!.id, 'illness', at(WEEK))
    await undoPlanned(nadia, p[0]!.id, at(WEEK))
    expect(await passesLeft(nadia, WEEK)).toBe(1)
  })
})

describe('logging', () => {
  it('saves a repeated log once, even when both arrive together', async () => {
    await plan(nadia, [1, 2])
    const logId = randomUUID()
    const ids = await Promise.all([log(nadia, at(WEEK), { logId }), log(nadia, at(WEEK), { logId })])
    expect(ids[0]).toBe(ids[1])
    expect((await week(nadia)).facts).toMatchObject({ done: 1, load: 200 })
  })

  it('never matches two workouts to one planned session', async () => {
    await plan(nadia, [1, 2])
    await Promise.all([log(nadia, at(WEEK)), log(nadia, at(WEEK)), log(nadia, at(WEEK))])
    expect((await week(nadia)).facts).toMatchObject({ planned: 2, done: 2, minutes: 120, ratedMinutes: 120 })
  })

  it('lets any workout replace a missed one, and gives it back when deleted', async () => {
    await plan(nadia, [1])
    const wed = at('2026-06-10')
    const [mon] = (await week(nadia)).planned
    await explainPlanned(nadia, mon!.id, 'Late meeting', wed)
    const id = await log(nadia, wed, { kind: 'other' })
    expect((await getWorkout(nadia, id))?.match).toBeNull()
    await setMatch(nadia, id, mon!.id, wed)
    expect((await week(nadia, WEEK, wed)).status).toBe('Done')
    await deleteWorkout(nadia, id, wed)
    expect((await week(nadia, WEEK, wed)).planned[0]).toMatchObject({ status: 'missed', note: 'Late meeting' })
  })

  it('rejects a future start', async () => {
    await expect(log(nadia, at(WEEK), { startedAt: at(WEEK, '09:00') })).rejects.toThrow('future')
  })
})

it('stops one member from changing another member\'s data', async () => {
  await plan(nadia, [1, 2])
  const [mon, tue] = (await week(nadia)).planned
  const id = await log(nadia, at(WEEK))
  const wed = at('2026-06-10')
  const notFound = /not found/
  await expect(movePlanned(otis, tue!.id, '2026-06-11', wed)).rejects.toThrow(notFound)
  await expect(excusePlanned(otis, tue!.id, 'illness', wed)).rejects.toThrow(notFound)
  await expect(explainPlanned(otis, tue!.id, 'x', wed)).rejects.toThrow(notFound)
  await expect(undoPlanned(otis, tue!.id, wed)).rejects.toThrow(notFound)
  await expect(removePlanned(otis, tue!.id, wed)).rejects.toThrow(notFound)
  await expect(deleteWorkout(otis, id, wed)).rejects.toThrow(notFound)
  await expect(setMatch(otis, id, null, wed)).rejects.toThrow(notFound)
  expect(await getWorkout(otis, id)).toBeNull()

  // Otis cannot claim Nadia's planned session with his own workout either.
  const his = await log(otis, wed, { plannedId: tue!.id })
  expect((await getWorkout(otis, his))?.match).toBeNull()
  await expect(setMatch(otis, his, tue!.id, wed)).rejects.toThrow('not available')
  expect((await week(nadia, WEEK, wed)).planned.map(p => p.sessionId)).toEqual([id, null])
  expect(mon!.memberId).toBe(nadia)
})

it('hides workout details that a person keeps private', async () => {
  await plan(nadia, [1])
  await log(nadia, at(WEEK), { title: 'Secret hill' })
  const seenBy = async (viewer: string) => (await getBoard(viewer, WEEK, at(WEEK))).find(m => m.id === nadia)!
  expect((await seenBy(nadia)).workouts).toHaveLength(1)
  expect((await seenBy(otis)).workouts).toBeNull()
  expect(JSON.stringify(await getBoard(otis, WEEK, at(WEEK)))).not.toContain('Secret hill')
  await getDb().update(members).set({ showDetails: true }).where(eq(members.id, nadia))
  expect((await seenBy(otis)).workouts?.[0]?.title).toBe('Secret hill')
})

describe('closing a week', () => {
  const noon = at(NEXT, '12:00')

  it('scores the week at Monday noon, once', async () => {
    await plan(nadia, [1, 2, 3, 4])
    await log(nadia, at(WEEK))
    await log(nadia, at('2026-06-09'))
    await log(nadia, at('2026-06-10'))
    const thu = (await week(nadia)).planned[3]!
    await explainPlanned(nadia, thu.id, 'Sore knee', at('2026-06-12'))
    expect(checkInWeek(at('2026-06-13'))).toBeNull()
    expect(checkInWeek(at(NEXT, '11:59'))).toBe(WEEK)
    await sendCheckIn(nadia, WEEK, { wentWell: 'Three runs', changeNextWeek: 'Sleep' }, at(NEXT, '11:59'))

    expect(await closeDueWeeks(at(NEXT, '11:59'))).toBe(0)
    const closed = await Promise.all([closeDueWeeks(noon), closeDueWeeks(noon)])
    expect(closed[0]! + closed[1]!).toBe(1)
    // 18.75 for the plan, 20 for 120 of 150 minutes, 24 for effort, and 12 because the week was not confirmed.
    const [row] = await getDb().select().from(weeklyScores)
    expect(row).toMatchObject({ total: 75, load: 600, done: 3, planned: 4, status: 'locked' })
    expect((await getBoard(nadia, WEEK, noon)).map(m => [m.name, m.rank])).toEqual([['Nadia', 1], ['Otis', null]])
  })

  it('refuses changes after the lock until the admin reopens the week', async () => {
    await plan(nadia, [1])
    await closeDueWeeks(noon)
    const [mon] = (await week(nadia)).planned
    await expect(explainPlanned(nadia, mon!.id, 'Late', noon)).rejects.toThrow('closed')
    await expect(log(nadia, noon, { startedAt: at(WEEK) })).rejects.toThrow('closed')
    await reopenWeek(nadia, WEEK, noon)
    await log(nadia, noon, { startedAt: at(WEEK) })
    await closeReopenedWeek(nadia, WEEK, noon)
    const [saved] = await getDb().select().from(weeklyScores)
    expect(saved).toMatchObject({ done: 1, status: 'locked' })
    expect((await getBoard(otis, WEEK, noon))[0]).toMatchObject({ name: 'Nadia', reopened: true })
    await expect(log(nadia, noon, { startedAt: at(WEEK) })).rejects.toThrow('closed')
  })

  it('pauses an excused week and keeps it out of the baseline', async () => {
    await plan(nadia, [1], { weeks: 4 })
    const [mon] = (await week(nadia)).planned
    await excusePlanned(nadia, mon!.id, 'injury', at(WEEK))
    await log(nadia, at(NEXT))
    await log(nadia, at('2026-06-22'), { rating: 10 })
    expect(await closeDueWeeks(at('2026-06-29', '12:00'))).toBe(3)
    const rows = await getDb().select().from(weeklyScores).orderBy(weeklyScores.weekStart)
    expect(rows.map(r => [r.status, r.total === null])).toEqual([['paused', true], ['locked', false], ['locked', false]])
    expect((await week(nadia, '2026-06-29', at('2026-06-29'))).facts.previousLoads).toEqual([400, 200])
  })
})

describe('weekly goals', () => {
  const goal = { level: 'active' as const, minutes: 80, ageRange: 'over65' as const, purpose: 'Climb a hill', sharePurpose: false }
  const mine = async (start: string, now: Date, viewer = nadia) => (await getBoard(viewer, start, now)).find(m => m.id === nadia)!

  it('applies the first goal to past weeks, and later ones from next Monday', async () => {
    await plan(nadia, [1])
    await log(nadia, at(WEEK))
    const later = at(NEXT, '13:00')
    await closeDueWeeks(later)
    expect((await mine(WEEK, later)).score?.goal).toBeCloseTo(25 * 40 / 150)
    await setGoal(nadia, goal, later)
    await closeDueWeeks(later)
    expect((await mine(WEEK, later)).score?.goal).toBe(12.5)
    await setGoal(nadia, { ...goal, minutes: 60 }, later)
    await closeDueWeeks(later)
    expect((await mine(WEEK, later)).score?.goal).toBe(12.5)
    expect((await mine(NEXT, later)).goal).toBe(80)
    expect((await mine('2026-06-22', at('2026-06-22'))).goal).toBe(60)
    expect(await getGoals(nadia, later)).toMatchObject({ current: { minutes: 80 }, next: { minutes: 60 } })
  })

  it('scores weeks saved with older rules again, but leaves reopened ones', async () => {
    await plan(nadia, [1])
    await log(nadia, at(WEEK))
    const later = at('2026-06-22', '13:00')
    await closeDueWeeks(later)
    const fresh = await getDb().select().from(weeklyScores).orderBy(weeklyScores.weekStart)
    await getDb().update(weeklyScores).set({ rulesVersion: 1, total: 99, goal: null })
    await reopenWeek(nadia, NEXT, later)
    await Promise.all([closeDueWeeks(later), closeDueWeeks(later)])
    const again = await getDb().select().from(weeklyScores).orderBy(weeklyScores.weekStart)
    expect(again[0]).toEqual(fresh[0])
    expect(again[1]).toMatchObject({ status: 'reopened', total: 99 })
  })

  it('never shows an age, and shows a purpose only when it is shared', async () => {
    await plan(nadia, [1])
    await setGoal(nadia, goal, at(WEEK))
    expect((await mine(WEEK, at(WEEK), otis)).purpose).toBeNull()
    expect((await mine(WEEK, at(WEEK))).purpose).toBe('Climb a hill')
    await setGoal(nadia, { ...goal, sharePurpose: true }, at(WEEK))
    expect((await mine(WEEK, at(WEEK), otis)).purpose).toBe('Climb a hill')
    expect(JSON.stringify(await getBoard(otis, WEEK, at(WEEK)))).not.toContain('over65')
  })

  it('counts unplanned workouts, and calls out an easy win from Saturday', async () => {
    await plan(nadia, [1])
    await plan(otis, [1, 2, 3, 4, 5])
    await log(nadia, at(WEEK), { minutes: 30 })
    await log(otis, at('2026-06-10'), { minutes: 90, rating: 1 })
    await log(otis, at('2026-06-11'), { kind: 'other', minutes: 20, rating: 1 })
    const friday = await getBoard(nadia, WEEK, at('2026-06-12'))
    expect(friday.flatMap(m => m.awards)).not.toContain('easy')
    expect(friday.find(m => m.id === otis)).toMatchObject({ minutes: 110, goal: 150 })
    // Otis has more minutes, so an easy win needs Nadia in front.
    await setGoal(otis, { ...goal, minutes: 900 }, at('2026-06-12'))
    const over = await getBoard(nadia, WEEK, at('2026-06-13'))
    expect(over.map(m => [m.name, m.rank, m.awards])).toEqual([['Nadia', 1, ['perfect', 'easy']], ['Otis', 2, ['minutes']]])
  })
})

describe('members', () => {
  it('creates one admin however often the seed runs', async () => {
    expect(await seedAdmin('Boss@Example.com')).toBe('created')
    expect(await seedAdmin('boss@example.com')).toBe('unchanged')
    expect((await getDb().select().from(members)).filter(m => m.isAdmin)).toHaveLength(1)
  })

  it('ends sessions when a member is removed and keeps their history', async () => {
    await log(nadia, at(WEEK))
    const [user] = await getDb().select().from(authUser).where(eq(authUser.email, 'nadia@example.com'))
    await getDb().insert(authSession).values({
      id: 's', token: 't', userId: user!.id, expiresAt: noonLater, createdAt: noonLater, updatedAt: noonLater,
    })
    await removeMember(otis, nadia)
    expect(await getDb().select().from(authSession)).toHaveLength(0)
    expect(await getDb().select().from(sessions)).toHaveLength(1)
    await expect(log(nadia, at(WEEK))).rejects.toThrow('no longer active')
    await expect(removeMember(otis, otis)).rejects.toThrow('yourself')
    await addMember({ name: 'Nadia', email: 'nadia@example.com' })
  })

  it('stops at 6 people and rejects a repeated address', async () => {
    await expect(addMember({ name: 'Twin', email: 'otis@example.com' })).rejects.toThrow('already')
    for (const n of ['a', 'b', 'c', 'd']) await addMember({ name: n, email: `${n}@example.com` })
    await expect(addMember({ name: 'e', email: 'e@example.com' })).rejects.toThrow('full')
  })
})
const noonLater = at('2026-07-01', '12:00')

it('has no planned session left behind by a failed plan', async () => {
  await expect(plan(nadia, [1], { weeks: 1 }, at('2026-06-10'))).rejects.toThrow('no sessions left')
  expect(await getDb().select().from(plannedSessions)).toHaveLength(0)
})
