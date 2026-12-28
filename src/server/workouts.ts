import { and, asc, desc, eq, gte, inArray, isNull, lt } from 'drizzle-orm'
import { z } from 'zod'
import { getDb, type Tx } from '../db/index.ts'
import { plannedSessions, sessions } from '../db/schema.ts'
import { pickMatch } from '../lib/matching.ts'
import { addDays, pacificDate, weekStartOf } from '../lib/time.ts'
import { asMember, assertWeekOpen, UserError } from './guard.ts'
import { kindField } from './plans.ts'

const kindTitles = { tonal: 'Tonal workout', run: 'Run', other: 'Workout' } as const

export const workoutInput = z.object({
  kind: kindField,
  title: z.string().trim().max(60, 'Keep the title under 60 characters.'),
  minutes: z.number('Enter the minutes.').int().min(1, 'Enter 1 to 600 minutes.').max(600, 'Enter 1 to 600 minutes.'),
  rating: z.number('Choose an effort rating.').int().min(1).max(10),
  distance: z.number().positive('Enter a distance above 0.').max(500).nullable(),
  note: z.string().trim().max(500, 'Keep the note under 500 characters.'),
})
type WorkoutInput = z.infer<typeof workoutInput>

const fields = (input: WorkoutInput) => ({
  kind: input.kind,
  title: input.title || kindTitles[input.kind],
  minutes: input.minutes,
  rating: input.rating,
  distance: input.distance,
  details: input.note ? { note: input.note } : null,
})

async function findWorkout(tx: Tx, memberId: string, id: string, now: Date) {
  const [row] = await tx
    .select()
    .from(sessions)
    .where(and(eq(sessions.id, id), eq(sessions.memberId, memberId), isNull(sessions.deletedAt)))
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

const claim = (tx: Tx, plannedId: string, sessionId: string) =>
  tx.update(plannedSessions).set({ status: 'done', sessionId }).where(eq(plannedSessions.id, plannedId))

/** Frees the planned session that this workout counted toward. An earlier explanation comes back. */
async function release(tx: Tx, memberId: string, sessionId: string) {
  const mine = and(eq(plannedSessions.memberId, memberId), eq(plannedSessions.sessionId, sessionId))
  const rows = await tx.select().from(plannedSessions).where(mine)
  for (const row of rows) {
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
      .select({ id: sessions.id })
      .from(sessions)
      .where(
        and(eq(sessions.memberId, memberId), eq(sessions.source, 'manual'), eq(sessions.externalId, input.logId)),
      )
    if (existing) return existing.id

    const startedAt = input.startedAt ?? new Date(now.getTime() - input.minutes * 60_000)
    if (startedAt > now) throw new UserError('The start time is in the future.')
    const date = pacificDate(startedAt)
    await assertWeekOpen(tx, memberId, weekStartOf(date), now)

    const open = await openSessions(tx, memberId, startedAt)
    const match = open.find(p => p.id === input.plannedId) ?? pickMatch({ date, kind: input.kind }, open)
    const [saved] = await tx
      .insert(sessions)
      .values({
        memberId,
        source: 'manual',
        externalId: input.logId,
        startedAt,
        planId: match?.planId ?? null,
        ...fields(input),
      })
      .returning({ id: sessions.id })
    if (match) await claim(tx, match.id, saved!.id)
    return saved!.id
  })
}

export function updateWorkout(memberId: string, id: string, input: WorkoutInput, now: Date) {
  return asMember(memberId, async tx => {
    await findWorkout(tx, memberId, id, now)
    await tx.update(sessions).set(fields(input)).where(eq(sessions.id, id))
  })
}

/** Counts the workout toward another planned session, or toward none. Any kind can replace any kind. */
export function setMatch(memberId: string, id: string, plannedId: string | null, now: Date) {
  return asMember(memberId, async tx => {
    const workout = await findWorkout(tx, memberId, id, now)
    await release(tx, memberId, id)
    let planId: string | null = null
    if (plannedId) {
      const target = (await openSessions(tx, memberId, workout.startedAt)).find(p => p.id === plannedId)
      if (!target) throw new UserError('That planned session is not available.')
      await claim(tx, target.id, id)
      planId = target.planId
    }
    await tx.update(sessions).set({ planId }).where(eq(sessions.id, id))
  })
}

export function deleteWorkout(memberId: string, id: string, now: Date) {
  return asMember(memberId, async tx => {
    await findWorkout(tx, memberId, id, now)
    await release(tx, memberId, id)
    await tx.update(sessions).set({ deletedAt: now }).where(eq(sessions.id, id))
  })
}

/** One of the member's own workouts, with the planned sessions it could count toward. */
export async function getWorkout(memberId: string, id: string) {
  const db = getDb()
  const [workout] = await db
    .select()
    .from(sessions)
    .where(and(eq(sessions.id, id), eq(sessions.memberId, memberId), isNull(sessions.deletedAt)))
  if (!workout) return null
  const [match] = await db
    .select()
    .from(plannedSessions)
    .where(and(eq(plannedSessions.memberId, memberId), eq(plannedSessions.sessionId, id)))
  return { workout, match: match ?? null, open: await openSessions(db, memberId, workout.startedAt) }
}

export async function getRecentWorkouts(memberId: string, limit: number) {
  return getDb()
    .select()
    .from(sessions)
    .where(and(eq(sessions.memberId, memberId), isNull(sessions.deletedAt), isNull(sessions.duplicateOf)))
    .orderBy(desc(sessions.startedAt))
    .limit(limit)
}

export async function getUnrated(memberId: string) {
  const recent = await getRecentWorkouts(memberId, 20)
  return recent.filter(w => w.rating === null)
}
