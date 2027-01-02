import { and, asc, desc, eq, gte, isNull, lte, or, sql } from 'drizzle-orm'
import { getDb } from '../db/index.ts'
import { jobRuns, members, plans, sessions, tonalConnections, tonalPrograms, type WorkoutDetails } from '../db/schema.ts'
import { isStretchName } from '../lib/matching.ts'
import { workoutsIn } from '../lib/program.ts'
import { addDays, type DateString, lockTime, pacificDate, pacificInput, weekday, weekStartOf } from '../lib/time.ts'
import { getActivities, getProgram, getSummary, refresh, type TonalActivity, TonalError } from '../lib/tonal/client.ts'
import { hasTokenKey, openToken, sealToken } from '../lib/tonal/token-box.ts'
import { asMember, UserError } from './guard.ts'
import { nameSessions } from './plans.ts'
import { getTonalSettings, holdUntilNextNight } from './tonal.ts'
import { autoMatch, dropSynced, mergeCopies } from './workouts.ts'

const MINUTE = 60_000
const DAYS = 14
/** Longer than any sync takes. After this, a sync that never finished no longer blocks the next one. */
const LEASE = 10 * MINUTE
const SYNC_NOW_EVERY = 15 * MINUTE
/** Tonal's rule in PLAN.md: wait 2 seconds between requests. */
const PAUSE = 2_000

type Options = { pauseMs?: number; retryEmpty?: boolean }
type Session = typeof sessions.$inferSelect

/** The person disconnected, reconnected, or was removed while the sync ran. */
class Stopped extends Error {}

/** Turns a Tonal activity into a workout, or into null when it should not count. */
export function toWorkout(a: TonalActivity) {
  const own = a.activityType === 'Internal'
  const minutes = Math.min(600, Math.round(a.duration / 60))
  if (minutes < 1 || (own && a.completed === false)) return null
  const label = (a.name || a.externalWorkoutType || '').replace(/([a-z])([A-Z])/g, '$1 $2').replaceAll('_', ' ').trim()
  const isRun = /\b(run|running|jog|jogging)\b/i.test(label)
  const kind = own ? 'tonal' as const : isRun ? 'run' as const : isStretchName(label) ? 'stretch' as const : 'other' as const
  return {
    source: own ? ('tonal' as const) : ('import' as const),
    externalId: a.id,
    kind,
    title: label.slice(0, 60) || (own ? 'Tonal workout' : 'Workout'),
    startedAt: new Date(a.timestamp),
    minutes,
    // Tonal does not say how another app recorded a workout, so an import needs Google Health or a person to confirm it.
    verified: own,
    volume: own && a.totalVolume ? Math.round(a.totalVolume) : undefined,
    inProgram: own && a.isInProgram === true,
  }
}

const whole = (n: number | null | undefined, max: number) =>
  typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= max ? n : null

/** Starts a sync for one member, or returns null when one is running or `notSince` is too recent. */
async function claimSync(memberId: string, now: Date, notSince: Date | null) {
  const [row] = await getDb()
    .update(tonalConnections)
    .set({ syncingSince: now, lastAttemptAt: now })
    .where(
      and(
        eq(tonalConnections.memberId, memberId),
        eq(tonalConnections.status, 'connected'),
        or(isNull(tonalConnections.syncingSince), lte(tonalConnections.syncingSince, new Date(now.getTime() - LEASE))),
        notSince ? or(isNull(tonalConnections.lastAttemptAt), lte(tonalConnections.lastAttemptAt, notSince)) : undefined,
      ),
    )
    .returning()
  return row ?? null
}

