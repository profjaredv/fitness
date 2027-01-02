import { and, desc, eq, inArray } from 'drizzle-orm'
import { z } from 'zod'
import { getDb } from '../db/index.ts'
import { activityGoals, members, weeklyScores } from '../db/schema.ts'
import { ageRanges, GOAL, goalLevels } from '../lib/goals.ts'
import { addDays, pacificDate, weekStartOf } from '../lib/time.ts'
import { asMember } from './guard.ts'

/** A person's first goal counts from the start, so their earlier weeks use it too. */
const ALWAYS = '2000-01-03'

const range = `Choose ${GOAL.min} to ${GOAL.max} minutes.`
export const goalInput = z.object({
  level: z.enum(Object.keys(goalLevels) as [keyof typeof goalLevels], 'Choose an activity level.'),
  minutes: z.number('Enter your weekly minutes.').int('Enter whole minutes.').min(GOAL.min, range).max(GOAL.max, range),
  ageRange: z.enum(Object.keys(ageRanges) as [keyof typeof ageRanges]).nullable(),
  purpose: z.string().trim().max(80, 'Keep the goal under 80 characters.'),
  sharePurpose: z.boolean(),
})

/** The first goal applies to every week. Later changes start next Monday, so nobody can lower a goal to win this week. */
export async function setGoal(memberId: string, input: z.infer<typeof goalInput>, now: Date) {
  const { level, minutes, ageRange, purpose, sharePurpose } = input
  await asMember(memberId, async tx => {
    await tx.update(members).set({ ageRange, purpose: purpose || null, sharePurpose }).where(eq(members.id, memberId))
    const [newest] = await tx
      .select()
      .from(activityGoals)
      .where(eq(activityGoals.memberId, memberId))
      .orderBy(desc(activityGoals.fromWeek))
      .limit(1)
    if (newest?.level === level && newest.minutes === minutes) return
    const fromWeek = newest ? addDays(weekStartOf(pacificDate(now)), 7) : ALWAYS
    await tx
      .insert(activityGoals)
      .values({ memberId, fromWeek, level, minutes })
      .onConflictDoUpdate({ target: [activityGoals.memberId, activityGoals.fromWeek], set: { level, minutes } })
    if (newest) return
    // Version 0 makes closeDueWeeks score these weeks again.
    await tx
      .update(weeklyScores)
      .set({ rulesVersion: 0 })
      .where(and(eq(weeklyScores.memberId, memberId), inArray(weeklyScores.status, ['locked', 'paused'])))
  })
}

/** The goal for this week, and the one that replaces it next Monday, if any. */
export async function getGoals(memberId: string, now: Date) {
  const rows = await getDb()
    .select()
    .from(activityGoals)
    .where(eq(activityGoals.memberId, memberId))
    .orderBy(desc(activityGoals.fromWeek))
  const week = weekStartOf(pacificDate(now))
  return { current: rows.find(r => r.fromWeek <= week) ?? null, next: rows.find(r => r.fromWeek > week) ?? null }
}
