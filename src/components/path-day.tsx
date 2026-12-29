import { dayName, shortDate } from '@/lib/time'
import type { DayState } from '@/server/weeks'
import { Avatar } from './avatar'
import { DayMark } from './icons'
import { stateNames } from './week-strip'

/** How far right each stop sits, out of 100, so that the path winds down the week. */
const bends = [20, 62, 80, 48, 20, 56, 80, 50]

const looks: Record<DayState, string> = {
  done: 'bg-person text-on-person',
  reported: 'border-2 border-person bg-surface text-person',
  planned: 'border-2 border-person bg-surface text-person',
  missed: 'border-2 border-dashed border-person bg-surface text-person',
  excused: 'hatch border-2 border-person text-person',
  rest: 'bg-quiet text-muted',
}

/** One stop on the week's path, with that day's sessions beside it. The person stands on today. */
export function PathDay({ index, date, state, today, runner, children }: {
  index: number
  date: string
  state: DayState
  today: boolean
  runner: { name: string; color: string }
  children: React.ReactNode
}) {
  const [from, to] = [bends[index]!, bends[index + 1]!]
  const size = state === 'rest' && !today ? 'size-6' : 'size-11'
  return (
    <li className={`relative flex gap-3 pb-3 ${state === 'rest' ? 'min-h-16' : 'min-h-24'}`}>
      <span className="relative w-24 shrink-0">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" className="absolute top-6 left-0 h-full w-full overflow-visible text-person" opacity=".45">
          <path d={`M${from} 0C${from} 55 ${to} 45 ${to} 100`} fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        </svg>
        <span className="absolute top-0 -translate-x-1/2" style={{ left: `${from}%` }}>
          {today ? (
            <Avatar name={runner.name} color={runner.color} />
          ) : (
            <span className={`grid place-items-center rounded-full ${size} ${looks[state]}`}><DayMark state={state} className={state === 'rest' ? 'size-4' : 'size-6'} /></span>
          )}
        </span>
      </span>
      <div className="min-w-0 flex-1">
        <h2 className="font-display text-2xl leading-tight">
          {dayName(date)}
          {today && ' (today)'} <span className="font-body text-base font-medium not-italic tracking-normal text-muted">{shortDate(date)}</span>
          <span className="sr-only">, {stateNames[state]}</span>
        </h2>
        {state === 'rest' ? <p className="text-muted">Rest day</p> : children}
      </div>
    </li>
  )
}
