import { and, asc, desc, eq, gte, inArray, isNull, lt, lte, min, sql } from 'drizzle-orm'
import { getDb, type Tx } from '../db/index.ts'
import { checkIns, members, plannedSessions, plans, sessions, weekCommitments, weeklyScores } from '../db/schema.ts'
import {
  isPaused,
  rankByTotal,
  RULES_VERSION,
  scoreWeek,
  sessionLoad,
  type Status,
  weekStatus,
  type WeekFacts,
  type WeekScore,
} from '../lib/scoring.ts'
import {
  addDays,
  type DateString,
  dayName,
  lockTime,
  pacificDate,
  pacificInstant,
  weekDates,
  weeksBetween,
  weekStartOf,
} from '../lib/time.ts'
import { asMember, UserError } from './guard.ts'

type Planned = typeof plannedSessions.$inferSelect
type Workout = typeof sessions.$inferSelect
export type DayState = 'done' | 'planned' | 'missed' | 'excused' | 'rest'

/** Everything stored about one member's week, plus the numbers that scoring needs. */
async function loadWeek(tx: Tx | ReturnType<typeof getDb>, memberId: string, weekStart: DateString, now: Date) {
  const end = addDays(weekStart, 7)
  const today = pacificDate(now)

  const rows = await tx
    .select({ row: plannedSessions, planName: plans.name, planStart: plans.startDate, planWeeks: plans.weeks })
    .from(plannedSessions)
    .leftJoin(plans, eq(plannedSessions.planId, plans.id))
    .where(
      and(eq(plannedSessions.memberId, memberId), gte(plannedSessions.date, weekStart), lt(plannedSessions.date, end)),
    )
    .orderBy(asc(plannedSessions.date), asc(plannedSessions.title), asc(plannedSessions.id))
  const workouts = await tx
    .select()
    .from(sessions)
    .where(
      and(
        eq(sessions.memberId, memberId),
        gte(sessions.startedAt, pacificInstant(weekStart)),
        lt(sessions.startedAt, pacificInstant(end)),
        isNull(sessions.deletedAt),
        isNull(sessions.duplicateOf),
      ),
    )
    .orderBy(asc(sessions.startedAt))
  const [commitment] = await tx
    .select()
    .from(weekCommitments)
    .where(and(eq(weekCommitments.memberId, memberId), eq(weekCommitments.weekStart, weekStart)))
  const [checkIn] = await tx
    .select({ submittedAt: checkIns.submittedAt })
    .from(checkIns)
    .where(and(eq(checkIns.memberId, memberId), eq(checkIns.weekStart, weekStart)))
  const previous = await tx
    .select({ load: weeklyScores.load })
    .from(weeklyScores)
    .where(
      and(
        eq(weeklyScores.memberId, memberId),
        lt(weeklyScores.weekStart, weekStart),
        inArray(weeklyScores.status, ['locked', 'reopened']),
      ),
    )
    .orderBy(desc(weeklyScores.weekStart))
    .limit(4)

  const planned = rows.map(r => r.row)
  const counted = planned.filter(p => p.status !== 'excused')
  const past = (p: Planned) => p.date < today
  const facts: WeekFacts = {
    planned: counted.length,
    excused: planned.length - counted.length,
    done: counted.filter(p => p.status === 'done').length,
    load: workouts.reduce((sum, w) => sum + sessionLoad(w), 0),
    ratedSessions: workouts.filter(w => w.rating !== null).length,
    previousLoads: previous.map(p => p.load),
    isRecovery: commitment?.isRecovery ?? false,
    confirmed: Boolean(commitment?.lockedAt),
    unexplained: planned.filter(p => p.status === 'planned' && past(p)).length,
    checkInSent: Boolean(checkIn?.submittedAt),
  }
  const missed = counted.filter(
    p => p.status === 'missed' || p.status === 'moved' || (p.status === 'planned' && past(p)),
  ).length

  const planNames = new Map<string, { name: string; week: number; weeks: number }>()
  for (const r of rows) {
    if (!r.row.planId || !r.planName || !r.planStart || !r.planWeeks) continue
    const week = weeksBetween(r.planStart, weekStart) + 1
    planNames.set(r.row.planId, { name: r.planName, week, weeks: r.planWeeks })
  }

  return { planned, workouts, facts, missed, plans: [...planNames.values()] }
}

