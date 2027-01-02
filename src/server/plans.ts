import { and, asc, count, eq, gte, inArray, isNull, lt, ne } from 'drizzle-orm'
import { z } from 'zod'
import { getDb, type Tx } from '../db/index.ts'
import { planDays, plannedSessions, plans, sessions, tonalPrograms, weekCommitments } from '../db/schema.ts'
import { type ProgramWorkout, workoutsIn } from '../lib/program.ts'
import { PASSES_PER_MONTH } from '../lib/scoring.ts'
import {
  addDays,
  confirmDeadline,
  type DateString,
  isDate,
  pacificDate,
  weeksBetween,
  weekStartOf,
} from '../lib/time.ts'
import { asMember, assertWeekOpen, UserError } from './guard.ts'

export const dateField = z.string().refine(isDate, 'Choose a date.')
export const kindField = z.enum(['tonal', 'run', 'stretch', 'other'], 'Choose a type.')
const title = z.string().trim().min(1, 'Enter a title.').max(60, 'Keep the title under 60 characters.')
const minutes = z.number().int().min(1).max(600).nullable()

export const planInput = z.object({
  name: z.string().trim().min(1, 'Enter a plan name.').max(60, 'Keep the name under 60 characters.'),
  kind: kindField,
  startDate: dateField,
  weeks: z.number().int().min(1, 'Enter 1 to 52 weeks.').max(52, 'Enter 1 to 52 weeks.'),
  days: z
    .array(z.object({ weekday: z.number().int().min(1).max(7), title, minutes }))
    .min(1, 'Choose at least one day.')
    .max(14),
})

/** Creates the plan and its dated sessions, from today on. A start date in the past sets the week number. */
export function createPlan(
  memberId: string,
  input: z.infer<typeof planInput>,
  now: Date,
  /** Set for a program found on Tonal. The plans it replaces keep this week, and the new one starts on Monday. */
  tonal: { id: string; coach: string | null; replaces: { id: string }[]; schedule?: ProgramWorkout[] } | null = null,
) {
  return asMember(memberId, async tx => {
    for (const old of tonal?.replaces ?? []) {
      await archive(tx, memberId, old.id)
      await tx.delete(plannedSessions).where(
        and(
          eq(plannedSessions.planId, old.id),
          eq(plannedSessions.memberId, memberId),
          gte(plannedSessions.date, addDays(weekStartOf(pacificDate(now)), 7)),
        ),
      )
    }
    const today = pacificDate(now)
    const from = tonal?.replaces.length ? addDays(weekStartOf(today), 7) : today
    const firstWeek = weekStartOf(input.startDate)
    if (input.startDate > addDays(today, 366)) throw new UserError('Choose a start date within the next year.')
    if (addDays(firstWeek, input.weeks * 7) <= today) throw new UserError('That plan would already be over.')

    const [plan] = await tx
      .insert(plans)
      .values({
        memberId,
        name: input.name,
        kind: input.kind,
        source: tonal ? 'tonal' : 'manual',
        tonalProgramId: tonal?.id,
        coach: tonal?.coach,
        followsProgram: Boolean(tonal?.schedule?.length),
        startDate: input.startDate,
        weeks: input.weeks,
      })
      .returning({ id: plans.id })
    const planId = plan!.id
    await tx.insert(planDays).values(
      input.days.map(d => ({ planId, weekday: d.weekday, title: d.title, kind: input.kind, targetMinutes: d.minutes })),
    )

    const dated = []
    const days = input.days.toSorted((a, b) => a.weekday - b.weekday)
    for (let week = 0; week < input.weeks; week++) {
      // The first training day gets the program's first workout of that week, and so on.
      const workouts = workoutsIn(tonal?.schedule ?? [], week + 1)
      for (const [i, d] of days.entries()) {
        const date = addDays(firstWeek, week * 7 + d.weekday - 1)
        const workout = workouts[i]
        if (date < from || date < input.startDate || (workouts.length > 0 && !workout)) continue
        dated.push({
          memberId, planId, date, kind: input.kind,
          title: workout?.title ?? d.title,
          targetMinutes: workout ? workout.minutes : d.minutes,
        })
      }
    }
    if (dated.length === 0) throw new UserError('That plan has no sessions left. Add weeks or choose other days.')
    await tx.insert(plannedSessions).values(dated)
    return planId
  })
}

