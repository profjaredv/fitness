import { expect, it } from 'vitest'
import { pace, workoutStats } from '@/lib/stats'

const run = { kind: 'run' as const, minutes: 9, distance: 1, details: null }
const plain = (w: Parameters<typeof workoutStats>[0]) => workoutStats(w).join(', ').replaceAll('\u00a0', ' ')

it('shows distance and pace for a run, from the exact time when it is known', () => {
  expect(plain(run)).toBe('9 min, 1 mi, 9:00 /mi')
  expect(plain({ ...run, details: { seconds: 515 } })).toBe('9 min, 1 mi, 8:35 /mi')
  expect(plain({ ...run, distance: 3.1, minutes: 25, details: { seconds: 1499.6 } })).toBe('25 min, 3.1 mi, 8:04 /mi')
})

it('leaves out what is unknown or cannot be right', () => {
  expect(plain({ ...run, distance: null })).toBe('9 min')
  expect(pace({ ...run, distance: 40 })).toBeNull()
  expect(pace({ ...run, distance: 0.01 })).toBeNull()
})

it('shows pounds for lifting, and distance without a pace for other types', () => {
  expect(plain({ kind: 'tonal', minutes: 40, distance: null, details: { volume: 9000 } })).toBe('40 min, 9,000 lb')
  expect(plain({ ...run, kind: 'other', distance: 12 })).toBe('9 min, 12 mi')
})
