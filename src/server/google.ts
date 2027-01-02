import { createHash, randomBytes } from 'node:crypto'
import { and, asc, eq, isNull, lte, or } from 'drizzle-orm'
import { getDb } from '../db/index.ts'
import { googleConnections, type GoogleReport, jobRuns, members, sessions } from '../db/schema.ts'
import {
  consentUrl, exchangeCode, getExercises, GoogleError, type GoogleExercise, hasGoogleSettings, refresh, revoke,
} from '../lib/google/client.ts'
import { addDays, lockTime, pacificDate, weekStartOf } from '../lib/time.ts'
import { hasTokenKey, openToken, sealToken } from '../lib/tonal/token-box.ts'
import { asMember, UserError } from './guard.ts'
import { dueSync } from './sync.ts'
import { autoMatch, mergeCopies } from './workouts.ts'

const MINUTE = 60_000
const DAYS = 14
const LEASE = 10 * MINUTE
const SYNC_NOW_EVERY = 5 * MINUTE
/** Opening the app brings in new workouts when the last sync is older than this. */
const STALE = 60 * MINUTE

const runs = new Set([
  'RUNNING', 'TRAIL_RUN', 'TRACK_RUN', 'TREADMILL', 'INCLINE_RUN', 'STROLLER_RUN', 'ULTRA_RUNNING', 'SKYRUNNING',
])

const stretches = /^(STRETCHING|MOBILITY_TRAINING|COREPOWER_YOGA|YOGA(_\w+)?)$/

/** The app that saved a workout, such as the Bend stretching app. Google passes on the iPhone app too, not only Apple Health. */
const appOf = (point: Pick<GoogleExercise, 'dataSource'>) => point.dataSource?.application?.packageName ?? ''
const fromBend = (point: Pick<GoogleExercise, 'dataSource'>) => /(^|\.)bend(\.|$)|bowerydigital/i.test(appOf(point))

export const googleReady = () => hasGoogleSettings() && hasTokenKey()

type Connection = typeof googleConnections.$inferSelect

/** The person disconnected, reconnected, or was removed while the sync ran. */
class Stopped extends Error {}

/**
 * Whether a device measured the workout. Some apps do not say how they recorded it. Those count only with
 * a heart rate or a GPS track, which a typed workout does not have.
 */
export function wasMeasured({ dataSource, exercise: e }: GoogleExercise) {
  const method = dataSource?.recordingMethod
  if (method === 'MANUAL') return false
  // Bend times each session while it guides it, but it has no heart rate or GPS track to show for that.
  if (fromBend({ dataSource })) return true
  if (method === 'ACTIVELY_MEASURED' || method === 'PASSIVELY_MEASURED' || method === 'DERIVED') return true
  return e.exerciseMetadata?.hasGps === true || Number(e.metricsSummary?.averageHeartRateBeatsPerMinute ?? 0) > 0
}

/** Turns a Google exercise into a workout. Every length counts. */
export function toGoogleWorkout(point: GoogleExercise) {
  const e = point.exercise
  const startedAt = new Date(e.interval.startTime)
  const elapsed = (Date.parse(e.interval.endTime) - startedAt.getTime()) / 1000
  // Some apps send 0 active seconds, which means that they did not measure it.
  const active = parseFloat(e.activeDuration ?? '0')
  const seconds = active > 0 ? Math.min(active, elapsed) : elapsed
  const minutes = Math.min(600, Math.max(1, Math.round(seconds / 60)))
  const walk = e.exerciseType.includes('WALK')
  const fromTonal = /tonal/i.test(appOf(point))
  const bend = fromBend(point)
  const stretch = bend || stretches.test(e.exerciseType)
  const miles = Math.round(((e.metricsSummary?.distanceMillimeters ?? 0) / 1_609_344) * 100) / 100
  return {
    externalId: point.name.split('/').at(-1)!,
    kind: fromTonal ? ('tonal' as const) : runs.has(e.exerciseType) ? ('run' as const) : stretch ? ('stretch' as const) : ('other' as const),
    title: bend ? 'Bend' : e.displayName?.trim().slice(0, 60) || 'Workout',
    type: e.exerciseType,
    app: appOf(point),
    startedAt,
    minutes,
    seconds: Math.round(seconds),
    distance: miles > 0 && miles <= 500 ? miles : null,
    verified: wasMeasured(point),
    walk,
  }
}

/** What to keep in the browser, and where to send it, when someone starts to connect. */
export function startGoogle(memberId: string) {
  const state = randomBytes(32).toString('base64url')
  const verifier = randomBytes(32).toString('base64url')
  const challenge = createHash('sha256').update(verifier).digest('base64url')
  return { cookie: `${memberId}.${state}.${verifier}`, url: consentUrl(state, challenge) }
}

