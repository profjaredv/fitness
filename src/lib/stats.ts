import type { Kind } from './matching.ts'
import { formatPounds } from './pounds.ts'

type Stats = {
  kind: Kind
  minutes: number
  distance: number | null
  details: { seconds?: number; volume?: number } | null
}

export const formatMiles = (miles: number) => miles.toLocaleString('en-US', { maximumFractionDigits: 2 })

/** Average minutes and seconds per mile, such as "8:35". Null without a distance, or when the numbers cannot be right. */
export function pace({ minutes, distance, details }: Pick<Stats, 'minutes' | 'distance' | 'details'>) {
  if (!distance) return null
  // The exact time is known only for synced workouts.
  const perMile = Math.round((details?.seconds ?? minutes * 60) / distance)
  if (perMile < 180 || perMile > 3600) return null
  return `${Math.floor(perMile / 60)}:${String(perMile % 60).padStart(2, '0')}`
}

/** The numbers that matter for each type: distance and pace for a run, and pounds for lifting. */
export function workoutStats(w: Stats) {
  const stats = [`${w.minutes}\u00a0min`]
  if (w.distance) stats.push(`${formatMiles(w.distance)}\u00a0mi`)
  const average = w.kind === 'run' ? pace(w) : null
  if (average) stats.push(`${average}\u00a0/mi`)
  if (w.details?.volume) stats.push(`${formatPounds(w.details.volume)}\u00a0lb`)
  return stats
}
