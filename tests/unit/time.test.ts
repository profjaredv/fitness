import { expect, it } from 'vitest'
import { addDays, confirmDeadline, isDate, lockTime, pacificDate, pacificInput, pacificInstant, weekStartOf, weeksBetween } from '@/lib/time'

it('uses the Pacific date, not the UTC date', () => {
  expect(pacificDate(new Date('2026-06-09T06:59:00Z'))).toBe('2026-06-08')
  expect(pacificDate(new Date('2026-06-09T07:00:00Z'))).toBe('2026-06-09')
})

it('starts weeks on Monday', () => {
  expect(weekStartOf('2026-06-08')).toBe('2026-06-08')
  expect(weekStartOf('2026-06-14')).toBe('2026-06-08')
  expect(weeksBetween('2026-06-10', '2026-06-22')).toBe(2)
})

it('finds deadlines on both sides of a clock change', () => {
  // Clocks go forward on March 8, 2026 and back on November 1, 2026.
  expect(confirmDeadline('2026-03-09').toISOString()).toBe('2026-03-09T04:00:00.000Z')
  expect(lockTime('2026-03-02').toISOString()).toBe('2026-03-09T19:00:00.000Z')
  expect(lockTime('2026-02-23').toISOString()).toBe('2026-03-02T20:00:00.000Z')
  expect(confirmDeadline('2026-11-02').toISOString()).toBe('2026-11-02T05:00:00.000Z')
  expect(pacificInstant('2026-11-01').toISOString()).toBe('2026-11-01T07:00:00.000Z')
  expect(pacificInstant('2026-03-08').toISOString()).toBe('2026-03-08T08:00:00.000Z')
})

it('round-trips a form value', () => {
  const at = new Date('2026-12-28T20:15:00Z')
  const [date, time] = pacificInput(at).split('T')
  expect(pacificInstant(date!, time).toISOString()).toBe(at.toISOString())
})

it('handles dates', () => {
  expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
  expect(isDate('2026-02-30')).toBe(false)
  expect(isDate('2026-02-28')).toBe(true)
  expect(isDate('nope')).toBe(false)
})
