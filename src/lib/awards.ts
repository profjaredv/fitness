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
