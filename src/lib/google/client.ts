// A small read-only client for the Google Health API. Never log a request, a response, or an error body here.
// Reference: https://developers.google.com/health
import { z } from 'zod'

const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth'
const TOKEN_URL = 'https://oauth2.googleapis.com/token'
const REVOKE_URL = 'https://oauth2.googleapis.com/revoke'
const EXERCISE_URL = 'https://health.googleapis.com/v4/users/me/dataTypes/exercise/dataPoints'
/** The only permission this app asks for: reading activity, never writing it. */
const SCOPE = 'https://www.googleapis.com/auth/googlehealth.activity_and_fitness.readonly'
const PAGE = 25
const MAX_PAGES = 8

export type GoogleProblem =
  /** The permission ended, or was never given. The person has to connect again. */
  | 'rejected'
  /** Google refused the request, such as when the API is not turned on for this project. */
  | 'refused'
  /** The answer did not have the expected shape. */
  | 'changed'
  /** Google could not be reached, or had a problem of its own. */
  | 'unavailable'

export class GoogleError extends Error {
  readonly problem: GoogleProblem
  /** Safe to log: it holds only our own words, a status number, and a short error code. */
  readonly summary: string
  constructor(problem: GoogleProblem, summary: string) {
    super(summary)
    this.problem = problem
    this.summary = summary
  }
}

const settings = () => ({
  id: process.env.GOOGLE_CLIENT_ID ?? '',
  secret: process.env.GOOGLE_CLIENT_SECRET ?? '',
  redirect: `${new URL(process.env.BETTER_AUTH_URL ?? 'http://localhost').origin}/api/google/callback`,
})
export const hasGoogleSettings = () => Boolean(settings().id && settings().secret && process.env.BETTER_AUTH_URL)

/** Where the person gives permission. Asking for consent every time makes Google return a refresh token. */
export function consentUrl(state: string, challenge: string) {
  const { id, redirect } = settings()
  const url = new URL(AUTH_URL)
  url.search = new URLSearchParams({
    client_id: id,
    redirect_uri: redirect,
    response_type: 'code',
    scope: SCOPE,
    access_type: 'offline',
    prompt: 'consent',
    state,
    code_challenge: challenge,
    code_challenge_method: 'S256',
  }).toString()
  return url.toString()
}

const tokens = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1).optional(),
  scope: z.string().optional(),
})
const failure = z.object({ error: z.string().regex(/^[a-z_]{1,40}$/) })

/** Zod drops every field that is not named here, such as calories. Heart rate and GPS are used once and not saved. */
const exercise = z.object({
  name: z.string().regex(/^users\/[^/]+\/dataTypes\/exercise\/dataPoints\/[^/]{1,200}$/),
  dataSource: z
    .object({
      recordingMethod: z.string().optional(),
      application: z.object({ packageName: z.string().optional() }).optional(),
    })
    .optional(),
  exercise: z.object({
    exerciseType: z.string(),
    displayName: z.string().optional(),
    activeDuration: z.string().regex(/^\d+(\.\d+)?s$/).optional(),
    interval: z.object({ startTime: z.iso.datetime({ offset: true }), endTime: z.iso.datetime({ offset: true }) }),
    exerciseMetadata: z.object({ hasGps: z.boolean().optional() }).optional(),
    metricsSummary: z
      .object({
        distanceMillimeters: z.number().optional(),
        averageHeartRateBeatsPerMinute: z.union([z.string(), z.number()]).optional(),
      })
      .optional(),
  }),
})
export type GoogleExercise = z.infer<typeof exercise>
const list = z.object({ dataPoints: z.array(z.unknown()).optional(), nextPageToken: z.string().optional() })

async function send(step: string, url: string, init: RequestInit) {
  try {
    return await fetch(url, { ...init, redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(15_000) })
  } catch {
    throw new GoogleError('unavailable', `${step}: no answer`)
  }
}

async function requestTokens(step: string, body: Record<string, string>) {
  const { id, secret } = settings()
  const res = await send(step, TOKEN_URL, {
    method: 'POST',
    body: new URLSearchParams({ client_id: id, client_secret: secret, ...body }),
  })
  const data: unknown = await res.json().catch(() => null)
  if (!res.ok) {
    const code = failure.safeParse(data).data?.error ?? 'no code'
    // Anything else, such as invalid_client, is a problem with the board's own settings.
    const problem = code === 'invalid_grant' ? 'rejected' : res.status >= 500 ? 'unavailable' : 'refused'
    throw new GoogleError(problem, `${step}: ${res.status} ${code}`)
  }
  const parsed = tokens.safeParse(data)
  if (!parsed.success) throw new GoogleError('changed', `${step}: unexpected answer`)
  return parsed.data
}

/** Exchanges the one-time code. Google lets people untick a permission, so check that it was given. */
export async function exchangeCode(code: string, verifier: string) {
  const got = await requestTokens('connect', {
    grant_type: 'authorization_code',
    code,
    code_verifier: verifier,
    redirect_uri: settings().redirect,
  })
  if (!got.scope?.split(' ').includes(SCOPE)) throw new GoogleError('rejected', 'connect: permission not given')
  if (!got.refresh_token) throw new GoogleError('changed', 'connect: no refresh token')
  return got.refresh_token
}

export async function refresh(refreshToken: string) {
  const got = await requestTokens('refresh', { grant_type: 'refresh_token', refresh_token: refreshToken })
  return { accessToken: got.access_token, refreshToken: got.refresh_token ?? refreshToken }
}

/** Ends the permission at Google too. */
export async function revoke(refreshToken: string) {
  await send('revoke', REVOKE_URL, { method: 'POST', body: new URLSearchParams({ token: refreshToken }) })
}

type Exercises = { points: GoogleExercise[]; unreadable: number; field: string | null }

/** The field that was wrong. Names come from our own schema, never from the answer. */
const wrongField = (error: z.ZodError) => error.issues[0]?.path.filter(p => typeof p === 'string').join('.') || null

/** Every exercise that started on or after a date, in the person's own time zone. */
export async function getExercises(since: string, accessToken: string): Promise<Exercises> {
  const found: Exercises = { points: [], unreadable: 0, field: null }
  let pageToken = ''
  for (let page = 0; page < MAX_PAGES; page++) {
    const url = new URL(EXERCISE_URL)
    url.searchParams.set('pageSize', String(PAGE))
    url.searchParams.set('filter', `exercise.interval.civil_start_time >= "${since}"`)
    if (pageToken) url.searchParams.set('pageToken', pageToken)
    const res = await send('workouts', url.toString(), { method: 'GET', headers: { Authorization: `Bearer ${accessToken}` } })
    if (res.status === 401) throw new GoogleError('rejected', 'workouts: 401')
    if (!res.ok) throw new GoogleError(res.status >= 500 ? 'unavailable' : 'refused', `workouts: ${res.status}`)
    const parsed = list.safeParse(await res.json().catch(() => null))
    if (!parsed.success) throw new GoogleError('changed', 'workouts: unexpected answer')
    for (const data of parsed.data.dataPoints ?? []) {
      // One strange record must not hide the others.
      const point = exercise.safeParse(data)
      if (point.success) found.points.push(point.data)
      else {
        found.unreadable++
        found.field ??= wrongField(point.error)
      }
    }
    pageToken = parsed.data.nextPageToken ?? ''
    if (!pageToken) return found
  }
  return found
}
