import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { deleteWorkoutAction, setMatchAction, splitCopyAction, updateWorkoutAction } from '../../actions'
import { ActionForm } from '@/components/action-form'
import { Card, Field, input, Page, secondary } from '@/components/ui'
import { WorkoutForm } from '@/components/workout-form'
import { isVerified } from '@/lib/scoring'
import { formatMiles, pace, workoutStats } from '@/lib/stats'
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
  const { workout, copies, match, open } = found
  const date = pacificDate(workout.startedAt)
  const { isOpen } = await getOwnWeek(member.id, weekStartOf(date), new Date())
  const { note = '', volume, program } = workout.details ?? {}
  const synced = workout.source !== 'manual'
  const average = workout.kind === 'run' ? pace(workout) : null
  const facts = [
    `${workout.minutes} minutes`,
    workout.distance !== null && `${formatMiles(workout.distance)} miles`,
    average && `${average} per mile, average pace`,
    volume && `${volume.toLocaleString('en-US')} pounds lifted`,
    program && [program.name, program.week && `week ${program.week}`, program.day && `day ${program.day}`].filter(Boolean).join(', '),
  ].filter(Boolean)
  const sources = { tonal: 'Tonal', import: 'another app, through Tonal', manual: 'your own log', google: 'Google Health' }

  if (!isOpen) {
    return (
      <Page title={workout.title} intro={longDate(date)}>
        <Card>
          <p>
            {[...workoutStats(workout), workout.rating !== null && `effort ${workout.rating}`].filter(Boolean).join(', ')}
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
      {(synced || average) && (
        <Card title={{ tonal: 'From Tonal', google: 'From Google Health', import: 'From another app', manual: 'Your run' }[workout.source]}>
          <ul>{facts.map(f => <li key={String(f)}>{f}</li>)}</ul>
          {workout.source === 'import' && <p className="mt-2 text-muted">Tonal imported this workout.</p>}
        </Card>
      )}
      <Card title={isVerified(workout) ? 'Verified' : 'Self-reported'}>
        <p>
          {workout.verified
            ? 'A device measured this workout.'
            : workout.confirmedBy
              ? 'Someone in the family confirmed this workout. Changing its name, type, minutes, distance, or pounds removes that.'
              : 'No device measured this workout. Anyone else in the family can confirm it from your card on the Board.'}
        </p>
      </Card>
      {copies.map(c => (
        <Card key={c.id} title="Counted once">
          <p>
            {c.title}, {c.minutes} minutes, from {sources[c.source]} looks like the same workout, so it does not count twice.
          </p>
          <div className="mt-3">
            <ActionForm action={splitCopyAction}>
              <input type="hidden" name="id" value={c.id} />
              <button className={secondary}>Count it separately</button>
            </ActionForm>
          </div>
        </Card>
      ))}
      <Card title={synced ? 'Your rating' : 'Details'}>
        <WorkoutForm
          synced={synced}
          action={updateWorkoutAction}
          id={id}
          defaults={{
            kind: workout.kind, minutes: workout.minutes, rating: workout.rating,
            title: workout.title, distance: workout.distance, note, pounds: volume ?? null,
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
