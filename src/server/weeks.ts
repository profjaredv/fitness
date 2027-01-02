import { and, asc, desc, eq, gte, inArray, isNull, lt, lte, min, sql } from 'drizzle-orm'
import { getDb, type Tx } from '../db/index.ts'
import { activityGoals, boardSettings, checkIns, members, plannedSessions, plans, sessions, weekCommitments, weeklyScores } from '../db/schema.ts'
import {
  earnsPoints,
  isPaused,
  OLDEST_RULES,
  isVerified,
  rankByTotal,
  rulesFor,
  scoreWeek,
  sessionLoad,
  type Status,
  weekGoal,
  weekStatus,
  type WeekFacts,
  type WeekScore,
} from '../lib/scoring.ts'
import { GOAL } from '../lib/goals.ts'
import { type Award, awards, isEasyWin, levelFor, longestStreak, placesGained, pointsEarned, streak, wins } from '../lib/awards.ts'
import { workoutStats } from '../lib/stats.ts'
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
/** 'reported' means done, but nobody has verified it and it earns no points yet. */
export type DayState = 'done' | 'reported' | 'planned' | 'missed' | 'excused' | 'rest'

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

  const [goal] = await tx
    .select({ minutes: activityGoals.minutes })
    .from(activityGoals)
    .where(and(eq(activityGoals.memberId, memberId), lte(activityGoals.fromWeek, weekStart)))
    .orderBy(desc(activityGoals.fromWeek))
    .limit(1)

  const [settings] = await tx.select({ from: boardSettings.verifiedFrom }).from(boardSettings).where(eq(boardSettings.id, 1))
  const rules = rulesFor(weekStart, settings?.from ?? null)

  const planned = rows.map(r => r.row)
  const earning = workouts.filter(w => earnsPoints(w, rules))
  const reported = new Set(
    planned
      .filter(p => p.status === 'done' && !earning.some(w => w.id === p.sessionId))
      .map(p => p.id),
  )
  const counted = planned.filter(p => p.status !== 'excused')
  const past = (p: Planned) => p.date < today
  // An everyday walk is active time only when it was planned, like on the dots.
  const active = earning.filter(w => !w.details?.walk || planned.some(p => p.sessionId === w.id))
  const minutesOf = (list: Workout[]) => list.reduce((sum, w) => sum + w.minutes, 0)
  const facts: WeekFacts = {
    planned: counted.length,
    excused: planned.length - counted.length,
    done: counted.filter(p => p.status === 'done' && !reported.has(p.id)).length,
    load: earning.reduce((sum, w) => sum + sessionLoad(w), 0),
    minutes: minutesOf(active),
    ratedMinutes: minutesOf(active.filter(w => w.rating !== null)),
    goal: goal?.minutes ?? GOAL.default,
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

  return { planned, workouts, active: active.length, facts, missed, rules, reported, plans: [...planNames.values()] }
}

function dayState(day: Planned[], today: DateString, reported: Set<string>): DayState {
  if (day.length === 0) return 'rest'
  const has = (test: (p: Planned) => boolean) => day.some(test)
  if (has(p => ['missed', 'moved'].includes(p.status) || (p.status === 'planned' && p.date < today))) return 'missed'
  if (has(p => p.status === 'planned')) return 'planned'
  if (has(p => reported.has(p.id))) return 'reported'
  if (has(p => p.status === 'done')) return 'done'
  return 'excused'
}

const waiting = (n: number) =>
  n === 0 ? '' : ` ${n === 1 ? 'One session is' : `${n} sessions are`} self-reported and ${n === 1 ? 'needs' : 'need'} a family member to confirm.`

function describe(status: Status | null, planned: Planned[], missed: number, today: DateString, over: boolean, reported: number) {
  if (status === null) return 'No sessions are planned for this week.'
  if (status === 'Paused') return 'Every session is excused, so this week has no score and does not break a streak.'
  if (status === 'Done') return 'Every planned session is done.'
  if (over && missed === 0) return 'The week is over.'
  if (over) return `${missed} planned ${missed === 1 ? 'session was' : 'sessions were'} missed.`
  const next = planned.filter(p => p.status === 'planned' && p.date >= today)
  if (next.length === 0 && reported > 0 && missed === 0) return 'Every planned session is logged.'
  if (next.length === 0) return 'Nothing else is planned this week. An extra session can replace a missed one.'
  const day = next[0]!.date === today ? 'today' : `on ${dayName(next[0]!.date)}`
  return next.length === 1 ? `One session left, ${day}.` : `${next.length} sessions left. The next is ${day}.`
}

