import { describe, expect, it } from 'vitest'
import { rankByTotal, scoreWeek, sessionLoad, weekStatus, type WeekFacts, nextSessionPoints } from '@/lib/scoring'

const base: WeekFacts = {
  planned: 4, excused: 0, done: 4, load: 1000, ratedSessions: 4, previousLoads: [1000, 1000],
  isRecovery: false, confirmed: true, unexplained: 0, checkInSent: true,
}
const total = (f: Partial<WeekFacts>) => scoreWeek({ ...base, ...f })?.total

describe('PLAN.md section 9 test cases', () => {
  it('5 planned, 4 done, 1 explained: 85', () => {
    expect(total({ planned: 5, done: 4, load: 1000, previousLoads: [1200, 1200] })).toBe(85)
  })
  it('3 planned, 3 done, load above the baseline: 100', () => {
    expect(total({ planned: 3, done: 3, load: 900, previousLoads: [600, 600] })).toBe(100)
  })
  it('4 planned, 1 excused, 2 done, not confirmed: 72', () => {
    expect(total({ planned: 3, excused: 1, done: 2, load: 540, previousLoads: [800, 800], confirmed: false })).toBe(72)
  })
  it('new member, 4 planned, 3 done, 2 rated: 73', () => {
    expect(total({ done: 3, ratedSessions: 2, previousLoads: [] })).toBe(73)
  })
  it('recovery week: 100', () => {
    expect(total({ planned: 3, done: 3, load: 500, previousLoads: [800, 800], isRecovery: true })).toBe(100)
  })
  it('every session excused: paused, no score', () => {
    expect(scoreWeek({ ...base, planned: 0, excused: 3, done: 0 })).toBeNull()
  })
})

describe('scoreWeek', () => {
  it('averages only the last 4 scored weeks', () => {
    expect(scoreWeek({ ...base, load: 500, previousLoads: [1000, 1000, 1000, 1000, 9000] })?.effort).toBe(15)
  })
  it('uses rated sessions until there are 2 scored weeks', () => {
    expect(scoreWeek({ ...base, load: 1, ratedSessions: 2, previousLoads: [1000] })?.effort).toBe(15)
  })
  it('does not divide by a baseline of 0', () => {
    expect(scoreWeek({ ...base, previousLoads: [0, 0] })?.effort).toBe(30)
  })
  it('gives no consistency or effort points when nothing was planned', () => {
    expect(scoreWeek({ ...base, planned: 0, done: 0 })).toMatchObject({ consistency: 0, effort: 0 })
  })
  it('takes away 8 points for an unexplained miss', () => {
    expect(scoreWeek({ ...base, unexplained: 1 })?.accountability).toBe(12)
  })
  it('rounds only the total', () => {
    expect(scoreWeek({ ...base, planned: 3, done: 1 })?.consistency).toBeCloseTo(16.667, 3)
  })
})

it('gives an unrated session a load of 0', () => {
  expect(sessionLoad({ minutes: 40, rating: null })).toBe(0)
  expect(sessionLoad({ minutes: 40, rating: 6 })).toBe(240)
})

it('shares a rank between tied totals and leaves paused people unranked', () => {
  const ranked = rankByTotal([
    { id: 'a', total: 78 }, { id: 'b', total: null }, { id: 'c', total: 96 }, { id: 'd', total: 78 }, { id: 'e', total: 0 },
  ])
  expect(ranked.map(p => [p.id, p.rank])).toEqual([['c', 1], ['a', 2], ['d', 2], ['e', 4], ['b', null]])
})

it.each([
  [{ planned: 3, excused: 0, done: 3, missed: 0 }, 'Done'],
  [{ planned: 3, excused: 0, done: 1, missed: 0 }, 'On pace'],
  [{ planned: 3, excused: 0, done: 1, missed: 1 }, 'Behind'],
  [{ planned: 0, excused: 2, done: 0, missed: 0 }, 'Paused'],
  [{ planned: 0, excused: 0, done: 0, missed: 0 }, null],
] as const)('labels %j as %s', (facts, label) => expect(weekStatus(facts)).toBe(label))

it('offers the points that one more planned session is sure to add', () => {
  expect(nextSessionPoints({ planned: 3, done: 1 })).toBe(16)
  expect(nextSessionPoints({ planned: 3, done: 3 })).toBeNull()
  expect(nextSessionPoints({ planned: 0, done: 0 })).toBeNull()
})