/** Reads one member's last 14 days. Workouts are saved before their details, so a problem later loses nothing. */
async function syncClaimed(connection: typeof tonalConnections.$inferSelect, now: Date, { pauseMs = PAUSE, retryEmpty = false }: Options) {
  const { memberId, tonalUserId } = connection
  const pause = () => new Promise(resolve => setTimeout(resolve, pauseMs))
  const still = and(eq(tonalConnections.memberId, memberId), eq(tonalConnections.connectedAt, connection.connectedAt))

  /** Saves for this member only while the same connection still exists. */
  const save = <T>(change: Parameters<typeof asMember<T>>[1]) =>
    asMember(memberId, async tx => {
      const [row] = await tx.select({ id: tonalConnections.memberId }).from(tonalConnections).where(still)
      if (!row) throw new Stopped()
      return change(tx)
    })

  const old = openToken(connection.encryptedRefreshToken, connection.keyVersion, memberId)
  const { idToken, refreshToken } = await refresh(old)
  const { sealed, keyVersion } = sealToken(refreshToken, memberId)
  await save(tx => tx.update(tonalConnections).set({ encryptedRefreshToken: sealed, keyVersion }).where(still))

  const since = new Date(now.getTime() - DAYS * 24 * 60 * MINUTE)
  const activities = await getActivities(tonalUserId, since, idToken)
  activities.sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp))
  let added = 0
  await save(async tx => {
    for (const activity of activities) {
      const workout = toWorkout(activity)
      const source = activity.activityType === 'Internal' ? 'tonal' : 'import'
      const [saved] = await tx
        .select()
        .from(sessions)
        .where(and(eq(sessions.memberId, memberId), eq(sessions.source, source), eq(sessions.externalId, activity.id)))
      if (saved?.deletedAt) continue
      const open = now < lockTime(weekStartOf(pacificDate(saved?.startedAt ?? new Date(activity.timestamp))))
      if (activity.deletedAt || !workout) {
        if (saved && open) await dropSynced(tx, saved, now)
        continue
      }
      const { volume, inProgram, ...columns } = workout
      if (saved) {
        const changed =
          saved.title !== columns.title ||
          saved.minutes !== columns.minutes ||
          saved.startedAt.getTime() !== columns.startedAt.getTime()
        const { title, minutes, startedAt } = columns
        if (changed && open) await tx.update(sessions).set({ title, minutes, startedAt }).where(eq(sessions.id, saved.id))
        continue
      }
      const [row] = await tx
        .insert(sessions)
        .values({ memberId, ...columns, details: { volume, inProgram } })
        .returning()
      added++
      const counted = await mergeCopies(tx, row!)
      if (open) await autoMatch(tx, counted)
    }
  })

  // Newest first, so that the current program is known even if a later request fails.
  const unasked = await getDb()
    .select()
    .from(sessions)
    .where(
      and(
        eq(sessions.memberId, memberId),
        eq(sessions.source, 'tonal'),
        gte(sessions.startedAt, since),
        isNull(sessions.deletedAt),
        sql`${sessions.details}->>'inProgram' = 'true' and not jsonb_exists(${sessions.details}, 'program')`,
      ),
    )
    .orderBy(desc(sessions.startedAt))
  const known = new Map<string, Awaited<ReturnType<typeof getProgram>>>()
  const load = async (id: string) => {
    let full = known.get(id)
    if (!full) {
      await pause()
      full = await getProgram(id, idToken)
      known.set(id, full)
      const row = { name: full.name.trim().slice(0, 60) || 'Tonal program', schedule: full.schedule, fetchedAt: now }
      await getDb().insert(tonalPrograms).values({ id, ...row }).onConflictDoUpdate({ target: tonalPrograms.id, set: row })
    }
    return full
  }
  for (const workout of unasked) {
    await pause()
    const s = await getSummary(tonalUserId, workout.externalId, idToken)
    let program: NonNullable<WorkoutDetails>['program'] = null
    if (s.programId) {
      let name = s.programName
      let weeks = whole(s.programWeeks, 52)
      let perWeek = whole(s.programWorkoutsPerWeek, 14)
      if (!name || !weeks || !perWeek) {
        const full = await load(s.programId)
        name ||= full.name
        weeks ??= whole(full.weeks, 52)
        perWeek ??= whole(full.workoutsPerWeek, 14)
      }
      program = {
        id: s.programId,
        name: name.trim().slice(0, 60) || 'Tonal program',
        coach: s.coachName?.trim().slice(0, 60) || null,
        week: whole(s.programWeek, 52),
        day: whole(s.programDay, 14),
        weeks,
        perWeek,
      }
    }
    // Merged in the database, so that a note saved meanwhile is kept.
    await save(tx =>
      tx
        .update(sessions)
        .set({ details: sql`${sessions.details} || ${JSON.stringify({ program })}::jsonb` })
        .where(eq(sessions.id, workout.id)),
    )
  }

  // The schedule of the current program is read once, and again a day later, or on request, if it came back empty.
  const current = (await newestInProgram(memberId, since))?.details?.program?.id
  if (current && !known.has(current)) {
    const [saved] = await getDb().select().from(tonalPrograms).where(eq(tonalPrograms.id, current))
    if (!saved || (saved.schedule.length === 0 && (retryEmpty || now.getTime() - saved.fetchedAt.getTime() > 24 * 60 * MINUTE))) {
      try {
        await load(current)
      } catch (error) {
        // The workouts are already saved, and a plan works without the schedule. A refusal still stops everything.
        if (!(error instanceof TonalError) || !['missing', 'changed'].includes(error.problem)) throw error
        const row = { name: 'Tonal program', schedule: [], fetchedAt: now }
        await getDb().insert(tonalPrograms).values({ id: current, ...row }).onConflictDoUpdate({ target: tonalPrograms.id, set: { fetchedAt: now } })
      }
    }
  }
  await refreshNames(memberId, now)
  return added
}