function dayState(day: Planned[], today: DateString): DayState {
  if (day.length === 0) return 'rest'
  const has = (test: (p: Planned) => boolean) => day.some(test)
  if (has(p => ['missed', 'moved'].includes(p.status) || (p.status === 'planned' && p.date < today))) return 'missed'
  if (has(p => p.status === 'planned')) return 'planned'
  if (has(p => p.status === 'done')) return 'done'
  return 'excused'
}

function describe(status: Status | null, planned: Planned[], missed: number, today: DateString, over: boolean) {
  if (status === null) return 'No sessions are planned for this week.'
  if (status === 'Paused') return 'Every session is excused, so this week has no score and does not break a streak.'
  if (status === 'Done') return 'Every planned session is done.'
  if (over) return `${missed} planned ${missed === 1 ? 'session was' : 'sessions were'} missed.`
  const next = planned.filter(p => p.status === 'planned' && p.date >= today)
  if (next.length === 0) return 'Nothing else is planned this week. An extra session can replace a missed one.'
  const day = next[0]!.date === today ? 'today' : `on ${dayName(next[0]!.date)}`
  return next.length === 1 ? `One session left, ${day}.` : `${next.length} sessions left. The next is ${day}.`
}

export type BoardMember = {
  id: string
  name: string
  color: string
  total: number | null
  rank: number | null
  status: Status | null
  plans: { name: string; week: number; weeks: number }[]
  done: number
  planned: number
  days: DayState[]
  score: WeekScore | null
  reopened: boolean
  note: string
  /** Pounds lifted this week. Null when this person keeps workout details private from the viewer. */
  pounds: number | null
  /** Null when this person keeps workout details private from the viewer. */
  workouts: { id: string; day: string; title: string; minutes: number; rating: number | null; pounds: number | null }[] | null
}

/** The ranked board. Private details are removed here, before anything reaches a screen. */
export async function getBoard(viewerId: string, weekStart: DateString, now: Date): Promise<BoardMember[]> {
  const db = getDb()
  const today = pacificDate(now)
  const people = await db.select().from(members).where(eq(members.active, true)).orderBy(asc(members.createdAt))

  const built = await Promise.all(
    people.map(async m => {
      const week = await loadWeek(db, m.id, weekStart, now)
      const [saved] = await db
        .select()
        .from(weeklyScores)
        .where(and(eq(weeklyScores.memberId, m.id), eq(weeklyScores.weekStart, weekStart)))
      const [first] = await db
        .select({ date: min(plannedSessions.date) })
        .from(plannedSessions)
        .where(eq(plannedSessions.memberId, m.id))

      // Someone who has not planned anything yet is listed, but not scored.
      const started = Boolean(first?.date && first.date < addDays(weekStart, 7))
      const settled = saved && saved.status !== 'reopened' && saved.status !== 'open'
      const score = !started
        ? null
        : settled
          ? saved.total === null
            ? null
            : {
                consistency: saved.consistency!,
                effort: saved.effort!,
                accountability: saved.accountability!,
                total: saved.total,
              }
          : scoreWeek(week.facts)
      const status = weekStatus({ ...week.facts, missed: week.missed })
      const canSee = m.id === viewerId || m.showDetails

      return {
        id: m.id,
        name: m.displayName,
        color: m.color,
        total: score?.total ?? null,
        status,
        plans: week.plans,
        done: week.facts.done,
        planned: week.facts.planned,
        days: weekDates(weekStart).map(d => dayState(week.planned.filter(p => p.date === d), today)),
        score,
        reopened: Boolean(saved?.reopenedAt),
        note: describe(status, week.planned, week.missed, today, today >= addDays(weekStart, 7)),
        pounds: canSee ? week.workouts.reduce((sum, w) => sum + (w.details?.volume ?? 0), 0) : null,
        workouts: canSee
          ? week.workouts.map(w => ({
              id: w.id,
              day: dayName(pacificDate(w.startedAt)).slice(0, 3),
              title: w.title,
              minutes: w.minutes,
              rating: w.rating,
              pounds: w.details?.volume ?? null,
            }))
          : null,
      }
    }),
  )
  return rankByTotal(built)
}

