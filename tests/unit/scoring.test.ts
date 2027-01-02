import { suggestGoal } from '@/lib/goals'
import { describe, expect, it } from 'vitest'
import { rankByTotal, scoreWeek, sessionLoad, weekStatus, type WeekFacts, nextSessionPoints, weekGoal, EXAMPLE } from '@/lib/scoring'

const base: WeekFacts = {
  planned: 4, excused: 0, done: 4, load: 1000, minutes: 150, ratedMinutes: 150, goal: 150, previousLoads: [1000, 1000],
  isRecovery: false, confirmed: true, unexplained: 0, checkInSent: true,
}
const total = (f: Partial<WeekFacts>) => scoreWeek({ ...base, ...f })?.total

describe('PLAN.md section 9 test cases', () => {
  it('5 planned, 4 done, 1 explained: 90', () => {
    expect(total({ planned: 5, done: 4, load: 1000, previousLoads: [1200, 1200] })).toBe(90)
  })
  it('3 planned, 3 done, load above the baseline: 100', () => {
    expect(total({ planned: 3, done: 3, load: 900, previousLoads: [600, 600] })).toBe(100)
  })
  it('4 planned, 1 excused, 2 done, not confirmed: 74', () => {
    const f = { planned: 3, excused: 1, done: 2, load: 540, previousLoads: [800, 800], minutes: 90, goal: 160, confirmed: false }
    expect(total(f)).toBe(74)
  })
  it('a new member who plans 1 and does 1 scores less than one who does 7 of 10', () => {
    const fresh = { previousLoads: [] }
    expect(total({ ...fresh, planned: 1, done: 1, minutes: 30, ratedMinutes: 30, goal: 75 })).toBe(67)
    expect(total({ ...fresh, planned: 10, done: 7, minutes: 200, ratedMinutes: 200, goal: 240 })).toBe(83)
  })
  it('recovery week: 100', () => {
    expect(total({ planned: 3, done: 3, load: 500, previousLoads: [800, 800], isRecovery: true, minutes: 90 })).toBe(100)
  })
  it('every session excused: paused, no score', () => {
    expect(scoreWeek({ ...base, planned: 0, excused: 3, done: 0 })).toBeNull()
  })
})

describe('scoreWeek', () => {
  it('averages only the last 4 scored weeks', () => {
    expect(scoreWeek({ ...base, load: 500, previousLoads: [1000, 1000, 1000, 1000, 9000] })?.effort).toBe(15)
  })
  it('uses rated minutes until there are 2 scored weeks', () => {
    expect(scoreWeek({ ...base, load: 1, ratedMinutes: 75, previousLoads: [1000] })?.effort).toBe(15)
  })
  it('does not divide by a baseline of 0', () => {
    expect(scoreWeek({ ...base, previousLoads: [0, 0] })?.effort).toBe(30)
  })
  it('still counts unplanned workouts when nothing was planned', () => {
    expect(scoreWeek({ ...base, planned: 0, done: 0, minutes: 60 })).toMatchObject({ consistency: 0, goal: 10, effort: 30 })
  })
  it('gives no extra points past the goal', () => {
    expect(scoreWeek({ ...base, minutes: 900 })?.goal).toBe(25)
  })
  it('lowers the goal for excused sessions and recovery', () => {
    expect(weekGoal({ planned: 1, excused: 3, isRecovery: false, goal: 200 })).toBe(50)
    expect(weekGoal({ planned: 4, excused: 0, isRecovery: true, goal: 200 })).toBe(120)
  })
  it('takes away 8 points for an unexplained miss', () => {
    expect(scoreWeek({ ...base, unexplained: 1 })?.accountability).toBe(12)
  })
  it('rounds only the total', () => {
    expect(scoreWeek({ ...base, planned: 3, done: 1 })?.consistency).toBeCloseTo(8.333, 3)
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

it('offers the points that one more planned session adds', () => {
  const f = { ...base, planned: 3, done: 1, minutes: 60 }
  expect(nextSessionPoints(f, null)).toBe(8)
  expect(nextSessionPoints(f, 30)).toBe(13)
  expect(nextSessionPoints({ ...f, minutes: 500 }, 30)).toBe(8)
  expect(nextSessionPoints({ ...f, done: 3 }, 30)).toBeNull()
  expect(nextSessionPoints({ ...f, planned: 0, done: 0 }, 30)).toBeNull()
})

it('suggests a gentler start by age', () => {
  expect([suggestGoal('active', null), suggestGoal('active', 'adult'), suggestGoal('active', 'over65')]).toEqual([150, 150, 120])
})

it('explains itself with a week that adds up', () => {
  expect(EXAMPLE.score).toEqual({ consistency: 18.75, goal: 20, effort: 24, accountability: 20, total: 83 })
})