type Result = { added: number } | { error: TonalError | null }

/** Runs a claimed sync and records how it went. Unexpected errors are reduced to their kind. */
async function runClaimed(connection: typeof tonalConnections.$inferSelect, now: Date, options: Options): Promise<Result> {
  const mine = and(
    eq(tonalConnections.memberId, connection.memberId),
    eq(tonalConnections.connectedAt, connection.connectedAt),
  )
  const finish = (set: Partial<typeof tonalConnections.$inferInsert>) =>
    getDb().update(tonalConnections).set({ syncingSince: null, ...set }).where(mine)
  try {
    const added = await syncClaimed(connection, now, options)
    await finish({ lastSyncedAt: now, lastError: null })
    return { added }
  } catch (error) {
    if (error instanceof Stopped) return { added: 0 }
    const known = error instanceof TonalError ? error : null
    const lastError = known?.summary ?? `unexpected ${error instanceof Error ? error.name : 'error'}`
    console.error(`Tonal sync failed at ${lastError}`)
    if (known?.problem === 'blocked') await holdUntilNextNight(now)
    const ended = known?.problem === 'rejected' && known.summary.startsWith('refresh:')
    await finish({ lastError, ...(ended && { status: 'reconnect_needed' as const }) })
    return { error: known }
  }
}

export async function syncNow(memberId: string, now: Date, options: Options = {}) {
  if (!hasTokenKey()) throw new UserError('Tonal is not set up on this board yet.')
  const settings = await getTonalSettings(now)
  if (!settings.enabled) throw new UserError('The admin has turned Tonal off.')
  if (settings.blockedUntil) throw new UserError('Tonal refused a request. The board will not try again until tomorrow.')
  const connection = await claimSync(memberId, now, new Date(now.getTime() - SYNC_NOW_EVERY))
  if (!connection) throw new UserError('You can sync once every 15 minutes. Try again soon.')
  const result = await runClaimed(connection, now, { ...options, retryEmpty: true })
  if (!('error' in result)) return
  const problem = result.error?.problem
  throw new UserError(
    problem === 'rejected'
      ? 'Tonal ended the connection. Reload this page to connect again.'
      : problem === 'blocked'
        ? 'Tonal refused a request. The board will not try again until tomorrow.'
        : 'The sync did not finish. Your saved workouts are safe. Try again later.',
  )
}

/** Syncs members one at a time. A block stops everyone. Any other problem stops only that member. */
export async function syncEveryone(now: Date, options: Options = {}) {
  const people = await getDb()
    .select({ memberId: tonalConnections.memberId })
    .from(tonalConnections)
    .innerJoin(members, eq(tonalConnections.memberId, members.id))
    .where(and(eq(members.active, true), eq(tonalConnections.status, 'connected')))
    .orderBy(asc(members.createdAt))
  let added = 0
  let failed = 0
  for (const { memberId } of people) {
    const settings = await getTonalSettings(now)
    if (!settings.enabled || settings.blockedUntil) break
    const connection = await claimSync(memberId, now, null)
    if (!connection) continue
    const result = await runClaimed(connection, now, options)
    if ('error' in result) failed++
    else added += result.added
  }
  return { people: people.length, added, failed }
}

/** The sync that is due now: nightly from 2 a.m., and again on Monday from 11 a.m., an hour before scores lock. */
export function dueSync(now: Date) {
  const [date = '', time = ''] = pacificInput(now).split('T')
  if (time < '02:00') return null
  return { job: weekday(date) === 0 && time >= '11:00' ? 'tonal-sync-monday' : 'tonal-sync', period: date }
}