/**
 * Pounds lifted by everyone, for one week and since the board started. The total includes every active member.
 * A person is named only when they share workout details, or to themselves.
 */
export async function getFamilyPounds(viewerId: string, weekStart: DateString) {
  const pounds = sql`(${sessions.details}->>'volume')::numeric`
  const inWeek = and(
    gte(sessions.startedAt, pacificInstant(weekStart)),
    lt(sessions.startedAt, pacificInstant(addDays(weekStart, 7))),
  )
  const rows = await getDb()
    .select({
      id: members.id,
      name: members.displayName,
      color: members.color,
      showDetails: members.showDetails,
      week: sql`coalesce(sum(${pounds}) filter (where ${inWeek}), 0)`.mapWith(Number),
      allTime: sql`coalesce(sum(${pounds}), 0)`.mapWith(Number),
    })
    .from(sessions)
    .innerJoin(members, eq(sessions.memberId, members.id))
    .where(and(eq(members.active, true), isNull(sessions.deletedAt), isNull(sessions.duplicateOf)))
    .groupBy(members.id)
  const lifted = rows.filter(r => r.week > 0).sort((a, b) => b.week - a.week)
  const canSee = (r: (typeof rows)[number]) => r.id === viewerId || r.showDetails
  return {
    week: rows.reduce((sum, r) => sum + r.week, 0),
    allTime: rows.reduce((sum, r) => sum + r.allTime, 0),
    people: lifted.filter(canSee).map(({ id, name, color, week }) => ({ id, name, color, pounds: week })),
    hidden: lifted.some(r => !canSee(r)),
  }
}
export type FamilyPounds = Awaited<ReturnType<typeof getFamilyPounds>>

/** One member's own week, with everything they may see and change. */
export async function getOwnWeek(memberId: string, weekStart: DateString, now: Date) {
  const db = getDb()
  const week = await loadWeek(db, memberId, weekStart, now)
  const [saved] = await db
    .select({ status: weeklyScores.status })
    .from(weeklyScores)
    .where(and(eq(weeklyScores.memberId, memberId), eq(weeklyScores.weekStart, weekStart)))
  const today = pacificDate(now)
  return {
    ...week,
    weekStart,
    isOpen: saved ? ['open', 'reopened'].includes(saved.status) : now < lockTime(weekStart),
    days: weekDates(weekStart).map(d => dayState(week.planned.filter(p => p.date === d), today)),
    status: weekStatus({ ...week.facts, missed: week.missed }),
  }
}
export type OwnWeek = Awaited<ReturnType<typeof getOwnWeek>>

export async function getActivity(viewerId: string, now: Date, limit = 8) {
  const since = pacificInstant(addDays(pacificDate(now), -6))
  const rows = await getDb()
    .select({ workout: sessions, name: members.displayName, showDetails: members.showDetails })
    .from(sessions)
    .innerJoin(members, eq(sessions.memberId, members.id))
    .where(
      and(
        eq(members.active, true),
        gte(sessions.startedAt, since),
        lte(sessions.startedAt, now),
        isNull(sessions.deletedAt),
        isNull(sessions.duplicateOf),
      ),
    )
    .orderBy(desc(sessions.startedAt))
    .limit(limit)
  const today = pacificDate(now)
  return rows.map(({ workout, name, showDetails }) => {
    const date = pacificDate(workout.startedAt)
    return {
      id: workout.id,
      name,
      text:
        showDetails || workout.memberId === viewerId
          ? `finished ${workout.title}, ${workout.minutes}\u00a0min`
          : 'finished a session',
      when: date === today ? 'Today' : dayName(date),
    }
  })
}
export type Activity = Awaited<ReturnType<typeof getActivity>>

