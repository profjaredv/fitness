import type { DateString } from './time.ts'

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
