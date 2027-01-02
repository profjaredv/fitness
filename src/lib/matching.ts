import { type DateString, pacificDate } from './time.ts'

export type Kind = 'tonal' | 'run' | 'stretch' | 'other'

/** Names that mean stretching, for imported workouts and for sessions planned before there was a Stretch type. */
export const isStretchName = (name: string) => /\b(bend|stretch\w*|yoga|mobility|flexibility)\b/i.test(name)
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
  source: 'tonal' | 'google' | 'import' | 'manual'
  kind: Kind
  startedAt: Date
  minutes: number
  countsSeparately: boolean
}

/** The record to keep comes first: Tonal, then Google Health, then what Tonal imported, then manual. */
export const sourceOrder = { tonal: 0, google: 1, import: 2, manual: 3 } as const

/**
 * Whether two records describe the same workout. 'overlap' means that they share more than half of the shorter one.
 * 'day' means that someone logged a Tonal workout or a run by hand on the day that Tonal or Google Health recorded
 * one. The quick log uses the time of logging, so those two often do not overlap.
 * Google Health can list a workout twice, once from each app that saved it, so its own records are compared too.
 */
export function sameWorkout(a: Recorded, b: Recorded): 'overlap' | 'day' | null {
  if ((a.source === b.source && a.source !== 'google') || a.countsSeparately || b.countsSeparately) return null
  const end = (r: Recorded) => r.startedAt.getTime() + r.minutes * 60_000
  const shared = Math.min(end(a), end(b)) - Math.max(a.startedAt.getTime(), b.startedAt.getTime())
  if (shared > Math.min(a.minutes, b.minutes) * 30_000) return 'overlap'
  const sources = [a.source, b.source]
  const recorded = sources.includes('tonal') || sources.includes('google')
  const byHand = recorded && sources.includes('manual') && a.kind === b.kind && a.kind !== 'other'
  return byHand && pacificDate(a.startedAt) === pacificDate(b.startedAt) ? 'day' : null
}
