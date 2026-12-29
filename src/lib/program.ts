/** One workout in a Tonal program. Weeks and days count from 1. */
export type ProgramWorkout = { week: number; day: number; title: string; minutes: number | null }

export const workoutsIn = (schedule: ProgramWorkout[], week: number) =>
  schedule.filter(w => w.week === week).sort((a, b) => a.day - b.day)
