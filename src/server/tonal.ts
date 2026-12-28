import { and, count, eq, gt, isNotNull, lte } from 'drizzle-orm'
import { z } from 'zod'
import { getDb } from '../db/index.ts'
import { boardSettings, tonalAttempts, tonalConnections } from '../db/schema.ts'
import { addDays, pacificDate, pacificInstant } from '../lib/time.ts'
import { getUserId, signIn, TonalError } from '../lib/tonal/client.ts'
import { hasTokenKey, sealToken } from '../lib/tonal/token-box.ts'
import { asMember, UserError } from './guard.ts'

const HOUR = 3_600_000
const MAX_FAILURES = 5

export async function getTonalSettings(now: Date) {
  const [row] = await getDb().select().from(boardSettings).where(eq(boardSettings.id, 1))
  const until = row?.tonalBlockedUntil ?? null
  return { enabled: row?.tonalEnabled ?? true, blockedUntil: until && until > now ? until : null }
}

/** Admin only. The caller checks that. */
export async function setTonalEnabled(on: boolean) {
  await getDb()
    .insert(boardSettings)
    .values({ id: 1, tonalEnabled: on })
    .onConflictDoUpdate({ target: boardSettings.id, set: { tonalEnabled: on } })
}

/** The next 2 a.m. Pacific, when the nightly sync may try again. */
export function nextNight(now: Date) {
  const today = pacificDate(now)
  const tonight = pacificInstant(today, '02:00')
  return tonight > now ? tonight : pacificInstant(addDays(today, 1), '02:00')
}

export async function holdUntilNextNight(now: Date) {
  const tonalBlockedUntil = nextNight(now)
  await getDb()
    .insert(boardSettings)
    .values({ id: 1, tonalBlockedUntil })
    .onConflictDoUpdate({ target: boardSettings.id, set: { tonalBlockedUntil } })
}

/** The member's connection, without the token. */
export async function getTonalConnection(memberId: string) {
  const [row] = await getDb()
    .select({
      status: tonalConnections.status,
      connectedAt: tonalConnections.connectedAt,
      lastSyncedAt: tonalConnections.lastSyncedAt,
      failed: isNotNull(tonalConnections.lastError).mapWith(Boolean),
    })
    .from(tonalConnections)
    .where(eq(tonalConnections.memberId, memberId))
  return row ?? null
}

export const connectInput = z.object({
  email: z.string().trim().pipe(z.email('Enter the email address you use for Tonal.')),
  password: z.string().min(1, 'Enter your Tonal password.').max(500),
})

const messages = {
  rejected: 'Tonal did not accept that email and password.',
  blocked: 'Tonal refused the connection. The board will not try again until tomorrow. You can still log by hand.',
  missing: 'Tonal did not answer. Try again later.',
  changed: 'Tonal answered in a way the board does not understand. Nothing was saved.',
  unavailable: 'Tonal did not answer. Try again later.',
} as const

/** Uses the password once, then keeps only an encrypted token and the Tonal user ID. */
export async function connectTonal(memberId: string, input: z.infer<typeof connectInput>, now: Date) {
  if (!hasTokenKey()) throw new UserError('Tonal is not set up yet. Ask the admin to add the encryption key.')
  const settings = await getTonalSettings(now)
  if (!settings.enabled) throw new UserError('The admin has turned Tonal off.')
  if (settings.blockedUntil) throw new UserError(messages.blocked)

  // Counted before the request, so that tries sent together cannot slip past the limit.
  const attemptId = await asMember(memberId, async tx => {
    const hourAgo = new Date(now.getTime() - HOUR)
    await tx.delete(tonalAttempts).where(and(eq(tonalAttempts.memberId, memberId), lte(tonalAttempts.at, hourAgo)))
    const [{ n } = { n: 0 }] = await tx
      .select({ n: count() })
      .from(tonalAttempts)
      .where(and(eq(tonalAttempts.memberId, memberId), gt(tonalAttempts.at, hourAgo)))
    if (n >= MAX_FAILURES) throw new UserError('That is 5 failed tries. Wait an hour, then try again.')
    const [row] = await tx.insert(tonalAttempts).values({ memberId, at: now }).returning({ id: tonalAttempts.id })
    return row!.id
  })

  try {
    const { idToken, refreshToken } = await signIn(input.email, input.password)
    const tonalUserId = await getUserId(idToken)
    const { sealed, keyVersion } = sealToken(refreshToken, memberId)
    const connection = {
      tonalUserId,
      encryptedRefreshToken: sealed,
      keyVersion,
      status: 'connected' as const,
      connectedAt: now,
      syncingSince: null,
      lastError: null,
    }
    await asMember(memberId, async tx => {
      await tx
        .insert(tonalConnections)
        .values({ memberId, ...connection })
        .onConflictDoUpdate({ target: tonalConnections.memberId, set: connection })
      await tx.delete(tonalAttempts).where(eq(tonalAttempts.id, attemptId))
    })
  } catch (error) {
    if (!(error instanceof TonalError)) throw error
    console.error(`Tonal connection failed at ${error.summary}`)
    if (error.problem === 'blocked') await holdUntilNextNight(now)
    throw new UserError(messages[error.problem])
  }
}

/** Deletes the token right away. */
export async function disconnectTonal(memberId: string) {
  await getDb().delete(tonalConnections).where(eq(tonalConnections.memberId, memberId))
}
