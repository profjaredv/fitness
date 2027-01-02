import { and, asc, desc, eq, gte, inArray, isNull, lt, ne, or } from 'drizzle-orm'
import { z } from 'zod'
import { getDb, type Tx } from '../db/index.ts'
import { plannedSessions, sessions } from '../db/schema.ts'
import { isStretchName, pickMatch, sameWorkout, sourceOrder } from '../lib/matching.ts'
import { isVerified } from '../lib/scoring.ts'
import { addDays, lockTime, pacificDate, pacificInstant, weekStartOf } from '../lib/time.ts'
import { asMember, assertWeekOpen, UserError } from './guard.ts'
import { kindField } from './plans.ts'

const kindTitles = { tonal: 'Tonal workout', run: 'Run', stretch: 'Stretch', other: 'Workout' } as const

export const workoutInput = z.object({
  kind: kindField,
  title: z.string().trim().max(60, 'Keep the title under 60 characters.'),
  minutes: z.number('Enter the minutes.').int().min(1, 'Enter 1 to 600 minutes.').max(600, 'Enter 1 to 600 minutes.'),
  rating: z.number('Choose an effort rating.').int().min(1).max(10),
  distance: z.number().positive('Enter a distance above 0.').max(500).nullable(),
  pounds: z.number().int('Enter whole pounds.').min(1).max(200_000, 'Enter 200,000 pounds or less.').nullish(),
  note: z.string().trim().max(500, 'Keep the note under 500 characters.'),
})
type WorkoutInput = z.infer<typeof workoutInput>

const fields = (input: WorkoutInput) => ({
  kind: input.kind,
  title: input.title || kindTitles[input.kind],
  minutes: input.minutes,
  rating: input.rating,
  distance: input.distance,
  details:
    input.note || input.pounds
      ? { ...(input.note && { note: input.note }), ...(input.pounds && { volume: input.pounds }) }
      : null,
})

async function findWorkout(tx: Tx, memberId: string, id: string, now: Date) {
  const [row] = await tx
    .select()
    .from(sessions)
    .where(
      and(
        eq(sessions.id, id),
        eq(sessions.memberId, memberId),
        isNull(sessions.deletedAt),
        isNull(sessions.duplicateOf),
      ),
    )
  if (!row) throw new UserError('That workout was not found.')
  await assertWeekOpen(tx, memberId, weekStartOf(pacificDate(row.startedAt)), now)
  return row
}

/** Planned sessions in the workout's week that nothing counts toward yet. */
function openSessions(tx: Tx | ReturnType<typeof getDb>, memberId: string, startedAt: Date) {
  const week = weekStartOf(pacificDate(startedAt))
  return tx
    .select()
    .from(plannedSessions)
    .where(
      and(
        eq(plannedSessions.memberId, memberId),
        gte(plannedSessions.date, week),
        lt(plannedSessions.date, addDays(week, 7)),
        inArray(plannedSessions.status, ['planned', 'missed']),
      ),
    )
    .orderBy(asc(plannedSessions.date))
}

type Workout = typeof sessions.$inferSelect

async function claim(tx: Tx, planned: { id: string; planId: string | null }, sessionId: string) {
  await tx.update(plannedSessions).set({ status: 'done', sessionId }).where(eq(plannedSessions.id, planned.id))
  await tx.update(sessions).set({ planId: planned.planId }).where(eq(sessions.id, sessionId))
}

const claimedBy = (tx: Tx, memberId: string, sessionId: string) =>
  tx
    .select()
    .from(plannedSessions)
    .where(and(eq(plannedSessions.memberId, memberId), eq(plannedSessions.sessionId, sessionId)))

/** Planned sessions in the workout's week that only a self-reported workout counts toward. */
async function heldByUnverified(tx: Tx, workout: Workout) {
  const week = weekStartOf(pacificDate(workout.startedAt))
  const rows = await tx
    .select({ planned: plannedSessions, by: sessions })
    .from(plannedSessions)
    .innerJoin(sessions, eq(plannedSessions.sessionId, sessions.id))
    .where(
      and(
        eq(plannedSessions.memberId, workout.memberId),
        gte(plannedSessions.date, week),
        lt(plannedSessions.date, addDays(week, 7)),
        eq(plannedSessions.status, 'done'),
      ),
    )
  return rows.filter(r => !isVerified(r.by)).map(r => r.planned)
}