/** Sessions from today on that nobody has done. Earlier days and finished sessions stay, because they count. */
const upcoming = (memberId: string, now: Date) =>
  and(
    eq(plannedSessions.memberId, memberId),
    gte(plannedSessions.date, pacificDate(now)),
    isNull(plannedSessions.sessionId),
    ne(plannedSessions.status, 'moved'),
  )

/** Stops a plan and removes its upcoming sessions, today's included. */
export const endPlan = (memberId: string, planId: string, now: Date) =>
  asMember(memberId, async tx => {
    await archive(tx, memberId, planId)
    await tx.delete(plannedSessions).where(and(eq(plannedSessions.planId, planId), upcoming(memberId, now)))
  })

async function archive(tx: Tx, memberId: string, planId: string) {
  const ended = await tx
    .update(plans)
    .set({ status: 'archived' })
    .where(and(eq(plans.id, planId), eq(plans.memberId, memberId), eq(plans.status, 'active')))
    .returning({ id: plans.id })
  if (ended.length === 0) throw new UserError('That plan was not found.')
}

/** Ended plans that still have upcoming sessions, such as one that a Tonal program replaces from next Monday. */
export const getLeftovers = (memberId: string, now: Date) =>
  getDb()
    .select({ id: plans.id, name: plans.name, count: count() })
    .from(plans)
    .innerJoin(plannedSessions, eq(plannedSessions.planId, plans.id))
    .where(and(eq(plans.memberId, memberId), eq(plans.status, 'archived'), upcoming(memberId, now)))
    .groupBy(plans.id)
    .orderBy(asc(plans.createdAt))

export const clearLeftovers = (memberId: string, planId: string, now: Date) =>
  asMember(memberId, async tx => {
    const [plan] = await tx
      .select({ id: plans.id })
      .from(plans)
      .where(and(eq(plans.id, planId), eq(plans.memberId, memberId), eq(plans.status, 'archived')))
    if (!plan) throw new UserError('That plan was not found.')
    await tx.delete(plannedSessions).where(and(eq(plannedSessions.planId, planId), upcoming(memberId, now)))
  })

/** Plans made before the board knew the program's own workouts, which can still take over their names. */
export async function getProgramUpdates(memberId: string, now: Date) {
  const rows = await getDb()
    .select({ id: plans.id, name: plans.name, startDate: plans.startDate, weeks: plans.weeks, schedule: tonalPrograms.schedule })
    .from(plans)
    .innerJoin(tonalPrograms, eq(plans.tonalProgramId, tonalPrograms.id))
    .where(and(eq(plans.memberId, memberId), eq(plans.status, 'active'), eq(plans.followsProgram, false)))
  const over = (p: (typeof rows)[number]) => addDays(weekStartOf(p.startDate), p.weeks * 7) <= pacificDate(now)
  return rows.filter(p => p.schedule.length > 0 && !over(p)).map(({ id, name }) => ({ id, name }))
}

type Row = typeof plannedSessions.$inferSelect