/** Returns the verifier when the answer belongs to this member and to the request that this browser started. */
export function checkState(cookie: string | undefined, memberId: string, state: string | null) {
  const [owner, expected, verifier] = (cookie ?? '').split('.')
  return state && verifier && owner === memberId && expected === state ? verifier : null
}

export async function connectGoogle(memberId: string, code: string, verifier: string, now: Date) {
  const { sealed, keyVersion } = sealToken(await exchangeCode(code, verifier), memberId, 'google')
  const fresh = {
    encryptedRefreshToken: sealed, keyVersion, connectedAt: now, status: 'connected' as const,
    syncingSince: null, lastAttemptAt: null, lastError: null, lastReport: null,
  }
  await asMember(memberId, tx =>
    tx
      .insert(googleConnections)
      .values({ memberId, ...fresh })
      .onConflictDoUpdate({ target: googleConnections.memberId, set: fresh }),
  )
}

/** Deletes the token first, so that the board stops reading even if Google cannot be reached. Workouts stay. */
export async function disconnectGoogle(memberId: string) {
  const [old] = await getDb().delete(googleConnections).where(eq(googleConnections.memberId, memberId)).returning()
  if (!old) return
  try {
    await revoke(openToken(old.encryptedRefreshToken, old.keyVersion, memberId, 'google'))
  } catch {
    console.error('Google could not be told about a disconnect')
  }
}

/** The member's connection, without the token. */
export async function getGoogleConnection(memberId: string) {
  const [row] = await getDb()
    .select({
      status: googleConnections.status,
      lastSyncedAt: googleConnections.lastSyncedAt,
      // Safe to show: it holds only our own words, a status number, and a short code.
      error: googleConnections.lastError,
      report: googleConnections.lastReport,
    })
    .from(googleConnections)
    .where(eq(googleConnections.memberId, memberId))
  return row ?? null
}

/** Starts a sync for one member, or returns null when one is running or `notSince` is too recent. */
async function claimSync(memberId: string, now: Date, notSince: Date | null) {
  const g = googleConnections
  const [row] = await getDb()
    .update(g)
    .set({ syncingSince: now, lastAttemptAt: now })
    .where(
      and(
        eq(g.memberId, memberId),
        eq(g.status, 'connected'),
        or(isNull(g.syncingSince), lte(g.syncingSince, new Date(now.getTime() - LEASE))),
        notSince ? or(isNull(g.lastAttemptAt), lte(g.lastAttemptAt, notSince)) : undefined,
      ),
    )
    .returning()
  return row ?? null
}

async function syncClaimed(connection: Connection, now: Date) {
  const { memberId } = connection
  const still = and(eq(googleConnections.memberId, memberId), eq(googleConnections.connectedAt, connection.connectedAt))
  /** Saves for this member only while the same connection still exists. */
  const save = <T>(change: Parameters<typeof asMember<T>>[1]) =>
    asMember(memberId, async tx => {
      const [row] = await tx.select({ id: googleConnections.memberId }).from(googleConnections).where(still)
      if (!row) throw new Stopped()
      return change(tx)
    })

  const old = openToken(connection.encryptedRefreshToken, connection.keyVersion, memberId, 'google')
  const { accessToken, refreshToken } = await refresh(old)
  if (refreshToken !== old) {
    const { sealed, keyVersion } = sealToken(refreshToken, memberId, 'google')
    await save(tx => tx.update(googleConnections).set({ encryptedRefreshToken: sealed, keyVersion }).where(still))
  }

  const since = new Date(now.getTime() - DAYS * 24 * 60 * MINUTE)
  // The filter uses the person's own time zone, so ask for a day more than needed.
  const { points, unreadable, field } = await getExercises(addDays(pacificDate(since), -1), accessToken)
  const workouts = points
    .map(toGoogleWorkout)
    .filter(w => w.startedAt >= since && w.startedAt <= now)
    .sort((a, b) => a.startedAt.getTime() - b.startedAt.getTime())

  let added = 0
  await save(async tx => {
    for (const { walk, externalId, kind, title, startedAt, minutes, seconds, distance, verified: measured } of workouts) {
      const workout = { externalId, kind, title, startedAt, minutes, distance, verified: measured }
      const [saved] = await tx
        .select()
        .from(sessions)
        .where(
          and(
            eq(sessions.memberId, memberId),
            eq(sessions.source, 'google'),
            eq(sessions.externalId, workout.externalId),
          ),
        )
      if (saved?.deletedAt) continue
      const open = now < lockTime(weekStartOf(pacificDate(saved?.startedAt ?? workout.startedAt)))
      if (saved) {
        // A workout that the person split from a measured one stays unverified.
        const verified = saved.countsSeparately ? saved.verified : measured
        // Saved before the board had a Stretch type.
        const nowStretch = kind === 'stretch' && saved.kind === 'other'
        const changed =
          nowStretch ||
          saved.title !== title || saved.minutes !== minutes || saved.startedAt.getTime() !== startedAt.getTime() ||
          saved.distance !== distance || saved.verified !== verified ||
          saved.details?.seconds !== seconds
        if (changed && open) {
          await tx
            .update(sessions)
            .set({
              title, minutes, startedAt, verified,
              ...(nowStretch && { kind }),
              distance: distance ?? saved.distance,
              details: { ...saved.details, seconds },
            })
            .where(eq(sessions.id, saved.id))
          if (nowStretch && !saved.duplicateOf) await autoMatch(tx, { ...saved, title, startedAt, minutes, verified, kind })
        }
        continue
      }
      const [row] = await tx
        .insert(sessions)
        .values({ memberId, source: 'google', ...workout, details: { seconds, ...(walk && { walk }) } })
        .returning()
      added++
      const counted = await mergeCopies(tx, row!)
      if (open) await autoMatch(tx, counted)
    }
  })
  const newest = workouts.at(-1)
  const report: GoogleReport = {
    received: workouts.length,
    added,
    unreadable,
    field,
    newest: newest
      ? { title: newest.title, at: newest.startedAt.toISOString(), type: newest.type.slice(0, 60), app: newest.app.slice(0, 100) }
      : null,
  }
  return report
}

