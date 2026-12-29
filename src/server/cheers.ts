import { and, desc, eq, gte, inArray } from 'drizzle-orm'
import { z } from 'zod'
import { getDb } from '../db/index.ts'
import { cheers, members } from '../db/schema.ts'
import { addDays, pacificDate } from '../lib/time.ts'
import { UserError } from './guard.ts'

export const cheerTexts = { cheer: 'You’ve got this!', help: 'Need a hand?', race: 'Catch me if you can!' } as const
export const cheerKind = z.enum(['cheer', 'help', 'race'])

/** Sends one tap of encouragement. The same one counts once a day. */
export async function sendCheer(fromId: string, toId: string, kind: z.infer<typeof cheerKind>, now: Date) {
  if (fromId === toId) throw new UserError('Send this to someone else.')
  const db = getDb()
  const active = await db
    .select({ id: members.id })
    .from(members)
    .where(and(inArray(members.id, [fromId, toId]), eq(members.active, true)))
  if (active.length < 2) throw new UserError('That person was not found.')
  await db
    .insert(cheers)
    .values({ fromMemberId: fromId, toMemberId: toId, kind, date: pacificDate(now) })
    .onConflictDoNothing()
}

/** Encouragement from today and yesterday. Only the person it was sent to sees it. */
export async function getCheers(memberId: string, now: Date) {
  const rows = await getDb()
    .select({ id: cheers.id, kind: cheers.kind, from: members.displayName, color: members.color })
    .from(cheers)
    .innerJoin(members, eq(cheers.fromMemberId, members.id))
    .where(
      and(eq(cheers.toMemberId, memberId), eq(members.active, true), gte(cheers.date, addDays(pacificDate(now), -1))),
    )
    .orderBy(desc(cheers.createdAt))
  return rows.map(({ kind, ...row }) => ({ ...row, text: cheerTexts[kind] }))
}
