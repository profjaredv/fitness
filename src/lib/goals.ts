// Weekly activity goals. The suggestions are a starting point, and each person sets their own number.

export const GOAL = { default: 150, min: 60, max: 900 }

export const goalLevels = {
  starting: 'Getting started',
  active: 'Staying active',
  training: 'Training for something',
} as const
export type GoalLevel = keyof typeof goalLevels

export const ageRanges = { under18: 'Under 18', adult: '18 to 64', over65: '65 or older' } as const
export type AgeRange = keyof typeof ageRanges

const suggestions = {
  usual: { starting: 75, active: 150, training: 240 },
  gentler: { starting: 60, active: 120, training: 200 },
}

/** Minutes a week to start from. Age only changes this suggestion, and never a score. */
export const suggestGoal = (level: GoalLevel, age: AgeRange | null) =>
  suggestions[age === 'under18' || age === 'over65' ? 'gentler' : 'usual'][level]
