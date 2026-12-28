// A small read-only client for Tonal's unofficial API. Never log a request, a response, or an error body here.
//
// The addresses, client ID, and paths come from two MIT-licensed projects:
//   https://github.com/dlwiest/ts-tonal-client
//   https://github.com/curlrequests/toneget
import { z } from 'zod'

const AUTH_URL = 'https://tonal.auth0.com/oauth/token'
const API_URL = 'https://api.tonal.com/v6'
const CLIENT_ID = 'ERCyexW-xoVG_Yy3RDe-eV4xsOnRHP6L'

/** The only paths this app may read (PLAN.md section 7). Add one here only after adding it to the plan. */
const allowedPaths = [/^\/users\/userinfo$/]

export type TonalProblem =
  /** Tonal did not accept the email and password, or the saved token. */
  | 'rejected'
  /** Tonal refused the request itself. Stop until the next night. */
  | 'blocked'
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
const profile = z.object({ id: z.string().regex(/^[\w-]{1,64}$/) })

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

async function get<T>(step: string, path: string, idToken: string, shape: z.ZodType<T>): Promise<T> {
  if (!allowedPaths.some(allowed => allowed.test(path))) throw new Error('This Tonal path is not allowed')
  const res = await send(step, API_URL + path, { method: 'GET', headers: { Authorization: `Bearer ${idToken}` } })
  if (res.status === 403 || res.status === 429) throw new TonalError('blocked', `${step}: ${res.status}`)
  if (res.status === 401) throw new TonalError('rejected', `${step}: 401`)
  if (!res.ok) throw new TonalError('unavailable', `${step}: ${res.status}`)
  const parsed = shape.safeParse(await res.json().catch(() => null))
  if (!parsed.success) throw new TonalError('changed', `${step}: unexpected answer`)
  return parsed.data
}

export const getUserId = async (idToken: string) => (await get('profile', '/users/userinfo', idToken, profile)).id