/**
 * Counts a workout toward a planned session, unless it already counts toward one. A verified workout can take
 * the place of a self-reported one. The caller checks that the week is open.
 */
export async function autoMatch(tx: Tx, workout: Workout, preferredId: string | null = null) {
  if ((await claimedBy(tx, workout.memberId, workout.id)).length > 0) return
  const open = [
    ...(await openSessions(tx, workout.memberId, workout.startedAt)),
    ...(isVerified(workout) ? await heldByUnverified(tx, workout) : []),
  ].filter(p => !workout.details?.walk || /\b(walk|walking|hike|steps)\b/i.test(p.title))
    // A stretch also fills an "Other" session that is named like one.
    .map(p => (workout.kind === 'stretch' && p.kind === 'other' && isStretchName(p.title) ? { ...p, kind: 'stretch' as const } : p))
  const match =
    open.find(p => p.id === preferredId) ??
    pickMatch({ date: pacificDate(workout.startedAt), kind: workout.kind }, open)
  if (!match) return
  if (match.sessionId) await tx.update(sessions).set({ planId: null }).where(eq(sessions.id, match.sessionId))
  await claim(tx, match, workout.id)
}

/**
 * Looks for other records of the same workout and keeps the best one. The kept record takes over the rating,
 * distance, note, and planned session. Returns the record that counts now.
 */
export async function mergeCopies(tx: Tx, workout: Workout): Promise<Workout> {
  const day = 86_400_000
  const near = await tx
    .select()
    .from(sessions)
    .where(
      and(
        eq(sessions.memberId, workout.memberId),
        ne(sessions.id, workout.id),
        gte(sessions.startedAt, new Date(workout.startedAt.getTime() - day)),
        lt(sessions.startedAt, new Date(workout.startedAt.getTime() + day)),
        isNull(sessions.deletedAt),
        isNull(sessions.duplicateOf),
      ),
    )
  const distance = (w: Workout) => Math.abs(w.startedAt.getTime() - workout.startedAt.getTime())
  const candidates = near
    .map(other => ({ other, same: sameWorkout(workout, other) }))
    .filter(c => c.same !== null)
    .sort((a, b) => Number(a.same === 'day') - Number(b.same === 'day') || distance(a.other) - distance(b.other))

  let current = workout
  for (const { other, same } of candidates) {
    // Between two records from Google Health, a measured one wins.
    const order = (w: Workout) => sourceOrder[w.source] * 2 + Number(!w.verified)
    const [keep, copy] = order(current) < order(other) ? [current, other] : [other, current]
    if (same === 'day') {
      // Two logs on a day with one recorded workout: only one of them can be its copy.
      const [taken] = await tx
        .select({ id: sessions.id })
        .from(sessions)
        .where(and(eq(sessions.duplicateOf, keep.id), eq(sessions.source, 'manual'), isNull(sessions.deletedAt)))
      if (taken) continue
    }
    if ((await claimedBy(tx, workout.memberId, keep.id)).length > 0) await release(tx, workout.memberId, copy.id)
    else await tx.update(plannedSessions).set({ sessionId: keep.id }).where(eq(plannedSessions.sessionId, copy.id))
    await tx
      .update(sessions)
      .set({ duplicateOf: keep.id })
      .where(or(eq(sessions.id, copy.id), eq(sessions.duplicateOf, copy.id)))
    const [kept] = await tx
      .update(sessions)
      .set({
        rating: keep.rating ?? copy.rating,
        distance: keep.distance ?? copy.distance,
        planId: keep.planId ?? copy.planId,
        // Someone who confirmed one record confirmed the workout.
        confirmedBy: keep.confirmedBy ?? copy.confirmedBy,
        details: { ...copy.details, ...keep.details },
      })
      .where(eq(sessions.id, keep.id))
      .returning()
    if (keep.id !== current.id) return kept!
    current = kept!
  }
  return current
}

/** Takes a workout off the board because Tonal deleted it. Copies logged elsewhere count again. */
export async function dropSynced(tx: Tx, workout: Workout, now: Date) {
  await release(tx, workout.memberId, workout.id)
  await tx.update(sessions).set({ deletedAt: now }).where(eq(sessions.id, workout.id))
  const copies = await tx
    .update(sessions)
    .set({ duplicateOf: null })
    .where(and(eq(sessions.duplicateOf, workout.id), isNull(sessions.deletedAt)))
    .returning()
  for (const copy of copies) await autoMatch(tx, copy)
}