export type BoardMember = {
  id: string
  name: string
  color: string
  level: number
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
  /** Miles run this week. Null when private, like the pounds. */
  miles: number | null
  /** Active minutes that count, and the goal for this week. Everyone sees these. */
  minutes: number
  goal: number
  /** What they are training for, or null when they have not shared it. */
  purpose: string | null
  /** Weeks in a row with at least 80% done, finished weeks won, and this week's badges. */
  streak: number
  wins: number
  awards: Award[]
  /** Places gained since last week, or null. */
  gained: number | null
  /** Null when this person keeps workout details private from the viewer. */
  workouts:
    | { id: string; day: string; title: string; rating: number | null; kind: Workout['kind']; stats: string[]; verified: boolean }[]
    | null
  /** This week's planned sessions. Everyone sees these, but never the reason for a missed or excused one. */
  sessions: { id: string; day: string; title: string; minutes: number | null; state: Exclude<DayState, 'rest'> }[]
  /** Self-reported workouts that the viewer can confirm, or has confirmed. Empty for the viewer's own. */
  toConfirm: { id: string; label: string; mine: boolean }[]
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
                goal: saved.goal ?? 0,
                effort: saved.effort!,
                accountability: saved.accountability!,
                total: saved.total,
              }
          : scoreWeek(week.facts)
      const status = weekStatus({ ...week.facts, missed: week.missed })
      const canSee = m.id === viewerId || m.showDetails

      const pounds = week.workouts.reduce((sum, w) => sum + (w.details?.volume ?? 0), 0)
      const miles = week.workouts.reduce((sum, w) => sum + (w.kind === 'run' ? (w.distance ?? 0) : 0), 0)
      // For the badges only. It is taken out again before anything is returned.
      const race = {
        planned: week.facts.planned, done: week.facts.done, pounds, miles, active: week.active, shares: m.showDetails,
        over: today >= addDays(weekStart, 7), paused: isPaused(week.facts),
      }

      const member = {
        id: m.id,
        name: m.displayName,
        color: m.color,
        total: score?.total ?? null,
        status,
        plans: week.plans,
        done: week.facts.done,
        planned: week.facts.planned,
        minutes: week.facts.minutes,
        goal: weekGoal(week.facts),
        purpose: m.id === viewerId || m.sharePurpose ? m.purpose : null,
        days: weekDates(weekStart).map(d => dayState(week.planned.filter(p => p.date === d), today, week.reported)),
        score,
        reopened: Boolean(saved?.reopenedAt),
        note:
          describe(status, week.planned, week.missed, today, today >= addDays(weekStart, 7), week.reported.size) +
          waiting(week.reported.size),
        sessions: week.planned.map(p => ({
          id: p.id,
          day: dayName(p.date).slice(0, 3),
          title: p.title,
          minutes: p.targetMinutes,
          state: dayState([p], today, week.reported) as Exclude<DayState, 'rest'>,
        })),
        toConfirm:
          m.id === viewerId || !(saved ? ['open', 'reopened'].includes(saved.status) : now < lockTime(weekStart))
            ? []
            : week.workouts
                .filter(w => !w.verified && (w.confirmedBy === null || w.confirmedBy === viewerId))
                .map(w => {
                  const day = dayName(pacificDate(w.startedAt))
                  const label = canSee ? `${day}: ${w.title}, ${w.minutes}\u00a0min` : `${day}: a self-reported workout`
                  return { id: w.id, label, mine: w.confirmedBy === viewerId }
                }),
        pounds: canSee ? pounds : null,
        miles: canSee ? miles : null,
        workouts: canSee
          ? week.workouts.map(w => ({
              id: w.id,
              day: dayName(pacificDate(w.startedAt)).slice(0, 3),
              title: w.title,
              kind: w.kind,
              rating: w.rating,
              stats: workoutStats(w),
              verified: isVerified(w),
            }))
          : null,
      }
      return { member, race }
    }),
  )
  const past = await db.select().from(weeklyScores).where(lt(weeklyScores.weekStart, weekStart))
  const active = past.filter(w => built.some(b => b.member.id === w.memberId))
  const before = active.filter(w => w.weekStart === addDays(weekStart, -7))
  const badges = awards(built.map(b => ({ ...b.race, minutes: b.member.minutes, id: b.member.id })))
  const won = wins(active)
  const ranked = rankByTotal(built.map(b => ({ ...b.member, race: b.race })))
  // Early in a week everyone has done little, so an easy lead shows only from Saturday.
  const late = today >= addDays(weekStart, 5)
  const easy = (id: string) => late && isEasyWin(ranked.map(p => ({ ...p, active: p.race.active })), id)
  return ranked.map(({ race, ...m }) => ({
    ...m,
    level: levelFor(pointsEarned(active.filter(w => w.memberId === m.id))).level,
    streak: streak(active.filter(w => w.memberId === m.id), race),
    wins: won.get(m.id) ?? 0,
    awards: [...(badges.get(m.id) ?? []), ...(easy(m.id) ? (['easy'] as const) : [])],
    gained: placesGained(before, m.id, m.rank),
  }))
}

