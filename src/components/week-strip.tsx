import type { DayState } from '@/server/weeks'
import { DayMark } from './icons'

const letters = ['M', 'T', 'W', 'T', 'F', 'S', 'S']
const names = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

export const stateNames: Record<DayState, string> = {
  done: 'done', reported: 'self-reported', planned: 'planned', missed: 'missed', excused: 'excused', rest: 'rest',
}

const fill: Record<DayState, string> = {
  done: 'bg-person text-on-person',
  reported: 'text-person',
  planned: 'text-person',
  missed: 'text-person',
  excused: 'hatch text-person',
  rest: 'text-muted',
}

/** The signature element: Monday to Sunday, the same on every screen. */
export function WeekStrip({ days, dates, today }: { days: DayState[]; dates: string[]; today: string }) {
  const label = days
    .map((state, i) => `${names[i]}${dates[i] === today ? ' (today)' : ''}: ${stateNames[state]}`)
    .join(', ')

  return (
    <span role="img" aria-label={label} className="block">
      <Squares days={days} dates={dates} today={today} />
    </span>
  )
}

function Squares({ days, dates, today }: { days: DayState[]; dates: string[]; today: string }) {
  return (
    <span className="grid grid-cols-7 gap-1.5">
      {days.map((state, i) => (
        <span key={i}>
          <DayLetter letter={letters[i]!} today={dates[i] === today} />
          <span
            className={`flex aspect-[4/5] max-h-20 w-full flex-col items-center justify-between rounded-xl py-1 ${
              state === 'rest' ? 'bg-quiet' : state === 'done' ? '' : 'border-2 border-person'
            } ${state === 'missed' ? 'border-dashed' : ''} ${fill[state]}`}
          >
            <span className="text-[0.8125rem] leading-none font-semibold">{Number(dates[i]?.slice(8))}</span>
            <DayMark state={state} className="size-5" />
          </span>
        </span>
      ))}
    </span>
  )
}

function DayLetter({ letter, today }: { letter: string; today: boolean }) {
  return (
    <span
      className={`mx-auto mb-1 block w-6 text-center text-[0.8125rem] leading-5 ${
        today ? 'rounded-sm bg-ink font-bold text-ground' : 'font-medium text-muted'
      }`}
    >
      {letter}
    </span>
  )
}

export function StripKey() {
  const items: DayState[] = ['done', 'reported', 'planned', 'missed', 'excused', 'rest']
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
      {items.map(state => (
        <li key={state} className="flex items-center gap-1">
          <DayMark state={state} className="size-4" />
          <span className="inline-block first-letter:uppercase">{stateNames[state]}</span>
        </li>
      ))}
    </ul>
  )
}
