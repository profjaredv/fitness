// A small read-only client for Tonal's unofficial API. Never log a request, a response, or an error body here.
//
// The addresses, client ID, and paths come from two MIT-licensed projects:
//   https://github.com/dlwiest/ts-tonal-client
//   https://github.com/curlrequests/toneget
import { z } from 'zod'
import type { ProgramWorkout } from '../program.ts'

const AUTH_URL = 'https://tonal.auth0.com/oauth/token'
const API_URL = 'https://api.tonal.com/v6'
const CLIENT_ID = 'ERCyexW-xoVG_Yy3RDe-eV4xsOnRHP6L'

/** The only paths this app may read (PLAN.md section 7). Add one here only after adding it to the plan. */
const allowedPaths = [
  /^\/users\/userinfo$/,
  /^\/users\/[\w-]{1,64}\/activity-summaries$/,
  /^\/users\/[\w-]{1,64}\/workout-summaries\/[\w-]{1,64}$/,
  /^\/formatted\/users\/[\w-]{1,64}\/workout-summaries\/[\w-]{1,64}$/,
  /^\/programs\/[\w-]{1,64}$/,
]

export type TonalProblem =
  /** Tonal did not accept the email and password, or the saved token. */
  | 'rejected'
  /** Tonal refused the request itself. Stop until the next night. */
  | 'blocked'
  /** There is nothing at this address. */
  | 'missing'
  /** The answer did not have the expected shape. */
  | 'changed'
  /** Tonal could not be reached, or had a problem of its own. */
  | 'unavailable'

export class TonalError extends Error {
  readonly problem: TonalProblem
  /** Safe to log: it holds only our own words, a status number, and a short error code. */
  readonly summary: string
  constructor(problem: TonalProblem, summary: string) {
    super(summary)
    this.problem = problem
    this.summary = summary
  }
}

const tokens = z.object({ id_token: z.string().min(1), refresh_token: z.string().min(1).optional() })
const authFailure = z.object({ error: z.string().regex(/^[a-z_]{1,40}$/) })
// The ID becomes part of a path, so allow only plain characters. Everything else in the profile is dropped.
const tonalId = z.string().regex(/^[\w-]{1,64}$/)
const profile = z.object({ id: tonalId })

const when = z.string().refine(value => !Number.isNaN(Date.parse(value)))
const listed = z.array(z.object({ timestamp: when }).loose())
/** Zod drops every field that is not named here, such as device details. */
const activity = z.object({
  id: tonalId,
  timestamp: when,
  duration: z.number().nonnegative(),
  activityType: z.string(),
  name: z.string().nullish(),
  externalWorkoutType: z.string().nullish(),
  completed: z.boolean().nullish(),
  isInProgram: z.boolean().nullish(),
  deletedAt: z.string().nullish(),
  totalVolume: z.number().nullish(),
})
export type TonalActivity = z.infer<typeof activity>

const summary = z.object({
  programId: tonalId.nullish().or(z.literal('')),
  programName: z.string().nullish(),
  coachName: z.string().nullish(),
  programWeek: z.number().nullish(),
  programDay: z.number().nullish(),
  programWeeks: z.number().nullish(),
  programWorkoutsPerWeek: z.number().nullish(),
})
// The schedule is a bonus, so a strange one is dropped and does not stop the sync.
const program = z.object({
  name: z.string(),
  weeks: z.number(),
  workoutsPerWeek: z.number(),
  programWorkouts: z.array(z.unknown()).nullish().catch(null),
  workouts: z.array(z.unknown()).nullish().catch(null),
})
const programWorkout = z.object({
  workoutId: z.string(),
  programWeek: z.number().int().min(1).max(52),
  programDay: z.number().int().min(1).max(14),
  workoutTitle: z.string().nullish(),
  duration: z.number().nonnegative().nullish(),
})
const programTitle = z.object({ id: z.string(), title: z.string() })

async function send(step: string, url: string, init: RequestInit) {
  try {
    return await fetch(url, { ...init, redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(15_000) })
  } catch {
    throw new TonalError('unavailable', `${step}: no answer`)
  }
}

async function requestTokens(step: string, body: Record<string, string>) {
  const res = await send(step, AUTH_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ client_id: CLIENT_ID, ...body }),
  })
  const data: unknown = await res.json().catch(() => null)
  if (!res.ok) {
    const code = authFailure.safeParse(data).data?.error ?? 'no code'
    const summary = `${step}: ${res.status} ${code}`
    // A wrong password also comes back as 403, so look at the code before the status.
    if (code === 'invalid_grant') throw new TonalError('rejected', summary)
    if (res.status === 403 || res.status === 429) throw new TonalError('blocked', summary)
    if (res.status === 401) throw new TonalError('rejected', summary)
    throw new TonalError('unavailable', summary)
  }
  const parsed = tokens.safeParse(data)
  if (!parsed.success) throw new TonalError('changed', `${step}: unexpected answer`)
  return { idToken: parsed.data.id_token, refreshToken: parsed.data.refresh_token ?? null }
}

