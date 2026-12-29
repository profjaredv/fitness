// Weekly scoring (PLAN.md section 9). Version 2 has the same points as version 1, but only counted workouts earn them. Pure functions only.
// Screens display what this module returns and never calculate scores themselves.

export const PASSES_PER_MONTH = 2

/** What each habit is worth, for the scores and for the screens that offer them. */
export const HABIT_POINTS = { confirm: 8, explain: 8, checkIn: 4 }
const CONSISTENCY_POINTS = 50

/** The least that finishing one more planned session adds, or null when it adds nothing. A rating can earn more. */
export const nextSessionPoints = (f: { planned: number; done: number }) =>
  f.done < f.planned ? Math.floor(CONSISTENCY_POINTS / f.planned) : null

export type RulesVersion = 1 | 2

/** `verifiedFrom` is the Monday that the admin chose for version 2, or null. */
export const rulesFor = (weekStart: string, verifiedFrom: string | null): RulesVersion =>
  verifiedFrom !== null && weekStart >= verifiedFrom ? 2 : 1

/** A device measured it, or another family member confirmed it. */
export const isVerified = (w: { verified: boolean; confirmedBy: string | null }) => w.verified || w.confirmedBy !== null

/** Whether a workout earns consistency and effort points. */
export const earnsPoints = (w: { verified: boolean; confirmedBy: string | null }, rules: RulesVersion) =>
  rules === 1 || isVerified(w)

export type WeekFacts = {
  /** Sessions planned for the week, not counting excused ones. */
  planned: number
  excused: number
  done: number
  /** Minutes times effort rating, added up. Unrated sessions add 0. */
  load: number
  ratedSessions: number
  /** Loads of the last scored weeks, newest first. Only the first 4 count. */
  previousLoads: number[]
  isRecovery: boolean
  confirmed: boolean
  /** Missed sessions that nobody has explained or moved. */
  unexplained: number
  checkInSent: boolean
}

export type WeekScore = { consistency: number; effort: number; accountability: number; total: number }

export const sessionLoad = (s: { minutes: number; rating: number | null }) => s.minutes * (s.rating ?? 0)

export const isPaused = (f: Pick<WeekFacts, 'planned' | 'excused'>) => f.planned === 0 && f.excused > 0

/** Returns null for a paused week, which has no score. */
export function scoreWeek(f: WeekFacts): WeekScore | null {
  if (isPaused(f)) return null

  const consistency = f.planned === 0 ? 0 : CONSISTENCY_POINTS * Math.min(1, f.done / f.planned)
  const effort = f.planned === 0 ? 0 : 30 * Math.min(1, effortShare(f))
  const accountability = 
    (f.confirmed ? HABIT_POINTS.confirm : 0) +
    (f.unexplained === 0 ? HABIT_POINTS.explain : 0) +
    (f.checkInSent ? HABIT_POINTS.checkIn : 0)

  return { consistency, effort, accountability, total: Math.round(consistency + effort + accountability) }
}

function effortShare(f: WeekFacts) {
  const loads = f.previousLoads.slice(0, 4)
  const average = loads.reduce((sum, load) => sum + load, 0) / (loads.length || 1)
  // Without a usable baseline, count rated sessions instead.
  if (loads.length < 2 || average === 0) return f.ratedSessions / f.planned

  const baseline = average * (f.planned / (f.planned + f.excused)) * (f.isRecovery ? 0.6 : 1)
  return f.load / baseline
}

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
