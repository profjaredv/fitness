import Link from 'next/link'
import { isVerified } from '@/lib/scoring'
import { workoutStats } from '@/lib/stats'
import { longDate, pacificDate } from '@/lib/time'
import type { Workout } from '@/server/weeks'
import { Badge } from './badge'
import { KindIcon } from './icons'

const sources = { tonal: 'Tonal', google: 'Google Health', import: 'Another app, through Tonal', manual: 'Logged by hand' }

/** The person's own workouts. Each one opens its page. */
export function WorkoutList({ workouts }: { workouts: Workout[] }) {
  return (
    <ul className="divide-y divide-line">
      {workouts.map(w => {
        const facts = [...workoutStats(w), w.rating !== null && `effort ${w.rating}`].filter(Boolean)
        return (
          <li key={w.id}>
            <Link href={`/workouts/${w.id}`} className="block min-h-12 py-2">
              <b className="flex items-center gap-1.5"><KindIcon kind={w.kind} /><span className="min-w-0 break-words">{w.title}</span></b>
              <span className="block">{facts.join(', ')}</span>
              <span className="block text-muted">{longDate(pacificDate(w.startedAt))}</span>
              <span className="flex flex-wrap gap-x-2 text-sm text-muted">
                {sources[w.source]} {w.source !== 'manual' || isVerified(w) ? <Badge verified={isVerified(w)} /> : null}
              </span>
            </Link>
          </li>
        )
      })}
    </ul>
  )
}
