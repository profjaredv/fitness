import { and, eq } from 'drizzle-orm'
import { z } from 'zod'
import { getDb } from '../db/index.ts'
import { checkIns } from '../db/schema.ts'
import { addDays, type DateString, lockTime, pacificDate, weekday, weekStartOf } from '../lib/time.ts'
import { asMember, assertWeekOpen, UserError } from './guard.ts'

const answer = z.string().trim().min(1, 'Answer both questions.').max(1000, 'Keep each answer under 1,000 characters.')
export const checkInInput = z.object({ wentWell: answer, changeNextWeek: answer })

/** The week to check in for: this week on Sunday, last week until Monday at noon, and otherwise none. */
export function checkInWeek(now: Date): DateString | null {
  const today = pacificDate(now)
  const thisWeek = weekStartOf(today)
  if (weekday(today) === 6) return thisWeek
  const lastWeek = addDays(thisWeek, -7)
  return now < lockTime(lastWeek) ? lastWeek : null
}

export async function getCheckIn(memberId: string, weekStart: DateString) {
  const [row] = await getDb()
    .select()
    .from(checkIns)
    .where(and(eq(checkIns.memberId, memberId), eq(checkIns.weekStart, weekStart)))
  return row ?? null
}

export function sendCheckIn(memberId: string, weekStart: DateString, input: z.infer<typeof checkInInput>, now: Date) {
  return asMember(memberId, async tx => {
    if (pacificDate(now) < addDays(weekStart, 6)) throw new UserError('Check-in opens on Sunday.')
    await assertWeekOpen(tx, memberId, weekStart, now)
    await tx
      .insert(checkIns)
      .values({ memberId, weekStart, ...input, submittedAt: now })
      .onConflictDoUpdate({ target: [checkIns.memberId, checkIns.weekStart], set: { ...input, submittedAt: now } })
  })
}
