import { expect, it } from 'vitest'
import { pickMatch } from '@/lib/matching'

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
