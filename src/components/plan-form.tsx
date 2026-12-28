'use client'

import { useState } from 'react'
import { createPlanAction } from '@/app/(app)/actions'
import { ActionForm } from './action-form'
import { Card, chip, Field, input, kinds, primary } from './ui'

const weekdays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

export function PlanForm({ today }: { today: string }) {
  const [days, setDays] = useState<number[]>([])
  const toggle = (day: number) =>
    setDays(d => (d.includes(day) ? d.filter(x => x !== day) : [...d, day].sort((a, b) => a - b)))

  return (
    <ActionForm action={createPlanAction} className="space-y-4">
      <Card>
        <div className="space-y-4">
          <Field label="Plan name">
            <input className={input} name="name" required maxLength={60} placeholder="Half Marathon" />
          </Field>
          <fieldset>
            <legend className="mb-1 font-semibold">Type</legend>
            <div className="grid grid-cols-3 gap-2">
              {kinds.map(([value, label]) => (
                <label key={value} className={chip}>
                  <input type="radio" name="kind" value={value} defaultChecked={value === 'run'} className="sr-only" />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="grid grid-cols-[minmax(0,3fr)_minmax(0,2fr)] gap-3">
            <Field label="Start date">
              <input className={input} name="startDate" type="date" required defaultValue={today} />
            </Field>
            <Field label="Weeks">
              <input className={input} name="weeks" type="number" inputMode="numeric" min={1} max={52} required defaultValue={8} />
            </Field>
          </div>
          <p className="text-muted">Already partway through? Enter the date you really started.</p>
        </div>
      </Card>

      <Card title="A typical week">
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
        {days.map(day => (
          <div key={day} className="mt-4 grid grid-cols-[minmax(0,1fr)_6rem] gap-3">
            <Field label={weekdays[day - 1]!}>
              <input className={input} name={`title-${day}`} maxLength={60} placeholder="Easy run" />
            </Field>
            <Field label="Minutes">
              <input
                className={input}
                name={`minutes-${day}`}
                type="number"
                inputMode="numeric"
                min={1}
                max={600}
                aria-label={`${weekdays[day - 1]} minutes`}
              />
            </Field>
          </div>
        ))}
        {days.length > 0 && <p className="mt-3 text-muted">Names and minutes are optional. You can edit single weeks later.</p>}
      </Card>
      <button className={primary}>Create plan</button>
    </ActionForm>
  )
}