/** Exchanges a password for tokens. The caller must not keep the password. */
export async function signIn(username: string, password: string) {
  const { idToken, refreshToken } = await requestTokens('sign-in', {
    grant_type: 'password',
    username,
    password,
    scope: 'openid profile email offline_access',
  })
  if (!refreshToken) throw new TonalError('changed', 'sign-in: no refresh token')
  return { idToken, refreshToken }
}

/** Exchanges a refresh token for new tokens. Save the new refresh token before doing anything else. */
export async function refresh(refreshToken: string) {
  const next = await requestTokens('refresh', { grant_type: 'refresh_token', refresh_token: refreshToken })
  return { idToken: next.idToken, refreshToken: next.refreshToken ?? refreshToken }
}

/** Reads an answer. The error names the field that changed, which comes from our own schema, and never its value. */
function read<T>(step: string, shape: z.ZodType<T>, data: unknown): T {
  const parsed = shape.safeParse(data)
  if (parsed.success) return parsed.data
  const field = parsed.error.issues[0]?.path.filter(p => typeof p === 'string').join('.')
  throw new TonalError('changed', `${step}: unexpected answer${field ? ` in ${field}` : ''}`)
}

async function get<T>(step: string, path: string, idToken: string, shape: z.ZodType<T>): Promise<T> {
  if (!allowedPaths.some(allowed => allowed.test(path))) throw new Error('This Tonal path is not allowed')
  const res = await send(step, API_URL + path, { method: 'GET', headers: { Authorization: `Bearer ${idToken}` } })
  if (res.status === 403 || res.status === 429) throw new TonalError('blocked', `${step}: ${res.status}`)
  if (res.status === 401) throw new TonalError('rejected', `${step}: 401`)
  if (res.status === 404) throw new TonalError('missing', `${step}: 404`)
  if (!res.ok) throw new TonalError('unavailable', `${step}: ${res.status}`)
  return read(step, shape, await res.json().catch(() => null))
}

export const getUserId = async (idToken: string) => (await get('profile', '/users/userinfo', idToken, profile)).id

/** The person's activities since a date, including ones that Tonal imported from other apps. */
export async function getActivities(userId: string, since: Date, idToken: string): Promise<TonalActivity[]> {
  const all = await get('activities', `/users/${userId}/activity-summaries`, idToken, listed)
  // Older entries are never used, so a strange one must not stop the sync.
  return read('activities', z.array(activity), all.filter(a => Date.parse(a.timestamp) >= since.getTime()))
}

export async function getSummary(userId: string, activityId: string, idToken: string) {
  const path = `/users/${userId}/workout-summaries/${activityId}`
  try {
    return await get('summary', path, idToken, summary)
  } catch (error) {
    // The two reference projects disagree about this address.
    if (!(error instanceof TonalError) || error.problem !== 'missing') throw error
    return get('summary', `/formatted${path}`, idToken, summary)
  }
}

export async function getProgram(programId: string, idToken: string) {
  const { programWorkouts, workouts, ...found } = await get('program', `/programs/${programId}`, idToken, program)
  const titles = new Map<string, string>()
  for (const item of workouts ?? []) {
    const { data } = programTitle.safeParse(item)
    if (data) titles.set(data.id, data.title)
  }
  const schedule = new Map<string, ProgramWorkout>()
  for (const item of programWorkouts ?? []) {
    const { data } = programWorkout.safeParse(item)
    if (!data) continue
    const { programWeek: week, programDay: day } = data
    // A program can hold the same day once per difficulty level. One is enough for a plan.
    if (schedule.has(`${week}.${day}`)) continue
    // The short titles are codes, such as "D1A".
    const short = data.workoutTitle && !/^[A-Z]\d+[A-Z]?$/i.test(data.workoutTitle.trim()) ? data.workoutTitle : ''
    const title = (titles.get(data.workoutId) || short).trim().slice(0, 60) || `Workout ${day}`
    const minutes = data.duration ? Math.min(600, Math.max(1, Math.round(data.duration / 60))) : null
    schedule.set(`${week}.${day}`, { week, day, title, minutes })
  }
  return { ...found, schedule: [...schedule.values()].sort((a, b) => a.week - b.week || a.day - b.day) }
}