/** 'off' is a rest day, an excused one, or one still to come with nothing planned. */
export type DotState = 'active' | 'reported' | 'planned' | 'missed' | 'off'

/**
 * Three weeks of everyone's training days, ending with `weekStart`. It shows that someone trained and never what
 * they did, so it is the same for every viewer. An everyday walk counts only when it was planned.
 */
export async function getConsistency(weekStart: DateString, now: Date) {
  const db = getDb()
  const today = pacificDate(now)
  const first = addDays(weekStart, -14)
  const end = addDays(weekStart, 7)
  const [people, planned, workouts, verifiedFrom] = await Promise.all([
    db
      .select({ id: members.id, name: members.displayName, color: members.color })
      .from(members)
      .where(eq(members.active, true))
      .orderBy(asc(members.createdAt)),
    db.select().from(plannedSessions).where(and(gte(plannedSessions.date, first), lt(plannedSessions.date, end))),
    db
      .select()
      .from(sessions)
      .where(
        and(
          gte(sessions.startedAt, pacificInstant(first)),
          lt(sessions.startedAt, pacificInstant(end)),
          isNull(sessions.deletedAt),
          isNull(sessions.duplicateOf),
        ),
      ),
    getVerifiedFrom(),
  ])
  const byId = new Map(workouts.map(w => [w.id, w]))

  return {
    people: people.map(person => {
      const mine = planned.filter(p => p.memberId === person.id)
      const used = new Set(mine.map(p => p.sessionId))
      const extra = workouts.filter(w => w.memberId === person.id && !used.has(w.id) && !w.details?.walk)
      return {
        ...person,
        weeks: [0, 7, 14].map(offset => {
          const start = addDays(first, offset)
          const rules = rulesFor(start, verifiedFrom)
          const earns = (w: Workout | undefined) => Boolean(w && earnsPoints(w, rules))
          const week = mine.filter(p => weekStartOf(p.date) === start && p.status !== 'excused')
          const isDone = (p: Planned) => p.status === 'done' && earns(byId.get(p.sessionId ?? ''))
          const dots = weekDates(start).map(date => {
            const day = week.filter(p => p.date === date)
            const others = extra.filter(w => pacificDate(w.startedAt) === date)
            const reported = new Set(day.filter(p => p.status === 'done' && !isDone(p)).map(p => p.id))
            const state = dayState(day, today, reported)
            const dot: DotState =
              day.some(isDone) || others.some(earns)
                ? 'active'
                : reported.size > 0 || others.length > 0
                  ? 'reported'
                  : state === 'missed' || state === 'planned'
                    ? state
                    : 'off'
            return { date, state: dot }
          })
          return {
            start,
            dots,
            done: week.filter(isDone).length,
            due: week.filter(p => p.status !== 'planned' || p.date < today).length,
            active: dots.filter(d => d.state === 'active' || d.state === 'reported').length,
          }
        }),
      }
    }),
  }
}
export type Consistency = Awaited<ReturnType<typeof getConsistency>>

/**
 * Pounds lifted, or miles run, by everyone, for one week and since the board started. The total includes every active member.
 * A person is named only when they share workout details, or to themselves.
 */
export async function getFamilyTotal(what: 'pounds' | 'miles', viewerId: string, weekStart: DateString) {
  const amount =
    what === 'pounds'
      ? sql`(${sessions.details}->>'volume')::numeric`
      : sql`case when ${sessions.kind} = 'run' then ${sessions.distance} end`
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
      week: sql`coalesce(sum(${amount}) filter (where ${inWeek}), 0)`.mapWith(Number),
      allTime: sql`coalesce(sum(${amount}), 0)`.mapWith(Number),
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
    people: lifted.filter(canSee).map(({ id, name, color, week }) => ({ id, name, color, amount: week })),
    hidden: lifted.some(r => !canSee(r)),
  }
}
export type FamilyTotal = Awaited<ReturnType<typeof getFamilyTotal>>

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
    days: weekDates(weekStart).map(d => dayState(week.planned.filter(p => p.date === d), today, week.reported)),
    status: weekStatus({ ...week.facts, missed: week.missed }),
  }
}
export type OwnWeek = Awaited<ReturnType<typeof getOwnWeek>>