/** Runs the due sync once. Safe to call every hour, and from two places at the same time. */
export async function runDueSync(now: Date, options: Options = {}) {
  const due = dueSync(now)
  const settings = await getTonalSettings(now)
  if (!due || !hasTokenKey() || !settings.enabled || settings.blockedUntil) return null
  const db = getDb()
  const [run] = await db
    .insert(jobRuns)
    .values({ ...due, status: 'running', startedAt: now })
    .onConflictDoNothing()
    .returning({ id: jobRuns.id })
  if (!run) return null
  let error: string | null = 'did not finish'
  try {
    const result = await syncEveryone(now, options)
    error = result.failed > 0 ? `${result.failed} of ${result.people} members failed` : null
    return result
  } finally {
    await db
      .update(jobRuns)
      .set({ status: error ? 'failed' : 'succeeded', finishedAt: new Date(), error })
      .where(eq(jobRuns.id, run.id))
  }
}

async function newestInProgram(memberId: string, since: Date): Promise<Session | undefined> {
  const [newest] = await getDb()
    .select()
    .from(sessions)
    .where(
      and(
        eq(sessions.memberId, memberId),
        eq(sessions.source, 'tonal'),
        isNull(sessions.deletedAt),
        gte(sessions.startedAt, since),
        sql`${sessions.details}->'program'->>'id' is not null`,
      ),
    )
    .orderBy(desc(sessions.startedAt))
    .limit(1)
  return newest
}

/** The program that the member is doing on Tonal now, with the Monday when it started. */
async function currentProgram(memberId: string, now: Date) {
  const newest = await newestInProgram(memberId, new Date(now.getTime() - DAYS * 24 * 60 * MINUTE))
  const program = newest?.details?.program
  if (!newest || !program) return null
  const startDate = addDays(weekStartOf(pacificDate(newest.startedAt)), -7 * ((program.week ?? 1) - 1))
  return { ...program, startDate, doneOn: pacificDate(newest.startedAt) }
}

/** Puts the names of Tonal's workouts on the member's plan. Safe to run at any time. */
export const refreshNames = async (memberId: string, now: Date) =>
  nameSessions(memberId, await currentProgram(memberId, now))

/** What the board knows about the member's program, so that they can see why a name is missing. */
export async function getProgramReport(memberId: string, now: Date) {
  const program = await currentProgram(memberId, now)
  if (!program) return null
  const [full] = await getDb().select().from(tonalPrograms).where(eq(tonalPrograms.id, program.id))
  const schedule = full?.schedule ?? []
  return { name: program.name, week: program.week, count: schedule.length, names: workoutsIn(schedule, program.week ?? 1).map(w => w.title) }
}

/** The program from the newest Tonal workout, when no plan on the board follows it yet. */
export async function getNewProgram(memberId: string, now: Date) {
  const db = getDb()
  const [connection] = await db.select().from(tonalConnections).where(eq(tonalConnections.memberId, memberId))
  if (!connection) return null
  const current = await currentProgram(memberId, now)
  if (!current || current.id === connection.dismissedProgramId) return null
  const { doneOn: date, startDate, ...program } = current

  const active = await db
    .select()
    .from(plans)
    .where(and(eq(plans.memberId, memberId), eq(plans.kind, 'tonal'), eq(plans.status, 'active')))
  const [full] = await db.select().from(tonalPrograms).where(eq(tonalPrograms.id, program.id))
  const end = (p: { startDate: DateString; weeks: number }) => addDays(weekStartOf(p.startDate), p.weeks * 7)
  if (active.some(p => p.tonalProgramId === program.id && date < end(p))) return null
  return {
    ...program,
    schedule: full?.schedule ?? [],
    startDate,
    replaces: active.filter(p => end(p) > pacificDate(now)).map(p => ({ id: p.id, name: p.name })),
  }
}
export type NewProgram = NonNullable<Awaited<ReturnType<typeof getNewProgram>>>

export async function dismissProgram(memberId: string, programId: string) {
  await getDb()
    .update(tonalConnections)
    .set({ dismissedProgramId: programId })
    .where(eq(tonalConnections.memberId, memberId))
}
