import { type DateString, pacificDate } from './time.ts'

export type Kind = 'tonal' | 'run' | 'other'
type Open = { id: string; date: DateString; kind: Kind }

/**
 * Picks the planned session that a logged workout counts toward: the same kind on the same day,
 * then the same kind in the same week. A session that was already missed comes before one still to come.
 * `open` must hold only that week's sessions that are not done, moved, or excused.
 */
export function pickMatch<T extends Open>(workout: { date: DateString; kind: Kind }, open: T[]): T | null {
  const sameKind = open.filter(p => p.kind === workout.kind).sort((a, b) => a.date.localeCompare(b.date))
  return sameKind.find(p => p.date === workout.date) ?? sameKind[0] ?? null
}

type Recorded = {
  source: 'tonal' | 'import' | 'manual'
  kind: Kind
  startedAt: Date
  minutes: number
  countsSeparately: boolean
}

/** The record to keep comes first: Tonal, then imported, then manual. */
export const sourceOrder = { tonal: 0, import: 1, manual: 2 } as const

/**
 * Whether two records describe the same workout. 'overlap' means that they share more than half of the shorter one.
 * 'day' means that someone logged a Tonal workout by hand on the day that Tonal recorded one. The quick log
 * uses the time of logging, so those two often do not overlap.
 */
export function sameWorkout(a: Recorded, b: Recorded): 'overlap' | 'day' | null {
  if (a.source === b.source || a.countsSeparately || b.countsSeparately) return null
  const end = (r: Recorded) => r.startedAt.getTime() + r.minutes * 60_000
  const shared = Math.min(end(a), end(b)) - Math.max(a.startedAt.getTime(), b.startedAt.getTime())
  if (shared > Math.min(a.minutes, b.minutes) * 30_000) return 'overlap'
  const sources = [a.source, b.source]
  const byHand = sources.includes('tonal') && sources.includes('manual') && a.kind === 'tonal' && b.kind === 'tonal'
  return byHand && pacificDate(a.startedAt) === pacificDate(b.startedAt) ? 'day' : null
}
