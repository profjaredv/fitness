import { week, type DayState } from '@/lib/sample'
import type { Look } from '@/lib/look'
import { DayMark } from './icons'

const letters = ['M', 'T', 'W', 'T', 'F', 'S', 'S']
const names = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

const fill: Record<DayState, string> = {
  done: 'bg-person text-on-person',
  planned: 'text-person',
  missed: 'text-person',
  excused: 'hatch text-person',
  rest: 'text-muted',
}

/** The signature element: Monday to Sunday, the same on every screen. */
export function WeekStrip({ days, look }: { days: DayState[]; look: Look }) {
  const label = days
    .map((state, i) => `${names[i]}${i === week.today ? ' (today)' : ''}: ${state}`)
    .join(', ')

  return (
    <span role="img" aria-label={label} className="block">
      {look === 'lanes' ? <Lane days={days} /> : <Squares days={days} />}
    </span>
  )
}

function Lane({ days }: { days: DayState[] }) {
  return (
    <span className="grid grid-cols-7">
      {days.map((state, i) => (
        <span key={i}>
          <span
            className={`grid h-9 place-items-center border-y-2 border-person ${fill[state]} ${
              i === 0 ? 'border-l-2' : ''
            } ${i === 6 ? 'border-r-2' : ''} ${
              state === 'done' && days[i + 1] === 'done' ? 'shadow-[inset_-2px_0_0_var(--surface)]' : ''
            }`}
          >
            <DayMark state={state} />
          </span>
          <DayLetter i={i} className="mt-1" />
        </span>
      ))}
    </span>
  )
}

function Squares({ days }: { days: DayState[] }) {
  return (
    <span className="grid grid-cols-7 gap-1.5">
      {days.map((state, i) => (
        <span key={i}>
          <DayLetter i={i} className="mb-1" />
          <span
            className={`flex aspect-[4/5] max-h-20 w-full flex-col items-center justify-between rounded-lg py-1 ${
              state === 'rest' ? 'bg-quiet' : state === 'done' ? '' : 'border-2 border-person'
            } ${state === 'missed' ? 'border-dashed' : ''} ${fill[state]}`}
          >
            <span className="text-[0.8125rem] leading-none font-semibold">{week.dates[i]}</span>
            <DayMark state={state} className="size-5" />
          </span>
        </span>
      ))}
    </span>
  )
}

function DayLetter({ i, className }: { i: number; className: string }) {
  const today = i === week.today
  return (
    <span
      className={`mx-auto block w-6 text-center text-[0.8125rem] leading-5 ${
        today ? 'rounded-sm bg-ink font-bold text-ground' : 'font-medium text-muted'
      } ${className}`}
    >
      {letters[i]}
    </span>
  )
}

export function StripKey() {
  const items: DayState[] = ['done', 'planned', 'missed', 'excused', 'rest']
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
      {items.map(state => (
        <li key={state} className="flex items-center gap-1 capitalize">
          <DayMark state={state} className="size-4" />
          {state}
        </li>
      ))}
    </ul>
  )
}
