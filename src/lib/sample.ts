// Invented people and numbers for choosing a design. Phase 2 replaces this file with real data.
// Scores are written out here. Screens display scores and never calculate them.

export type DayState = 'done' | 'planned' | 'missed' | 'excused' | 'rest'
export type Status = 'Done' | 'On pace' | 'Behind' | 'Paused'

export type BoardMember = {
  id: string
  name: string
  /** Index of the person's color, --p1 to --p6 in globals.css. */
  color: 1 | 2 | 3 | 4 | 5 | 6
  rank: number | null
  status: Status
  plans: { name: string; week: number; weeks: number }[]
  done: number
  planned: number
  days: [DayState, DayState, DayState, DayState, DayState, DayState, DayState]
  score: { consistency: number; effort: number; accountability: number; total: number } | null
  note: string
  /** Null when the person keeps workout details private. */
  workouts: { day: string; title: string; minutes: number; rating: number }[] | null
}

export const week = {
  label: 'June 8 to 14',
  dates: [8, 9, 10, 11, 12, 13, 14],
  /** Thursday. 0 is Monday. */
  today: 3,
}

export const members: BoardMember[] = [
  {
    id: 'otis', name: 'Otis', color: 1, rank: 1, status: 'Done',
    plans: [{ name: 'Strong Basics', week: 2, weeks: 4 }],
    done: 3, planned: 3,
    days: ['done', 'rest', 'done', 'done', 'rest', 'rest', 'rest'],
    score: { consistency: 50, effort: 30, accountability: 16, total: 96 },
    note: 'All three sessions are done. The check-in adds the last 4 points.',
    workouts: [
      { day: 'Mon', title: 'Lower body', minutes: 42, rating: 7 },
      { day: 'Wed', title: 'Upper body', minutes: 38, rating: 6 },
      { day: 'Thu', title: 'Full body', minutes: 45, rating: 8 },
    ],
  },
  {
    id: 'nadia', name: 'Nadia', color: 2, rank: 2, status: 'On pace',
    plans: [{ name: 'Half Marathon', week: 5, weeks: 12 }],
    done: 3, planned: 4,
    days: ['done', 'done', 'rest', 'done', 'rest', 'planned', 'rest'],
    score: { consistency: 37.5, effort: 24, accountability: 16, total: 78 },
    note: 'One long run left, planned for Saturday.',
    workouts: [
      { day: 'Mon', title: 'Easy run', minutes: 35, rating: 4 },
      { day: 'Tue', title: 'Hill repeats', minutes: 40, rating: 8 },
      { day: 'Thu', title: 'Tempo run', minutes: 45, rating: 7 },
    ],
  },
  {
    id: 'felix', name: 'Felix', color: 3, rank: 2, status: 'On pace',
    plans: [{ name: 'Lunch Rowing', week: 3, weeks: 8 }],
    done: 3, planned: 4,
    days: ['done', 'rest', 'done', 'done', 'planned', 'rest', 'rest'],
    score: { consistency: 37.5, effort: 24.5, accountability: 16, total: 78 },
    note: 'One row left, planned for Friday.',
    workouts: null,
  },
  {
    id: 'wren', name: 'Wren', color: 4, rank: 4, status: 'Behind',
    plans: [
      { name: 'First 5K', week: 4, weeks: 9 },
      { name: 'Upper Body Build', week: 1, weeks: 6 },
    ],
    done: 2, planned: 5,
    days: ['done', 'missed', 'done', 'rest', 'planned', 'rest', 'planned'],
    score: { consistency: 20, effort: 12, accountability: 16, total: 48 },
    note: 'Tuesday was missed and explained. An extra session this week can replace it.',
    workouts: [
      { day: 'Mon', title: 'Run and walk', minutes: 28, rating: 5 },
      { day: 'Wed', title: 'Push and pull', minutes: 32, rating: 6 },
    ],
  },
  {
    id: 'marlowe', name: 'Marlowe', color: 5, rank: 5, status: 'On pace',
    plans: [{ name: 'Weekend Rides', week: 7, weeks: 10 }],
    done: 1, planned: 3,
    days: ['done', 'rest', 'rest', 'rest', 'planned', 'planned', 'rest'],
    score: { consistency: 16.7, effort: 9, accountability: 8, total: 34 },
    note: 'Two rides are still to come. The week was not confirmed by Sunday.',
    workouts: null,
  },
  {
    id: 'june', name: 'June', color: 6, rank: null, status: 'Paused',
    plans: [{ name: 'Evening Yoga', week: 6, weeks: 10 }],
    done: 0, planned: 0,
    days: ['excused', 'rest', 'excused', 'rest', 'excused', 'rest', 'rest'],
    score: null,
    note: 'Every session is excused, so this week has no score and does not break a streak.',
    workouts: null,
  },
]

export const activity = [
  { member: 'otis', text: 'finished Full body, 45 min', when: 'Today' },
  { member: 'nadia', text: 'finished Tempo run, 45 min', when: 'Today' },
  { member: 'felix', text: 'finished a session', when: 'Today' },
  { member: 'wren', text: 'finished Push and pull, 32 min', when: 'Wednesday' },
  { member: 'otis', text: 'finished Upper body, 38 min', when: 'Wednesday' },
]