/** Runs a claimed sync and records how it went. Unexpected errors are reduced to their kind. */
async function runClaimed(connection: Connection, now: Date): Promise<{ added: number } | { error: GoogleError | null }> {
  const mine = and(
    eq(googleConnections.memberId, connection.memberId),
    eq(googleConnections.connectedAt, connection.connectedAt),
  )
  const finish = (set: Partial<typeof googleConnections.$inferInsert>) =>
    getDb().update(googleConnections).set({ syncingSince: null, ...set }).where(mine)
  try {
    const lastReport = await syncClaimed(connection, now)
    await finish({ lastSyncedAt: now, lastError: null, lastReport })
    return { added: lastReport.added }
  } catch (error) {
    if (error instanceof Stopped) return { added: 0 }
    const known = error instanceof GoogleError ? error : null
    const lastError = known?.summary ?? `unexpected ${error instanceof Error ? error.name : 'error'}`
    console.error(`Google Health sync failed at ${lastError}`)
    const ended = known?.problem === 'rejected' && known.summary.startsWith('refresh:')
    await finish({ lastError, ...(ended && { status: 'reconnect_needed' as const }) })
    return { error: known }
  }
}

export async function syncGoogleNow(memberId: string, now: Date) {
  if (!googleReady()) throw new UserError('Google Health is not set up on this board yet.')
  const connection = await claimSync(memberId, now, new Date(now.getTime() - SYNC_NOW_EVERY))
  if (!connection) throw new UserError('You can sync once every 5 minutes. Try again soon.')
  const result = await runClaimed(connection, now)
  if (!('error' in result)) return
  throw new UserError(
    result.error?.problem === 'rejected'
      ? 'Google ended the connection. Reload this page to connect again.'
      : 'The sync did not finish. Your saved workouts are safe. Try again later.',
  )
}

/** Brings in new workouts when someone opens the app. Does nothing if they synced recently or are not connected. */
export async function syncGoogleIfStale(memberId: string, now: Date) {
  if (!googleReady()) return
  const connection = await claimSync(memberId, now, new Date(now.getTime() - STALE))
  if (connection) await runClaimed(connection, now)
}

/** Runs the due sync once, on the same schedule as Tonal. One member's problem does not stop the others. */
export async function runDueGoogleSync(now: Date) {
  const due = dueSync(now)
  if (!due || !googleReady()) return null
  const db = getDb()
  const [run] = await db
    .insert(jobRuns)
    .values({ job: due.job.replace('tonal', 'google'), period: due.period, status: 'running', startedAt: now })
    .onConflictDoNothing()
    .returning({ id: jobRuns.id })
  if (!run) return null
  let error: string | null = 'did not finish'
  try {
    const people = await db
      .select({ memberId: googleConnections.memberId })
      .from(googleConnections)
      .innerJoin(members, eq(googleConnections.memberId, members.id))
      .where(and(eq(members.active, true), eq(googleConnections.status, 'connected')))
      .orderBy(asc(members.createdAt))
    let added = 0
    let failed = 0
    for (const { memberId } of people) {
      const connection = await claimSync(memberId, now, null)
      if (!connection) continue
      const result = await runClaimed(connection, now)
      if ('error' in result) failed++
      else added += result.added
    }
    error = failed > 0 ? `${failed} of ${people.length} members failed` : null
    return { people: people.length, added, failed }
  } finally {
    await db
      .update(jobRuns)
      .set({ status: error ? 'failed' : 'succeeded', finishedAt: new Date(), error })
      .where(eq(jobRuns.id, run.id))
  }
}
