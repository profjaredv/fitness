// Streaks, wins, and badges. They are for fun and never change a score.
import { rankByTotal } from './scoring.ts'

export type PastWeek = { memberId: string; weekStart: string; planned: number; done: number; total: number | null; status: string }

const keepsStreak = (w: { planned: number; done: number }) => w.planned > 0 && w.done >= w.planned * 0.8

/**
 * Weeks in a row with at least 80% of the planned sessions done. A paused week is skipped and does not break it.
 * The week being shown adds to the streak once it is there, and cannot break it while it is still going on.
 */
export function streak(
  past: Pick<PastWeek, 'weekStart' | 'planned' | 'done' | 'status'>[],
  shown: { planned: number; done: number; over: boolean; paused: boolean },
) {
  if (shown.over && !shown.paused && !keepsStreak(shown)) return 0
  let weeks = keepsStreak(shown) ? 1 : 0
  for (const w of past.toSorted((a, b) => b.weekStart.localeCompare(a.weekStart))) {
    if (w.status === 'paused') continue
    if (!keepsStreak(w)) break
    weeks++
  }
  return weeks
}

const ranks = (weeks: PastWeek[]) => rankByTotal(weeks.filter(w => w.total !== null))

/** Finished weeks that each person won. A tie counts for everyone in it, and a week with one person counts for nobody. */
export function wins(past: PastWeek[]) {
  const count = new Map<string, number>()
  for (const week of new Set(past.map(w => w.weekStart))) {
    const ranked = ranks(past.filter(w => w.weekStart === week))
    if (ranked.length < 2) continue
    for (const w of ranked) if (w.rank === 1 && w.total! > 0) count.set(w.memberId, (count.get(w.memberId) ?? 0) + 1)
  }
  return count
}

/** Places gained since the week before. Null for someone who was not ranked in both weeks. */
export function placesGained(before: PastWeek[], memberId: string, rank: number | null) {
  const old = ranks(before).find(w => w.memberId === memberId)?.rank
  return old && rank ? old - rank : null
}

export type Award = 'perfect' | 'pounds' | 'miles'
type Entry = { id: string; planned: number; done: number; pounds: number; miles: number; shares: boolean }

/** The week's badges. Only people who share their details compete for pounds and miles, so a badge reveals nothing. */
export function awards(people: Entry[]) {
  const sharing = people.filter(p => p.shares)
  const best = (key: 'pounds' | 'miles') => Math.max(0, ...sharing.map(p => p[key]))
  const most = { pounds: best('pounds'), miles: best('miles') }
  return new Map(
    people.map(p => {
      const won: Award[] = []
      if (p.planned > 0 && p.done >= p.planned) won.push('perfect')
      for (const key of ['pounds', 'miles'] as const) if (p.shares && p[key] > 0 && p[key] === most[key]) won.push(key)
      return [p.id, won]
    }),
  )
}

const points = (n: number) => `${n} ${n === 1 ? 'point' : 'points'}`

/** One line about the nearest rival, or null when there is nobody to race. */
export function chase(people: { id: string; name: string; total: number | null }[], viewerId: string, over: boolean) {
  const me = people.find(p => p.id === viewerId)
  const others = people.filter(p => p.id !== viewerId && p.total !== null)
  if (!me || others.length === 0) return null
  if (me.total === null) return 'Make a plan to join the race.'
  const ahead = others.filter(p => p.total! > me.total!).sort((a, b) => a.total! - b.total!)[0]
  if (ahead) return `You ${over ? 'finished' : 'are'} ${points(ahead.total! - me.total)} behind ${ahead.name}.`
  const next = others.sort((a, b) => b.total! - a.total!)[0]!
  if (next.total === me.total) return `You ${over ? 'tied' : 'are tied'} with ${next.name}.`
  return over ? `You won by ${points(me.total - next.total!)}.` : `You lead ${next.name} by ${points(me.total - next.total!)}.`
}

const LEVEL_POINTS = 100

/** Every point from a finished week counts toward the next level, so levels only go up by training. */
export function levelFor(points: number) {
  return { level: Math.floor(points / LEVEL_POINTS) + 1, into: points % LEVEL_POINTS, size: LEVEL_POINTS }
}

export const pointsEarned = (past: Pick<PastWeek, 'total'>[]) => past.reduce((sum, w) => sum + (w.total ?? 0), 0)

/** The longest streak ever, so that a trophy is never taken back. */
export function longestStreak(past: Pick<PastWeek, 'weekStart' | 'planned' | 'done' | 'status'>[]) {
  let best = 0
  let run = 0
  for (const w of past.toSorted((a, b) => a.weekStart.localeCompare(b.weekStart))) {
    if (w.status === 'paused') continue
    run = keepsStreak(w) ? run + 1 : 0
    best = Math.max(best, run)
  }
  return best
}

export type Career = { workouts: number; miles: number; pounds: number; perfect: number; streak: number; wins: number }

const shelf: { name: string; of: keyof Career; goal: number }[] = [
  { name: 'First workout', of: 'workouts', goal: 1 },
  { name: '25 workouts', of: 'workouts', goal: 25 },
  { name: '100 workouts', of: 'workouts', goal: 100 },
  { name: 'Perfect week', of: 'perfect', goal: 1 },
  { name: '4-week streak', of: 'streak', goal: 4 },
  { name: 'Week won', of: 'wins', goal: 1 },
  { name: '26.2 miles run', of: 'miles', goal: 26.2 },
  { name: '100 miles run', of: 'miles', goal: 100 },
  { name: '100,000 lb lifted', of: 'pounds', goal: 100_000 },
  { name: '1,000,000 lb lifted', of: 'pounds', goal: 1_000_000 },
]

/** Every trophy, with how close the person is, from 0 to 1. */
export const trophies = (career: Career) =>
  shelf.map(({ name, of, goal }) => ({ name, of, progress: Math.min(1, career[of] / goal), won: career[of] >= goal }))
