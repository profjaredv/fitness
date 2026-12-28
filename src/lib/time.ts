// Calendar dates are 'YYYY-MM-DD' strings in Pacific time. Weeks run Monday through Sunday.

export const ZONE = 'America/Los_Angeles'
export type DateString = string

const parts = new Intl.DateTimeFormat('en-CA', {
  timeZone: ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
})

function wallClock(at: Date) {
  const p = Object.fromEntries(parts.formatToParts(at).map(x => [x.type, x.value]))
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}:${p.second}` }
}

export const pacificDate = (at: Date): DateString => wallClock(at).date

/** The value a datetime-local field expects. */
export function pacificInput(at: Date) {
  const { date, time } = wallClock(at)
  return `${date}T${time.slice(0, 5)}`
}

/** The UTC moment when Pacific clocks show this date and time. */
export function pacificInstant(date: DateString, time = '00:00'): Date {
  const wanted = Date.parse(`${date}T${time}:00Z`)
  let guess = wanted
  // The offset can differ between the guess and the answer near a clock change, so correct twice.
  for (let i = 0; i < 2; i++) {
    const shown = wallClock(new Date(guess))
    guess += wanted - Date.parse(`${shown.date}T${shown.time}Z`)
  }
  return new Date(guess)
}

export function addDays(date: DateString, days: number): DateString {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

/** 0 is Monday and 6 is Sunday. */
export const weekday = (date: DateString) => (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7

export const weekStartOf = (date: DateString): DateString => addDays(date, -weekday(date))

export const weekDates = (weekStart: DateString) => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i))

export const weeksBetween = (from: DateString, to: DateString) =>
  Math.round((Date.parse(weekStartOf(to)) - Date.parse(weekStartOf(from))) / (7 * 86_400_000))

/** A week must be confirmed by 9 p.m. on the Sunday before it starts. */
export const confirmDeadline = (weekStart: DateString) => pacificInstant(addDays(weekStart, -1), '21:00')

/** Scores lock at noon on the Monday after the week ends. */
export const lockTime = (weekStart: DateString) => pacificInstant(addDays(weekStart, 7), '12:00')

export const isDate = (value: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  !Number.isNaN(Date.parse(value)) &&
  new Date(value).toISOString().slice(0, 10) === value

const format = (date: DateString, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', ...options }).format(new Date(`${date}T00:00:00Z`))

export const dayName = (date: DateString) => format(date, { weekday: 'long' })
export const shortDate = (date: DateString) => format(date, { month: 'short', day: 'numeric' })
export const longDate = (date: DateString) => format(date, { weekday: 'long', month: 'long', day: 'numeric' })
/** Such as "2:05 AM". */
export const pacificTime = (at: Date) =>
  new Intl.DateTimeFormat('en-US', { timeZone: ZONE, hour: 'numeric', minute: '2-digit' }).format(at)
export const weekLabel = (weekStart: DateString) => `${shortDate(weekStart)} to ${shortDate(addDays(weekStart, 6))}`
