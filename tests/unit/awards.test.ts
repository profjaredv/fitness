import { describe, expect, it } from 'vitest'
import { awards, chase, isEasyWin, levelFor, longestStreak, type PastWeek, placesGained, pointsEarned, streak, trophies, wins } from '@/lib/awards'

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
  const entry = { planned: 3, done: 2, minutes: 0, pounds: 0, miles: 0, shares: true }
  const won = awards([
    { ...entry, id: 'n', done: 3, pounds: 900 }, { ...entry, id: 'o', miles: 4, minutes: 50 },
    { ...entry, id: 'p', pounds: 5000, miles: 9, shares: false }, { ...entry, id: 'q', planned: 0, done: 0 },
  ])
  expect(Object.fromEntries(won)).toEqual({ n: ['perfect', 'pounds'], o: ['minutes', 'miles'], p: [], q: [] })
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

it('turns points from finished weeks into levels', () => {
  expect(levelFor(0)).toEqual({ level: 1, into: 0, size: 100 })
  expect(levelFor(pointsEarned([{ total: 80 }, { total: null }, { total: 45 }]))).toEqual({ level: 2, into: 25, size: 100 })
})

it('remembers the longest streak after it ends', () => {
  const past = [
    week('2026-05-04', 5), week('2026-05-11', 0, { planned: 0, status: 'paused' }), week('2026-05-18', 4),
    week('2026-05-25', 1), week('2026-06-01', 5),
  ]
  expect(longestStreak(past)).toBe(2)
  expect(longestStreak([])).toBe(0)
})

it('shows each trophy as won or how close it is', () => {
  const all = trophies({ workouts: 5, miles: 30, pounds: 0, perfect: 0, streak: 1, wins: 0 })
  expect(all.filter(t => t.won).map(t => t.name)).toEqual(['First workout', '26.2 miles run'])
  expect(all.find(t => t.name === '25 workouts')!.progress).toBeCloseTo(0.2)
})

it('spots an easy win, but never for someone who reached their own goal', () => {
  const winner = { id: 'n', rank: 1, minutes: 30, goal: 75, active: 1 }
  const other = { id: 'o', rank: 2, minutes: 200, goal: 240, active: 7 }
  const easy = (w: Partial<typeof winner>, o: Partial<typeof other> = {}) => isEasyWin([{ ...winner, ...w }, { ...other, ...o }], 'n')
  expect(easy({})).toBe(true)
  expect(easy({ minutes: 70, active: 3 })).toBe(true)
  expect(easy({ minutes: 75 })).toBe(false)
  expect(easy({ minutes: 70, active: 3 }, { minutes: 100 })).toBe(false)
  expect(easy({ rank: 2 }, { rank: 1 })).toBe(false)
  expect(isEasyWin([winner], 'n')).toBe(false)
  const people = [{ id: 'n', name: 'Nadia', total: 67, minutes: 30, awards: ['easy' as const] }, { id: 'o', name: 'Otis', total: 60 }]
  expect(chase(people, 'n', true)).toBe('You won by 7 points. It counts, but 30 minutes won’t get you very far.')
  expect(chase(people, 'o', true)).toBe('You finished 7 points behind Nadia. Nadia won with just 30 minutes, and that won’t get anyone very far.')
})