/** Pairs each session of a plan with the program's workout for it: the first session of a week gets the first workout. */
async function pairWorkouts(tx: Tx, planId: string, startDate: DateString, schedule: ProgramWorkout[]) {
  const rows: Row[] = await tx
    .select()
    .from(plannedSessions)
    .where(eq(plannedSessions.planId, planId))
    .orderBy(asc(plannedSessions.date), asc(plannedSessions.id))
  const perWeek = (await tx.select({ id: planDays.id }).from(planDays).where(eq(planDays.planId, planId))).length
  const weeks = Map.groupBy(rows, r => weekStartOf(r.date))
  return [...weeks].flatMap(([week, own], n) => {
    // A plan made midweek has no sessions for the days that were already over, so its first week starts partway.
    const skipped = n === 0 ? Math.max(0, perWeek - own.length) : 0
    const workouts = workoutsIn(schedule, weeksBetween(startDate, week) + 1)
    return own.map((row, i) => ({ row, workout: workouts[i + skipped] }))
  })
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

/**
 * Replaces the plan's name with the workout's own name on sessions that were never given another one. A finished
 * session takes the name of the workout that was done. `current` connects a plan that was typed in by hand to the
 * same program on Tonal. Only names and minutes change, so scores stay the same.
 */
export function nameSessions(memberId: string, current: { id: string; name: string; startDate: DateString } | null) {
  return asMember(memberId, async tx => {
    const active = await tx
      .select()
      .from(plans)
      .where(and(eq(plans.memberId, memberId), eq(plans.kind, 'tonal'), eq(plans.status, 'active')))
    for (const plan of active) {
      let programId = plan.tonalProgramId
      if (!programId && current && same(plan.name, current.name) && weekStartOf(plan.startDate) === current.startDate) {
        programId = current.id
        await tx.update(plans).set({ tonalProgramId: programId }).where(eq(plans.id, plan.id))
      }
      const [program] = programId ? await tx.select().from(tonalPrograms).where(eq(tonalPrograms.id, programId)) : []
      const schedule = program?.schedule ?? []
      let kept = 0
      for (const { row, workout } of await pairWorkouts(tx, plan.id, plan.startDate, schedule)) {
        if (!same(row.title, plan.name)) {
          if (row.status === 'planned') kept++
          continue
        }
        const [done] = row.sessionId
          ? await tx.select({ title: sessions.title, source: sessions.source }).from(sessions).where(eq(sessions.id, row.sessionId))
          : []
        const title = done?.source === 'tonal' ? done.title : workout?.title
        if (!title || title === row.title) continue
        await tx
          .update(plannedSessions)
          .set({ title, targetMinutes: row.targetMinutes ?? workout?.minutes ?? null })
          .where(eq(plannedSessions.id, row.id))
      }
      // Someone who named their own sessions is still asked before those change.
      if (schedule.length > 0 && kept === 0 && !plan.followsProgram) {
        await tx.update(plans).set({ followsProgram: true }).where(eq(plans.id, plan.id))
      }
    }
  })
}

/** Gives a plan's coming sessions the names and minutes of the program's workouts. Days and counts stay the same. */
export function followProgram(memberId: string, planId: string, now: Date) {
  return asMember(memberId, async tx => {
    const [plan] = await tx
      .select({ startDate: plans.startDate, schedule: tonalPrograms.schedule })
      .from(plans)
      .innerJoin(tonalPrograms, eq(plans.tonalProgramId, tonalPrograms.id))
      .where(and(eq(plans.id, planId), eq(plans.memberId, memberId), eq(plans.status, 'active')))
    if (!plan || plan.schedule.length === 0) throw new UserError('That program was not found.')
    for (const { row, workout } of await pairWorkouts(tx, planId, plan.startDate, plan.schedule)) {
      if (!workout || row.status !== 'planned' || row.date < pacificDate(now)) continue
      await tx
        .update(plannedSessions)
        .set({ title: workout.title, targetMinutes: workout.minutes })
        .where(eq(plannedSessions.id, row.id))
    }
    await tx.update(plans).set({ followsProgram: true }).where(eq(plans.id, planId))
  })
}

export function getPlans(memberId: string) {
  return getDb()
    .select()
    .from(plans)
    .where(and(eq(plans.memberId, memberId), eq(plans.status, 'active')))
    .orderBy(asc(plans.createdAt))
}

function assertNotStarted(weekStart: DateString, now: Date) {
  if (pacificDate(now) >= weekStart) {
    throw new UserError('That week has started. Move, excuse, or explain its sessions instead.')
  }
}

async function findPlanned(tx: Tx, memberId: string, id: string) {
  const [row] = await tx
    .select()
    .from(plannedSessions)
    .where(and(eq(plannedSessions.id, id), eq(plannedSessions.memberId, memberId)))
  if (!row) throw new UserError('That session was not found.')
  return row
}

/** Finds a session that is not done, moved, or excused, in a week that can still change. */
async function findUnfinished(tx: Tx, memberId: string, id: string, now: Date) {
  const row = await findPlanned(tx, memberId, id)
  await assertWeekOpen(tx, memberId, weekStartOf(row.date), now)
  if (!['planned', 'missed'].includes(row.status)) throw new UserError('That session is already settled.')
  return row
}

export const plannedInput = z.object({ title, kind: kindField, date: dateField, minutes })

export function addPlanned(memberId: string, input: z.infer<typeof plannedInput>, now: Date) {
  return asMember(memberId, async tx => {
    assertNotStarted(weekStartOf(input.date), now)
    const [{ n } = { n: 0 }] = await tx
      .select({ n: count() })
      .from(plannedSessions)
      .where(and(eq(plannedSessions.memberId, memberId), eq(plannedSessions.date, input.date)))
    if (n >= 5) throw new UserError('That day already has 5 sessions.')
    // An added session belongs to the person's plan of the same kind, so that it shows under that plan's name.
    const [plan] = await tx
      .select({ id: plans.id })
      .from(plans)
      .where(and(eq(plans.memberId, memberId), eq(plans.status, 'active'), eq(plans.kind, input.kind)))
      .orderBy(asc(plans.createdAt))
      .limit(1)
    await tx.insert(plannedSessions).values({
      memberId,
      planId: plan?.id ?? null,
      date: input.date,
      title: input.title,
      kind: input.kind,
      targetMinutes: input.minutes,
    })
  })
}

export function editPlanned(memberId: string, id: string, input: Omit<z.infer<typeof plannedInput>, 'kind'>, now: Date) {
  return asMember(memberId, async tx => {
    const row = await findUnfinished(tx, memberId, id, now)
    assertNotStarted(weekStartOf(row.date), now)
    if (weekStartOf(input.date) !== weekStartOf(row.date)) throw new UserError('Choose a day in the same week.')
    await tx
      .update(plannedSessions)
      .set({ title: input.title, date: input.date, targetMinutes: input.minutes })
      .where(eq(plannedSessions.id, id))
  })
}

/** Takes one session off the plan, from today on. A missed session stays, so it still has to be explained. */
export function removePlanned(memberId: string, id: string, now: Date) {
  return asMember(memberId, async tx => {
    const row = await findPlanned(tx, memberId, id)
    if (row.sessionId || row.status === 'moved') throw new UserError('That session is already settled.')
    if (row.date < pacificDate(now)) throw new UserError('That day is over. Move, excuse, or explain the session instead.')
    await tx.delete(plannedSessions).where(eq(plannedSessions.id, id))
  })
}

/** Replaces next week's sessions with a copy of this week's. */
export function copyWeek(memberId: string, from: DateString, now: Date) {
  return asMember(memberId, async tx => {
    const to = addDays(from, 7)
    assertNotStarted(to, now)
    const source = await tx
      .select({ row: plannedSessions, plan: plans })
      .from(plannedSessions)
      .leftJoin(plans, eq(plannedSessions.planId, plans.id))
      .where(
        and(
          eq(plannedSessions.memberId, memberId),
          gte(plannedSessions.date, from),
          lt(plannedSessions.date, to),
          ne(plannedSessions.status, 'moved'),
        ),
      )
    const copies = source
      .filter(({ plan }) => !plan || (plan.status === 'active' && addDays(weekStartOf(plan.startDate), plan.weeks * 7) > to))
      .map(({ row }) => ({
        memberId,
        planId: row.planId,
        date: addDays(row.date, 7),
        title: row.title,
        kind: row.kind,
        targetMinutes: row.targetMinutes,
      }))
    if (copies.length === 0) throw new UserError('There is nothing to copy into the next week.')
    await tx.delete(plannedSessions).where(
      and(
        eq(plannedSessions.memberId, memberId),
        gte(plannedSessions.date, to),
        lt(plannedSessions.date, addDays(to, 7)),
        eq(plannedSessions.status, 'planned'),
      ),
    )
    await tx.insert(plannedSessions).values(copies)
  })
}

/**
 * Moves a session to another day. In the same week it is still the same planned session.
 * Into the next week, this week still counts it as planned and not done, but it needs no explanation.
 */
export function movePlanned(memberId: string, id: string, date: DateString, now: Date) {
  return asMember(memberId, async tx => {
    const row = await findUnfinished(tx, memberId, id, now)
    const from = weekStartOf(row.date)
    const to = weekStartOf(date)
    if (date === row.date) throw new UserError('Choose a different day.')
    if (date < pacificDate(now)) throw new UserError('Choose today or a later day.')
    if (to === from) {
      await tx
        .update(plannedSessions)
        .set({ date, status: 'planned', reason: null, note: null })
        .where(eq(plannedSessions.id, id))
      return
    }
    if (to !== addDays(from, 7)) throw new UserError('Choose a day in the same week or the next one.')
    await tx.update(plannedSessions).set({ status: 'moved', reason: null, note: null }).where(eq(plannedSessions.id, id))
    await tx.insert(plannedSessions).values({
      memberId,
      planId: row.planId,
      date,
      title: row.title,
      kind: row.kind,
      targetMinutes: row.targetMinutes,
    })
  })
}

export const excuseReasons = { illness: 'Illness', injury: 'Injury', travel: 'Travel', conflict: 'Other conflict' } as const
export const reasonField = z.enum(['illness', 'injury', 'travel', 'conflict'], 'Choose a reason.')
const passReasons = ['travel', 'conflict']

async function passesUsed(tx: Tx | ReturnType<typeof getDb>, memberId: string, date: DateString) {
  const monthStart = `${date.slice(0, 7)}-01`
  const nextMonth = `${addDays(monthStart, 32).slice(0, 7)}-01`
  const [row] = await tx
    .select({ n: count() })
    .from(plannedSessions)
    .where(
      and(
        eq(plannedSessions.memberId, memberId),
        eq(plannedSessions.status, 'excused'),
        inArray(plannedSessions.reason, passReasons),
        gte(plannedSessions.date, monthStart),
        lt(plannedSessions.date, nextMonth),
      ),
    )
  return row?.n ?? 0
}

export const passesLeft = async (memberId: string, date: DateString) =>
  Math.max(0, PASSES_PER_MONTH - (await passesUsed(getDb(), memberId, date)))

export function excusePlanned(memberId: string, id: string, reason: z.infer<typeof reasonField>, now: Date) {
  return asMember(memberId, async tx => {
    const row = await findUnfinished(tx, memberId, id, now)
    if (passReasons.includes(reason) && (await passesUsed(tx, memberId, row.date)) >= PASSES_PER_MONTH) {
      throw new UserError(`Both passes for that month are used. You can move or explain the session instead.`)
    }
    await tx.update(plannedSessions).set({ status: 'excused', reason, note: null }).where(eq(plannedSessions.id, id))
  })
}

export const noteField = z.string().trim().min(1, 'Write a few words.').max(300, 'Keep it under 300 characters.')

export function explainPlanned(memberId: string, id: string, note: string, now: Date) {
  return asMember(memberId, async tx => {
    const row = await findUnfinished(tx, memberId, id, now)
    if (row.date >= pacificDate(now)) throw new UserError('You can explain a session after its day has passed.')
    await tx.update(plannedSessions).set({ status: 'missed', note }).where(eq(plannedSessions.id, id))
  })
}

/** Takes back an excuse or an explanation. */
export function undoPlanned(memberId: string, id: string, now: Date) {
  return asMember(memberId, async tx => {
    const row = await findPlanned(tx, memberId, id)
    await assertWeekOpen(tx, memberId, weekStartOf(row.date), now)
    if (!['excused', 'missed'].includes(row.status)) throw new UserError('There is nothing to undo.')
    await tx
      .update(plannedSessions)
      .set({ status: 'planned', reason: null, note: null })
      .where(eq(plannedSessions.id, id))
  })
}

export function confirmWeek(memberId: string, weekStart: DateString, now: Date) {
  return asMember(memberId, async tx => {
    if (weekStart !== addDays(weekStartOf(pacificDate(now)), 7)) throw new UserError('You can only confirm next week.')
    if (now > confirmDeadline(weekStart)) throw new UserError('The deadline was Sunday at 9 p.m.')
    const [{ n } = { n: 0 }] = await tx
      .select({ n: count() })
      .from(plannedSessions)
      .where(
        and(
          eq(plannedSessions.memberId, memberId),
          gte(plannedSessions.date, weekStart),
          lt(plannedSessions.date, addDays(weekStart, 7)),
        ),
      )
    if (n === 0) throw new UserError('Add at least one session first.')
    await tx
      .insert(weekCommitments)
      .values({ memberId, weekStart, lockedAt: now })
      .onConflictDoUpdate({ target: [weekCommitments.memberId, weekCommitments.weekStart], set: { lockedAt: now } })
  })
}

export function setRecovery(memberId: string, weekStart: DateString, on: boolean, now: Date) {
  return asMember(memberId, async tx => {
    assertNotStarted(weekStart, now)
    if (on) {
      const near = await tx
        .select({ weekStart: weekCommitments.weekStart })
        .from(weekCommitments)
        .where(
          and(
            eq(weekCommitments.memberId, memberId),
            eq(weekCommitments.isRecovery, true),
            ne(weekCommitments.weekStart, weekStart),
            gte(weekCommitments.weekStart, addDays(weekStart, -21)),
            lt(weekCommitments.weekStart, addDays(weekStart, 22)),
          ),
        )
      if (near.length > 0) throw new UserError('You can mark one recovery week in any 4 weeks.')
    }
    await tx
      .insert(weekCommitments)
      .values({ memberId, weekStart, isRecovery: on })
      .onConflictDoUpdate({ target: [weekCommitments.memberId, weekCommitments.weekStart], set: { isRecovery: on } })
  })
}
