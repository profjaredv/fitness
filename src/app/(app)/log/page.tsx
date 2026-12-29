import type { Metadata } from 'next'
import { logWorkoutAction } from '../actions'
import { RouteLines } from '@/components/route-lines'
import { WorkoutForm } from '@/components/workout-form'
import { pacificDate, pacificInput, weekStartOf } from '@/lib/time'
import { requireMember } from '@/server/viewer'
import { getOwnWeek } from '@/server/weeks'
import { getRecentWorkouts } from '@/server/workouts'

export const metadata: Metadata = { title: 'Log' }

export default async function LogPage({ searchParams }: { searchParams: Promise<{ planned?: string }> }) {
  const member = await requireMember()
  const now = new Date()
  const { planned: plannedId } = await searchParams
  const [[last], week] = await Promise.all([
    getRecentWorkouts(member.id, 1),
    getOwnWeek(member.id, weekStartOf(pacificDate(now)), now),
  ])
  const planned = week.planned.find(p => p.id === plannedId)

  return (
    <div className="masthead flex min-h-[calc(100dvh-var(--bottom-nav)-2.5rem)] flex-col justify-end pt-[calc(env(safe-area-inset-top)+4rem)] md:justify-start md:px-6 md:pt-8 md:pb-12">
      <RouteLines />
      <div className="sheet relative mx-auto w-full max-w-xl rounded-t-2xl bg-surface p-4 pb-6 text-ink md:rounded-2xl md:p-6">
        <h1 className="mb-4 font-display text-5xl leading-none break-words uppercase">
          {planned ? `Log ${planned.title}` : 'Log a workout'}
        </h1>
        <p className="-mt-2 mb-4 text-sm text-muted">Workouts you type are self-reported until someone in the family confirms them.</p>
        <WorkoutForm
          action={logWorkoutAction}
          plannedId={planned?.id}
          latestStart={pacificInput(now)}
          defaults={{
            kind: planned?.kind ?? last?.kind ?? 'other',
            minutes: planned?.targetMinutes ?? last?.minutes ?? 30,
            rating: null,
            title: planned?.title ?? '',
            pounds: null,
            distance: null,
            note: '',
          }}
        />
      </div>
    </div>
  )
}
