import { describe, expect, it } from 'vitest'
import { pickMatch, sameWorkout } from '@/lib/matching'

const open = [
  { id: 'fri', date: '2026-06-12', kind: 'run' as const },
  { id: 'tue', date: '2026-06-09', kind: 'run' as const },
  { id: 'wed', date: '2026-06-10', kind: 'tonal' as const },
]

it('prefers the same day, then the earliest open session of that kind', () => {
  expect(pickMatch({ date: '2026-06-12', kind: 'run' }, open)?.id).toBe('fri')
  expect(pickMatch({ date: '2026-06-11', kind: 'run' }, open)?.id).toBe('tue')
})

it('does not match a different kind', () => {
  expect(pickMatch({ date: '2026-06-10', kind: 'other' }, open)).toBeNull()
})

describe('sameWorkout', () => {
  const record = (source: 'tonal' | 'import' | 'manual', time: string, minutes: number, extra = {}) => ({
    source, kind: 'other' as const, startedAt: new Date(`2026-06-08T${time}:00-07:00`), minutes, countsSeparately: false, ...extra,
  })
  it('needs more than half of the shorter workout', () => {
    expect(sameWorkout(record('import', '07:00', 60), record('manual', '07:40', 40))).toBeNull()
    expect(sameWorkout(record('import', '07:00', 60), record('manual', '07:39', 40))).toBe('overlap')
  })
  it('never merges the same source or a workout that the person separated', () => {
    expect(sameWorkout(record('manual', '07:00', 60), record('manual', '07:00', 60))).toBeNull()
    expect(sameWorkout(record('tonal', '07:00', 60), record('manual', '07:00', 60, { countsSeparately: true }))).toBeNull()
  })
})
