// Weekly scoring (PLAN.md section 9). Version 4 has the same points as version 3, but only verified workouts earn them. Pure functions only.
// Versions 1 and 2 had no activity goal. Weeks saved with them are scored again.
// Screens display what this module returns and never calculate scores themselves.

export const PASSES_PER_MONTH = 2

/** What each habit is worth, for the scores and for the screens that offer them. */
export const HABIT_POINTS = { confirm: 8, explain: 8, checkIn: 4 }
const PLAN_POINTS = 25
const GOAL_POINTS = 25
const EFFORT_POINTS = 30

/** The most that each part can earn. */
export const PART_POINTS = { consistency: PLAN_POINTS, goal: GOAL_POINTS, effort: EFFORT_POINTS, accountability: 20 }

/** What finishing one more planned session adds, or null when it adds nothing. A rating can earn more. */
export function nextSessionPoints(f: WeekFacts, minutes: number | null) {
  if (f.done >= f.planned) return null
  const goal = weekGoal(f)
  const more = Math.min(minutes ?? 0, Math.max(0, goal - f.minutes))
  return Math.floor(PLAN_POINTS / f.planned + (GOAL_POINTS * more) / goal)
}

export type RulesVersion = 3 | 4
export const OLDEST_RULES = 3

/** `verifiedFrom` is the Monday that the admin chose for verified-only scoring, or null. */
export const rulesFor = (weekStart: string, verifiedFrom: string | null): RulesVersion =>
  verifiedFrom !== null && weekStart >= verifiedFrom ? 4 : 3

/** A device measured it, or another family member confirmed it. */
export const isVerified = (w: { verified: boolean; confirmedBy: string | null }) => w.verified || w.confirmedBy !== null

/** Whether a workout earns consistency and effort points. */
export const earnsPoints = (w: { verified: boolean; confirmedBy: string | null }, rules: RulesVersion) =>
  rules === 3 || isVerified(w)

export type WeekFacts = {
  /** Sessions planned for the week, not counting excused ones. */
  planned: number
  excused: number
  done: number
  /** Minutes times effort rating, added up. Unrated sessions add 0. */
  load: number
  /** Active minutes, planned or not, and how many of them have an effort rating. */
  minutes: number
  ratedMinutes: number
  /** The person's own goal for a full week, in minutes. */
  goal: number
  /** Loads of the last scored weeks, newest first. Only the first 4 count. */
  previousLoads: number[]
  isRecovery: boolean
  confirmed: boolean
  /** Missed sessions that nobody has explained or moved. */
  unexplained: number
  checkInSent: boolean
}

export type WeekScore = { consistency: number; goal: number; effort: number; accountability: number; total: number }

export const sessionLoad = (s: { minutes: number; rating: number | null }) => s.minutes * (s.rating ?? 0)

export const isPaused = (f: Pick<WeekFacts, 'planned' | 'excused'>) => f.planned === 0 && f.excused > 0

/** Excused sessions and a recovery week make a week smaller. */
const weekSize = (f: Pick<WeekFacts, 'planned' | 'excused' | 'isRecovery'>) =>
  (f.excused > 0 ? f.planned / (f.planned + f.excused) : 1) * (f.isRecovery ? 0.6 : 1)

/** The minutes to reach this week. */
export const weekGoal = (f: Pick<WeekFacts, 'planned' | 'excused' | 'isRecovery' | 'goal'>) =>
  Math.max(1, Math.round(f.goal * weekSize(f)))

/** Returns null for a paused week, which has no score. */
export function scoreWeek(f: WeekFacts): WeekScore | null {
  if (isPaused(f)) return null

  const consistency = f.planned === 0 ? 0 : PLAN_POINTS * Math.min(1, f.done / f.planned)
  const goal = GOAL_POINTS * Math.min(1, f.minutes / weekGoal(f))
  const effort = EFFORT_POINTS * Math.min(1, effortShare(f))
  const accountability = 
    (f.confirmed ? HABIT_POINTS.confirm : 0) +
    (f.unexplained === 0 ? HABIT_POINTS.explain : 0) +
    (f.checkInSent ? HABIT_POINTS.checkIn : 0)

  return { consistency, goal, effort, accountability, total: Math.round(consistency + goal + effort + accountability) }
}

function effortShare(f: WeekFacts) {
  const loads = f.previousLoads.slice(0, 4)
  const average = loads.reduce((sum, load) => sum + load, 0) / (loads.length || 1)
  // Without a usable baseline, compare the rated minutes with the goal instead.
  if (loads.length < 2 || average === 0) return f.ratedMinutes / weekGoal(f)
  return f.load / (average * weekSize(f))
}

const exampleFacts: WeekFacts = {
  planned: 4, excused: 0, done: 3, load: 0, minutes: 120, ratedMinutes: 120, goal: 150, previousLoads: [],
  isRecovery: false, confirmed: true, unexplained: 0, checkInSent: true,
}
/** A made-up week that the help screen shows, scored by the real rules. */
export const EXAMPLE = { facts: exampleFacts, score: scoreWeek(exampleFacts)! }

/** Highest total first. Tied totals share a rank, and people without a score come last without one. */
export function rankByTotal<T extends { total: number | null }>(people: T[]): (T & { rank: number | null })[] {
  return [...people]
    .sort((a, b) => (b.total ?? -1) - (a.total ?? -1))
    .map(p => ({
      ...p,
      rank: p.total === null ? null : 1 + people.filter(o => o.total !== null && o.total > p.total!).length,
    }))
}

export type Status = 'Done' | 'On pace' | 'Behind' | 'Paused'

/** `missed` counts planned sessions whose day has passed, explained or not. */
export function weekStatus(f: { planned: number; excused: number; done: number; missed: number }): Status | null {
  if (isPaused(f)) return 'Paused'
  if (f.planned === 0) return null
  if (f.done >= f.planned) return 'Done'
  return f.missed > 0 ? 'Behind' : 'On pace'
}