const toRow = (week: Awaited<ReturnType<typeof loadWeek>>) => {
  const score = scoreWeek(week.facts)
  return {
    consistency: score?.consistency ?? null,
    effort: score?.effort ?? null,
    accountability: score?.accountability ?? null,
    total: score?.total ?? null,
    status: isPaused(week.facts) ? ('paused' as const) : ('locked' as const),
    planned: week.facts.planned,
    done: week.facts.done,
    load: week.facts.load,
    rulesVersion: RULES_VERSION,
  }
}

/**
 * Saves the score of every finished week that is past Monday at noon and not saved yet.
 * Safe to run at any time and as often as needed. Weeks close oldest first, because each one
 * feeds the next week's baseline.
 */
export async function closeDueWeeks(now: Date) {
  const db = getDb()
  const firsts = await db
    .select({ memberId: plannedSessions.memberId, date: min(plannedSessions.date) })
    .from(plannedSessions)
    .innerJoin(members, eq(plannedSessions.memberId, members.id))
    .where(eq(members.active, true))
    .groupBy(plannedSessions.memberId)

  let closed = 0
  for (const { memberId, date } of firsts) {
    if (!date) continue
    const saved = await db
      .select({ weekStart: weeklyScores.weekStart })
      .from(weeklyScores)
      .where(eq(weeklyScores.memberId, memberId))
    const known = new Set(saved.map(s => s.weekStart))
    for (let week = weekStartOf(date); now >= lockTime(week); week = addDays(week, 7)) {
      if (known.has(week)) continue
      await asMember(memberId, async tx => {
        const row = toRow(await loadWeek(tx, memberId, week, now))
        const added = await tx
          .insert(weeklyScores)
          .values({ memberId, weekStart: week, ...row })
          .onConflictDoNothing()
          .returning({ id: weeklyScores.id })
        closed += added.length
      })
    }
  }
  return closed
}

/** Admin only. The caller checks that. */
export async function reopenWeek(memberId: string, weekStart: DateString, now: Date) {
  await asMember(memberId, async tx => {
    const changed = await tx
      .update(weeklyScores)
      .set({ status: 'reopened', reopenedAt: now })
      .where(
        and(
          eq(weeklyScores.memberId, memberId),
          eq(weeklyScores.weekStart, weekStart),
          inArray(weeklyScores.status, ['locked', 'paused']),
        ),
      )
      .returning({ id: weeklyScores.id })
    if (changed.length === 0) throw new UserError('Only a closed week can be reopened.')
  })
}

/** Admin only. The caller checks that. */
export async function closeReopenedWeek(memberId: string, weekStart: DateString, now: Date) {
  await asMember(memberId, async tx => {
    const row = toRow(await loadWeek(tx, memberId, weekStart, now))
    const changed = await tx
      .update(weeklyScores)
      .set(row)
      .where(
        and(
          eq(weeklyScores.memberId, memberId),
          eq(weeklyScores.weekStart, weekStart),
          eq(weeklyScores.status, 'reopened'),
        ),
      )
      .returning({ id: weeklyScores.id })
    if (changed.length === 0) throw new UserError('That week is not open.')
  })
}

export async function getHistory(memberId: string) {
  return getDb()
    .select()
    .from(weeklyScores)
    .where(eq(weeklyScores.memberId, memberId))
    .orderBy(desc(weeklyScores.weekStart))
    .limit(12)
}

export type { Planned, Workout }
