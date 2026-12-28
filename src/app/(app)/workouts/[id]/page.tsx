import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { deleteWorkoutAction, setMatchAction, updateWorkoutAction } from '../../actions'
import { ActionForm } from '@/components/action-form'
import { Card, Field, input, Page, secondary } from '@/components/ui'
import { WorkoutForm } from '@/components/workout-form'
import { dayName, longDate, pacificDate, weekStartOf } from '@/lib/time'
import { requireMember } from '@/server/viewer'
import { getOwnWeek } from '@/server/weeks'
import { getWorkout } from '@/server/workouts'

export const metadata: Metadata = { title: 'Workout' }

export default async function WorkoutPage({ params }: { params: Promise<{ id: string }> }) {
  const member = await requireMember()
  const { id } = await params
  const found = /^[0-9a-f-]{36}$/.test(id) ? await getWorkout(member.id, id) : null
  if (!found) notFound()
  const { workout, match, open } = found
  const date = pacificDate(workout.startedAt)
  const { isOpen } = await getOwnWeek(member.id, weekStartOf(date), new Date())
  const note = (workout.details as { note?: string } | null)?.note ?? ''

  if (!isOpen) {
    return (
      <Page title={workout.title} intro={longDate(date)}>
        <Card>
          <p>
            {workout.minutes} minutes{workout.rating !== null && `, effort ${workout.rating}`}
            {workout.distance !== null && `, ${workout.distance} miles`}
          </p>
          {note && <p className="mt-2">{note}</p>}
          <p className="mt-3 text-muted">This week is closed, so the workout can no longer change.</p>
        </Card>
      </Page>
    )
  }

  const options = match ? [match, ...open] : open
  return (
    <Page title={workout.title} intro={longDate(date)}>
      <Card title="Counts toward">
        <ActionForm action={setMatchAction} done="Saved." className="space-y-3">
          <input type="hidden" name="id" value={id} />
          <Field label="Planned session">
            <select key={match?.id} className={input} name="plannedId" defaultValue={match?.id ?? ''}>
              <option value="">None, it is an extra session</option>
              {options.map(p => (
                <option key={p.id} value={p.id}>
                  {dayName(p.date)}: {p.title}
                </option>
              ))}
            </select>
          </Field>
          <button className={secondary}>Change</button>
        </ActionForm>
      </Card>
      <Card title="Details">
        <WorkoutForm
          action={updateWorkoutAction}
          id={id}
          defaults={{
            kind: workout.kind, minutes: workout.minutes, rating: workout.rating,
            title: workout.title, distance: workout.distance, note,
          }}
        />
      </Card>
      <ActionForm action={deleteWorkoutAction} confirm="Delete this workout?">
        <input type="hidden" name="id" value={id} />
        <button className={secondary}>Delete workout</button>
      </ActionForm>
    </Page>
  )
}