export async function getActivity(viewerId: string, now: Date, limit = 8) {
  const since = pacificInstant(addDays(pacificDate(now), -6))
  const rows = await getDb()
    .select({ workout: sessions, name: members.displayName, color: members.color, showDetails: members.showDetails })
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
  return rows.map(({ workout, name, color, showDetails }) => {
    const date = pacificDate(workout.startedAt)
    return {
      id: workout.id,
      name,
      color,
      text:
        showDetails || workout.memberId === viewerId
          ? `finished ${workout.title}, ${workoutStats(workout).join(', ')}`
          : 'finished a session',
      verified: isVerified(workout),
      when: date === today ? 'Today' : dayName(date),
    }
  })
}
export type Activity = Awaited<ReturnType<typeof getActivity>>

const toRow = (week: Awaited<ReturnType<typeof loadWeek>>) => {
  const score = scoreWeek(week.facts)
  return {
    consistency: score?.consistency ?? null,
    goal: score?.goal ?? null,
    effort: score?.effort ?? null,
    accountability: score?.accountability ?? null,
    total: score?.total ?? null,
    status: isPaused(week.facts) ? ('paused' as const) : ('locked' as const),
    planned: week.facts.planned,
    done: week.facts.done,
    load: week.facts.load,
    rulesVersion: week.rules,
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
  await rescoreOldWeeks(now)
  return closed
}

/** Scores finished weeks again when they were saved with older rules. Oldest first, like above. */
async function rescoreOldWeeks(now: Date) {
  const isOld = and(lt(weeklyScores.rulesVersion, OLDEST_RULES), inArray(weeklyScores.status, ['locked', 'paused']))
  const old = await getDb()
    .select({ id: weeklyScores.id, memberId: weeklyScores.memberId, weekStart: weeklyScores.weekStart })
    .from(weeklyScores)
    .innerJoin(members, and(eq(weeklyScores.memberId, members.id), eq(members.active, true)))
    .where(isOld)
    .orderBy(asc(weeklyScores.weekStart))
  for (const { id, memberId, weekStart } of old) {
    await asMember(memberId, async tx => {
      const row = toRow(await loadWeek(tx, memberId, weekStart, now))
      await tx.update(weeklyScores).set(row).where(and(eq(weeklyScores.id, id), isOld))
    })
  }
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

/** What someone has done since they joined, for their own level and trophies. */
export async function getCareer(memberId: string) {
  const db = getDb()
  const [scores, [totals]] = await Promise.all([
    db
      .select({
        memberId: weeklyScores.memberId, weekStart: weeklyScores.weekStart, planned: weeklyScores.planned,
        done: weeklyScores.done, total: weeklyScores.total, status: weeklyScores.status,
      })
      .from(weeklyScores)
      .innerJoin(members, and(eq(weeklyScores.memberId, members.id), eq(members.active, true))),
    db
      .select({
        workouts: sql`count(*)`.mapWith(Number),
        miles: sql`coalesce(sum(case when ${sessions.kind} = 'run' then ${sessions.distance} end), 0)`.mapWith(Number),
        pounds: sql`coalesce(sum((${sessions.details}->>'volume')::numeric), 0)`.mapWith(Number),
      })
      .from(sessions)
      .where(and(eq(sessions.memberId, memberId), isNull(sessions.deletedAt), isNull(sessions.duplicateOf))),
  ])
  const mine = scores.filter(w => w.memberId === memberId)
  return {
    ...totals!,
    perfect: mine.filter(w => w.planned > 0 && w.done >= w.planned).length,
    streak: longestStreak(mine),
    wins: wins(scores).get(memberId) ?? 0,
    points: pointsEarned(mine),
  }
}

export async function getHistory(memberId: string) {
  return getDb()
    .select()
    .from(weeklyScores)
    .where(eq(weeklyScores.memberId, memberId))
    .orderBy(desc(weeklyScores.weekStart))
    .limit(12)
}

/** The Monday from which only verified workouts earn points, or null. */
export async function getVerifiedFrom() {
  const [row] = await getDb().select({ from: boardSettings.verifiedFrom }).from(boardSettings).where(eq(boardSettings.id, 1))
  return row?.from ?? null
}

/** Admin only. The caller checks that. The rule starts next Monday, so that the current week does not change. */
export async function setVerifiedOnly(on: boolean, now: Date) {
  const verifiedFrom = on ? addDays(weekStartOf(pacificDate(now)), 7) : null
  if (on && (await getVerifiedFrom())) return
  await getDb()
    .insert(boardSettings)
    .values({ id: 1, verifiedFrom })
    .onConflictDoUpdate({ target: boardSettings.id, set: { verifiedFrom } })
}

export type { Planned, Workout }
