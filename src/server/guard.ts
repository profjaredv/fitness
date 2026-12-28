import { and, eq } from 'drizzle-orm'
import { getDb, type Tx } from '../db/index.ts'
import { members, weeklyScores } from '../db/schema.ts'
import { type DateString, lockTime } from '../lib/time.ts'

/** A problem to show to the person. Anything else is a bug and stays out of the interface. */
export class UserError extends Error {}

/**
 * Runs a change for one member. The row lock makes that member's changes run one at a time,
 * so that two requests cannot claim the same planned session.
 */
export function asMember<T>(memberId: string, change: (tx: Tx) => Promise<T>): Promise<T> {
  return getDb().transaction(async tx => {
    const [member] = await tx
      .select({ id: members.id })
      .from(members)
      .where(and(eq(members.id, memberId), eq(members.active, true)))
      .for('update')
    if (!member) throw new UserError('This member is no longer active.')
    return change(tx)
  })
}

export async function assertWeekOpen(tx: Tx, memberId: string, weekStart: DateString, now: Date) {
  const [saved] = await tx
    .select({ status: weeklyScores.status })
    .from(weeklyScores)
    .where(and(eq(weeklyScores.memberId, memberId), eq(weeklyScores.weekStart, weekStart)))
  const open = saved ? ['open', 'reopened'].includes(saved.status) : now < lockTime(weekStart)
  if (!open) throw new UserError('That week is closed. Ask the admin to reopen it.')
}