/** Counts today's workouts toward a plan that was made after them. */
export function matchToday(memberId: string, now: Date) {
  return asMember(memberId, async tx => {
    const today = pacificDate(now)
    const mine = await tx
      .select()
      .from(sessions)
      .where(
        and(
          eq(sessions.memberId, memberId),
          gte(sessions.startedAt, pacificInstant(today)),
          isNull(sessions.deletedAt),
          isNull(sessions.duplicateOf),
        ),
      )
      .orderBy(asc(sessions.startedAt))
    for (const workout of mine) {
      if ((await claimedBy(tx, memberId, workout.id)).length > 0) continue
      // Only today's sessions, so that a workout from before the plan cannot use up a later one.
      if (workout.details?.walk) continue
      const open = (await openSessions(tx, memberId, workout.startedAt)).filter(p => p.date === today)
      const match = pickMatch({ date: today, kind: workout.kind }, open)
      if (match) await claim(tx, match, workout.id)
    }
  })
}

/** Undoes a merge. The two are never merged again. */
export function splitCopy(memberId: string, copyId: string, now: Date) {
  return asMember(memberId, async tx => {
    const [copy] = await tx
      .select()
      .from(sessions)
      .where(and(eq(sessions.id, copyId), eq(sessions.memberId, memberId), isNull(sessions.deletedAt)))
    if (!copy?.duplicateOf) throw new UserError('That workout already counts.')
    await assertWeekOpen(tx, memberId, weekStartOf(pacificDate(copy.startedAt)), now)
    const [kept] = await tx.select().from(sessions).where(eq(sessions.id, copy.duplicateOf))
    // Nobody does two workouts at once, so a separated copy cannot count as measured, and a confirmation
    // that came from the copy goes back with it.
    if (kept && copy.confirmedBy && kept.confirmedBy === copy.confirmedBy) {
      await tx.update(sessions).set({ confirmedBy: null }).where(eq(sessions.id, kept.id))
    }
    const [back] = await tx
      .update(sessions)
      .set({ duplicateOf: null, countsSeparately: true, planId: null, verified: false })
      .where(eq(sessions.id, copyId))
      .returning()
    await autoMatch(tx, back!)
  })
}

/** Frees the planned session that this workout counted toward. An earlier explanation comes back. */
async function release(tx: Tx, memberId: string, sessionId: string) {
  for (const row of await claimedBy(tx, memberId, sessionId)) {
    await tx
      .update(plannedSessions)
      .set({ status: row.note ? 'missed' : 'planned', sessionId: null })
      .where(eq(plannedSessions.id, row.id))
  }
}

/**
 * Saves a workout and matches it to a planned session. `logId` comes from the phone,
 * so sending the same log twice saves it once.
 */
export function logWorkout(
  memberId: string,
  input: WorkoutInput & { logId: string; startedAt: Date | null; plannedId: string | null },
  now: Date,
) {
  return asMember(memberId, async tx => {
    const [existing] = await tx
      .select({ id: sessions.id, duplicateOf: sessions.duplicateOf })
      .from(sessions)
      .where(
        and(eq(sessions.memberId, memberId), eq(sessions.source, 'manual'), eq(sessions.externalId, input.logId)),
      )
    if (existing) return existing.duplicateOf ?? existing.id

    const startedAt = input.startedAt ?? new Date(now.getTime() - input.minutes * 60_000)
    if (startedAt > now) throw new UserError('The start time is in the future.')
    await assertWeekOpen(tx, memberId, weekStartOf(pacificDate(startedAt)), now)

    const [saved] = await tx
      .insert(sessions)
      .values({
        memberId,
        source: 'manual',
        externalId: input.logId,
        startedAt,
        ...fields(input),
      })
      .returning()
    const counted = await mergeCopies(tx, saved!)
    await autoMatch(tx, counted, input.plannedId)
    return counted.id
  })
}

