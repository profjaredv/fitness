'use client'

import { useState } from 'react'
import { type ProgramWorkout, workoutsIn } from '@/lib/program'
import type { NewProgram } from '@/server/sync'
import { createPlanAction } from '@/app/(app)/actions'
import { ActionForm } from './action-form'
import { Card, chip, Field, input, kinds, primary } from './ui'

const weekdays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

const weekText = (schedule: ProgramWorkout[], week: number) =>
  workoutsIn(schedule, week).map(w => (w.minutes ? `${w.title} (${w.minutes}\u00a0min)` : w.title)).join(', ')

const list = new Intl.ListFormat('en-US')

export function PlanForm({ today, program, bend = false }: {
  today: string
  program?: NewProgram
  /** Starts with a short daily stretch from the Bend app filled in. */
  bend?: boolean
}) {
  const [days, setDays] = useState<number[]>(bend ? [1, 2, 3, 4, 5, 6, 7] : [])
  const schedule = program?.schedule ?? []
  const weeks = [...new Set(schedule.map(w => w.week))]
  const toggle = (day: number) =>
    setDays(d => (d.includes(day) ? d.filter(x => x !== day) : [...d, day].sort((a, b) => a - b)))

  return (
    <ActionForm action={createPlanAction} className="space-y-4">
      <Card>
        <div className="space-y-4">
          {program && (
            <>
              <input type="hidden" name="programId" value={program.id} />
              <input type="hidden" name="kind" value="tonal" />
              {program.coach && <p>Coach: <b>{program.coach}</b></p>}
              {program.replaces.length > 0 && (
                <p>
                  This replaces {list.format(program.replaces.map(p => p.name))}. This week stays as it is, and the new
                  plan starts on Monday.
                </p>
              )}
            </>
          )}
          <Field label="Plan name">
            <input className={input} name="name" required maxLength={60} placeholder="Half Marathon" defaultValue={program?.name ?? (bend ? 'Bend' : undefined)} />
          </Field>
          {!program && <fieldset>
            <legend className="mb-1 font-semibold">Type</legend>
            <div className="grid grid-cols-4 gap-1 min-[22rem]:gap-2">
              {kinds.map(([value, label]) => (
                <label key={value} className={`${chip} px-0!`}>
                  <input type="radio" name="kind" value={value} defaultChecked={value === (bend ? 'stretch' : 'run')} className="sr-only" />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>}
          <div className="grid grid-cols-[minmax(0,3fr)_minmax(0,2fr)] gap-3">
            <Field label="Start date">
              <input className={input} name="startDate" type="date" required defaultValue={program?.startDate ?? today} />
            </Field>
            <Field label="Weeks">
              <input className={input} name="weeks" type="number" inputMode="numeric" min={1} max={52} required defaultValue={program?.weeks ?? 8} />
            </Field>
          </div>
          <p className="text-muted">
            {program ? 'The start date comes from the program week of your last workout.' : 'Already partway through? Enter the date you really started.'}
          </p>
        </div>
      </Card>

      <Card title="A typical week">
        {program?.perWeek && <p className="mb-3">This program has {program.perWeek} workouts a week.</p>}
        <fieldset>
          <legend className="mb-1 font-semibold">Training days</legend>
          <div className="grid grid-cols-7 gap-1">
            {weekdays.map((name, i) => (
              <label key={name} className={`${chip} px-0`}>
                <input
                  type="checkbox"
                  name="weekday"
                  value={i + 1}
                  aria-label={name}
                  checked={days.includes(i + 1)}
                  onChange={() => toggle(i + 1)}
                  className="sr-only"
                />
                {name[0]}
              </label>
            ))}
          </div>
        </fieldset>
        {schedule.length > 0 && (
          <>
            {days.length > 0 && program?.perWeek && days.length !== program.perWeek && (
              <p className="mt-3 font-semibold">
                {days.length < program.perWeek
                  ? `Choose ${program.perWeek} days to fit every workout. With ${days.length}, the last ones each week are left out.`
                  : 'You chose more days than there are workouts, so the last days stay free.'}
              </p>
            )}
            <details className="mt-3">
              <summary className="flex min-h-12 cursor-pointer items-center font-semibold underline">See every workout</summary>
              <ol className="space-y-2">
                {weeks.map(week => (
                  <li key={week}><b>Week {week}:</b> {weekText(schedule, week)}</li>
                ))}
              </ol>
            </details>
            <p className="mt-2 text-muted">Each day gets the program’s own workout, in order.</p>
          </>
        )}
        {schedule.length === 0 && days.map(day => (
          <div key={day} className="mt-4 grid grid-cols-[minmax(0,1fr)_6rem] gap-3">
            <Field label={weekdays[day - 1]!}>
              <input className={input} name={`title-${day}`} maxLength={60} placeholder={program ? 'Upper body' : bend ? 'Bend' : 'Easy run'} />
            </Field>
            <Field label="Minutes">
              <input
                className={input}
                name={`minutes-${day}`}
                type="number"
                inputMode="numeric"
                min={1}
                max={600}
                defaultValue={bend ? 10 : undefined}
                aria-label={`${weekdays[day - 1]} minutes`}
              />
            </Field>
          </div>
        ))}
        {schedule.length === 0 && days.length > 0 && <p className="mt-3 text-muted">Names and minutes are optional. You can edit single weeks later.</p>}
      </Card>
      <button className={primary}>Create plan</button>
    </ActionForm>
  )
}
