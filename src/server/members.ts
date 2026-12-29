import { randomUUID } from 'node:crypto'
import { and, asc, eq } from 'drizzle-orm'
import { z } from 'zod'
import { getDb, type Tx } from '../db/index.ts'
import { authUser, googleConnections, memberInvites, members, tonalConnections } from '../db/schema.ts'
import { UserError } from './guard.ts'

export const colors = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'] as const
const name = z.string().trim().min(1, 'Enter a name.').max(30, 'Keep the name under 30 characters.')

export const memberInput = z.object({
  name,
  /** Without one, the person enters their own from the invite link. */
  email: z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address.')).optional(),
})
export const profileInput = z.object({ name, showDetails: z.boolean() })

async function insertMember(tx: Tx, input: z.infer<typeof memberInput>, isAdmin: boolean) {
  const current = await tx.select().from(members).where(eq(members.active, true)).for('update')
  const color = colors.find(c => !current.some(m => m.color === c))
  if (!color) throw new UserError('The board is full. It holds 6 people.')

  if (!input.email) {
    await tx.insert(members).values({ displayName: input.name, color, isAdmin })
    return
  }
  const userId = randomUUID()
  const added = await tx
    .insert(authUser)
    .values({ id: userId, name: input.name, email: input.email })
    .onConflictDoNothing()
    .returning({ id: authUser.id })
  if (added.length === 0) throw new UserError('That email address is already on the board.')
  await tx.insert(members).values({ userId, displayName: input.name, color, isAdmin })
}

/** Admin only. The caller checks that. */
export const addMember = (input: z.infer<typeof memberInput>) =>
  getDb().transaction(tx => insertMember(tx, input, false))

/** Creates the first admin. Does nothing when the address is already an admin. */
export async function seedAdmin(address: string) {
  const input = memberInput.required().parse({ name: 'Admin', email: address })
  return getDb().transaction(async tx => {
    const [existing] = await tx
      .select({ id: members.id, isAdmin: members.isAdmin })
      .from(authUser)
      .innerJoin(members, eq(members.userId, authUser.id))
      .where(eq(authUser.email, input.email))
    if (existing?.isAdmin) return 'unchanged'
    if (existing) {
      await tx.update(members).set({ isAdmin: true }).where(eq(members.id, existing.id))
      return 'promoted'
    }
    await insertMember(tx, input, true)
    return 'created'
  })
}

/**
 * Admin only. The caller checks that. Deleting the sign-in user also ends every session.
 * The training history stays, but the person leaves the board.
 */
export function removeMember(adminId: string, memberId: string) {
  return getDb().transaction(async tx => {
    if (adminId === memberId) throw new UserError('You cannot remove yourself.')
    const [member] = await tx
      .select()
      .from(members)
      .where(and(eq(members.id, memberId), eq(members.active, true)))
      .for('update')
    if (!member) throw new UserError('That person was not found.')
    await tx.update(members).set({ active: false, isAdmin: false }).where(eq(members.id, memberId))
    await tx.delete(memberInvites).where(eq(memberInvites.memberId, memberId))
    await tx.delete(tonalConnections).where(eq(tonalConnections.memberId, memberId))
    await tx.delete(googleConnections).where(eq(googleConnections.memberId, memberId))
    if (member.userId) await tx.delete(authUser).where(eq(authUser.id, member.userId))
  })
}

/** Admin only. The caller checks that. */
export function listMembers() {
  return getDb()
    .select({
      id: members.id,
      name: members.displayName,
      color: members.color,
      isAdmin: members.isAdmin,
      email: authUser.email,
      signedIn: authUser.emailVerified,
      tonal: tonalConnections.status,
      tonalError: tonalConnections.lastError,
      tonalSyncedAt: tonalConnections.lastSyncedAt,
      google: googleConnections.status,
      googleError: googleConnections.lastError,
      googleSyncedAt: googleConnections.lastSyncedAt,
    })
    .from(members)
    .leftJoin(authUser, eq(members.userId, authUser.id))
    .leftJoin(tonalConnections, eq(tonalConnections.memberId, members.id))
    .leftJoin(googleConnections, eq(googleConnections.memberId, members.id))
    .where(eq(members.active, true))
    .orderBy(asc(members.createdAt))
}

export async function updateProfile(memberId: string, input: z.infer<typeof profileInput>) {
  await getDb()
    .update(members)
    .set({ displayName: input.name, showDetails: input.showDetails })
    .where(and(eq(members.id, memberId), eq(members.active, true)))
}
