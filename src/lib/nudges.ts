/** One-tap messages. The keys are saved with each nudge, so that the same one goes out once a day. */
export const personNudges = {
  cheer: 'You’ve got this!',
  move: 'Time to move!',
  race: 'Catch me if you can!',
  nice: 'Nice work!',
  join: 'Want to work out together?',
  help: 'Need a hand?',
} as const

export const familyNudges = {
  who: 'Who’s working out today?',
  proud: 'Great work, everyone!',
  finish: 'Let’s finish the week strong!',
} as const

export const FAMILY = 'family'
