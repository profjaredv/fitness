import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { and, eq, gt, lte } from 'drizzle-orm'
import { z } from 'zod'
import { getDb, type Tx } from '../db/index.ts'
import { authUser, memberInvites, members } from '../db/schema.ts'
import { sendEmail } from './email.ts'
import { UserError } from './guard.ts'

const WEEK = 7 * 24 * 60 * 60_000
const hash = (token: string) => createHash('sha256').update(token).digest('hex')

export const inviteInput = z.object({
  token: z.string().regex(/^[\w-]{43}$/),
  /** Missing when the page only asks who the invitation is for. */
  email: z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address.')).optional(),
})

const invalid = 'This invite link has expired or was already used. Ask for a new one.'

/** Admin only. The caller checks that. Returns a link that works for 7 days, until the person signs in. */
export function createInvite(memberId: string, now: Date) {
  return getDb().transaction(async tx => {
    const [member] = await tx
      .select({ name: members.displayName, email: authUser.email, signedIn: authUser.emailVerified })
      .from(members)
      .leftJoin(authUser, eq(members.userId, authUser.id))
      .where(and(eq(members.id, memberId), eq(members.active, true)))
    if (!member) throw new UserError('That person was not found.')
    if (member.signedIn) throw new UserError(`${member.name} has already signed in.`)
    const token = randomBytes(32).toString('base64url')
    await tx.delete(memberInvites).where(lte(memberInvites.expiresAt, now))
    await tx
      .insert(memberInvites)
      .values({ memberId, tokenHash: hash(token), expiresAt: new Date(now.getTime() + WEEK) })
    // After the # so that the browser never sends it, and it stays out of every server log.
    const url = `${new URL(process.env.BETTER_AUTH_URL ?? '').origin}/join#${token}`
    return { url, name: member.name, email: member.email }
  })
}

/** Admin only. The caller checks that. */
export async function emailInvite(memberId: string, from: string, now: Date) {
  const { url, name, email } = await createInvite(memberId, now)
  if (!email) throw new UserError('There is no email address for this person. Share the link instead.')
  try {
    await sendEmail({
      to: email,
      subject: `${from} invited you to the Family Training Board`,
      text: `Hi ${name},\n\n${from} invited you to the Family Training Board, a private weekly board for the family's workouts.\n\nJoin here:\n${url}\n\nThe link works for 7 days. If you did not expect this, ignore this email.`,
    })
  } catch (error) {
    console.error(`An invitation could not be sent: ${error instanceof Error ? error.message : 'unknown'}`)
    throw new UserError('The email could not be sent. Share the link instead.')
  }
}

async function findInvite(tx: Tx | ReturnType<typeof getDb>, token: string, now: Date) {
  const [found] = await tx
    .select({ memberId: members.id, name: members.displayName, userId: members.userId, email: authUser.email, signedIn: authUser.emailVerified })
    .from(memberInvites)
    .innerJoin(members, eq(memberInvites.memberId, members.id))
    .leftJoin(authUser, eq(members.userId, authUser.id))
    .where(and(eq(memberInvites.tokenHash, hash(token)), gt(memberInvites.expiresAt, now), eq(members.active, true)))
  if (!found || found.signedIn) throw new UserError(invalid)
  return found
}

export async function readInvite(token: string, now: Date) {
  const { name, email } = await findInvite(getDb(), token, now)
  return { name, email }
}

/**
 * Saves the address that the invited person will sign in with. The link alone signs nobody in:
 * they still need the code sent to that address. Until then they can come back and correct a typo.
 */
export function acceptInvite(token: string, email: string, now: Date) {
  return getDb().transaction(async tx => {
    const first = await findInvite(tx, token, now)
    await tx.select({ id: members.id }).from(members).where(eq(members.id, first.memberId)).for('update')
    const invite = await findInvite(tx, token, now)
    if (invite.email === email) return
    const [taken] = await tx.select({ id: authUser.id }).from(authUser).where(eq(authUser.email, email))
    if (taken) throw new UserError('That email address is already on the board. Use a different one.')
    if (invite.userId) {
      await tx.update(authUser).set({ email }).where(eq(authUser.id, invite.userId))
    } else {
      const id = randomUUID()
      await tx.insert(authUser).values({ id, name: invite.name, email })
      await tx.update(members).set({ userId: id }).where(eq(members.id, invite.memberId))
    }
  })
}