export function updateWorkout(memberId: string, id: string, input: WorkoutInput, now: Date) {
  return asMember(memberId, async tx => {
    const workout = await findWorkout(tx, memberId, id, now)
    const { rating, distance, note } = input
    const byHand = workout.source === 'manual'
    // The name, type, and minutes of a synced workout come from its app. So does a distance that Google Health measured.
    const changes = byHand
      ? fields(input)
      : {
          rating,
          distance: workout.source === 'google' ? (workout.distance ?? distance) : distance,
          details: { ...workout.details, note },
        }
    // A confirmation covers what the other person saw, so a different workout needs a new one.
    const different =
      byHand &&
      (input.minutes !== workout.minutes || input.kind !== workout.kind || (input.title || workout.title) !== workout.title ||
        input.distance !== workout.distance || (input.pounds ?? null) !== (workout.details?.volume ?? null))
    await tx.update(sessions).set({ ...changes, ...(different && { confirmedBy: null }) }).where(eq(sessions.id, id))
  })
}

/** Counts the workout toward another planned session, or toward none. Any kind can replace any kind. */
export function setMatch(memberId: string, id: string, plannedId: string | null, now: Date) {
  return asMember(memberId, async tx => {
    const workout = await findWorkout(tx, memberId, id, now)
    await release(tx, memberId, id)
    await tx.update(sessions).set({ planId: null }).where(eq(sessions.id, id))
    if (plannedId) {
      const target = (await openSessions(tx, memberId, workout.startedAt)).find(p => p.id === plannedId)
      if (!target) throw new UserError('That planned session is not available.')
      await claim(tx, target, id)
    }
  })
}

export function deleteWorkout(memberId: string, id: string, now: Date) {
  return asMember(memberId, async tx => {
    await findWorkout(tx, memberId, id, now)
    await release(tx, memberId, id)
    await tx.update(sessions).set({ deletedAt: now }).where(eq(sessions.id, id))
  })
}

/** Another family member vouches for a workout that no device measured, or takes that back. */
export async function setConfirmed(viewerId: string, workoutId: string, on: boolean, now: Date) {
  const [found] = await getDb().select({ memberId: sessions.memberId }).from(sessions).where(eq(sessions.id, workoutId))
  if (!found) throw new UserError('That workout was not found.')
  if (found.memberId === viewerId) throw new UserError('Someone else has to confirm your workout.')
  await asMember(found.memberId, async tx => {
    const workout = await findWorkout(tx, found.memberId, workoutId, now)
    if (workout.verified) throw new UserError('That workout is already verified.')
    if (on ? workout.confirmedBy : workout.confirmedBy !== viewerId) return
    const [updated] = await tx
      .update(sessions)
      .set({ confirmedBy: on ? viewerId : null })
      .where(eq(sessions.id, workoutId))
      .returning()
    if (on) await autoMatch(tx, updated!)
  })
}

/** One of the member's own workouts, with the planned sessions it could count toward. */
export async function getWorkout(memberId: string, id: string) {
  const db = getDb()
  const [workout] = await db
    .select()
    .from(sessions)
    .where(
      and(
        eq(sessions.id, id),
        eq(sessions.memberId, memberId),
        isNull(sessions.deletedAt),
        isNull(sessions.duplicateOf),
      ),
    )
  if (!workout) return null
  const copies = await db
    .select()
    .from(sessions)
    .where(and(eq(sessions.duplicateOf, id), eq(sessions.memberId, memberId), isNull(sessions.deletedAt)))
  const [match] = await db
    .select()
    .from(plannedSessions)
    .where(and(eq(plannedSessions.memberId, memberId), eq(plannedSessions.sessionId, id)))
  return { workout, copies, match: match ?? null, open: await openSessions(db, memberId, workout.startedAt) }
}

export async function getRecentWorkouts(memberId: string, limit: number) {
  return getDb()
    .select()
    .from(sessions)
    .where(and(eq(sessions.memberId, memberId), isNull(sessions.deletedAt), isNull(sessions.duplicateOf)))
    .orderBy(desc(sessions.startedAt))
    .limit(limit)
}

/** Workouts that still need an effort rating, in weeks that have not closed. */
export async function getUnrated(memberId: string, now: Date) {
  const recent = await getRecentWorkouts(memberId, 30)
  const waiting = recent.filter(w => w.rating === null && now < lockTime(weekStartOf(pacificDate(w.startedAt))))
  if (!waiting.some(w => w.details?.walk)) return waiting
  // An everyday walk is worth rating only when it was planned.
  const planned = await getDb()
    .select({ id: plannedSessions.sessionId })
    .from(plannedSessions)
    .where(inArray(plannedSessions.sessionId, waiting.map(w => w.id)))
  return waiting.filter(w => !w.details?.walk || planned.some(p => p.id === w.id))
}
