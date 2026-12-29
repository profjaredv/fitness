import { describe, expect, it } from 'vitest'
import { awards, chase, type PastWeek, placesGained, streak, wins } from '@/lib/awards'

const week = (weekStart: string, done: number, extra: Partial<PastWeek> = {}): PastWeek =>
  ({ memberId: 'n', weekStart, planned: 5, done, total: done * 10, status: 'locked', ...extra })
const now = { planned: 5, done: 1, over: false, paused: false }

describe('streak', () => {
  it('needs 80% each week, and an unfinished week cannot break it', () => {
    const past = [week('2026-06-01', 4), week('2026-06-08', 5), week('2026-05-25', 3), week('2026-05-18', 5)]
    expect(streak(past, now)).toBe(2)
    expect(streak(past, { ...now, done: 4 })).toBe(3)
    expect(streak(past, { ...now, over: true })).toBe(0)
  })
  it('skips paused weeks and stops at a week with no plan', () => {
    expect(streak([week('2026-06-08', 0, { planned: 0, status: 'paused' }), week('2026-06-01', 5)], now)).toBe(1)
    expect(streak([week('2026-06-01', 5)], { planned: 0, done: 0, over: true, paused: true })).toBe(1)
    expect(streak([week('2026-06-08', 0, { planned: 0 }), week('2026-06-01', 5)], now)).toBe(0)
  })
})

it('counts wins, with ties for everyone and none for racing alone', () => {
  const past = [
    week('a', 5), week('a', 4, { memberId: 'o' }), week('b', 3), week('b', 3, { memberId: 'o' }),
    week('c', 5), week('d', 0), week('d', 0, { memberId: 'o' }), week('e', 0, { total: null }), week('e', 2, { memberId: 'o' }),
  ]
  expect([...wins(past)]).toEqual([['n', 2], ['o', 1]])
})

it('compares places with the week before', () => {
  const before = [week('a', 2), week('a', 5, { memberId: 'o' })]
  expect(placesGained(before, 'n', 1)).toBe(1)
  expect(placesGained(before, 'o', 2)).toBe(-1)
  expect(placesGained(before, 'new', 1)).toBeNull()
})

it('gives badges, and leaves private numbers out of the race', () => {
  const entry = { planned: 3, done: 2, pounds: 0, miles: 0, shares: true }
  const won = awards([
    { ...entry, id: 'n', done: 3, pounds: 900 }, { ...entry, id: 'o', miles: 4 },
    { ...entry, id: 'p', pounds: 5000, miles: 9, shares: false }, { ...entry, id: 'q', planned: 0, done: 0 },
  ])
  expect(Object.fromEntries(won)).toEqual({ n: ['perfect', 'pounds'], o: ['miles'], p: [], q: [] })
})

it('names the nearest rival', () => {
  const people = (me: number | null) => [
    { id: 'n', name: 'Nadia', total: me }, { id: 'o', name: 'Otis', total: 40 }, { id: 'r', name: 'Rosa', total: 60 },
  ]
  expect(chase(people(39), 'n', false)).toBe('You are 1 point behind Otis.')
  expect(chase(people(50), 'n', true)).toBe('You finished 10 points behind Rosa.')
  expect(chase(people(75), 'n', false)).toBe('You lead Rosa by 15 points.')
  expect(chase(people(60), 'n', false)).toBe('You are tied with Rosa.')
  expect(chase(people(null), 'n', false)).toBe('Make a plan to join the race.')
  expect(chase(people(10).slice(0, 1), 'n', false)).toBeNull()
})
