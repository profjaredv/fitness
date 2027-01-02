'use client'

import { useState } from 'react'
import { setGoalAction } from '@/app/(app)/actions'
import { type AgeRange, ageRanges, GOAL, type GoalLevel, goalLevels, suggestGoal } from '@/lib/goals'
import { ActionForm } from './action-form'
import { Card, chip, Field, input, primary } from './ui'

export function GoalForm(defaults: {
  first: boolean
  level: GoalLevel | null
  minutes: number | null
  ageRange: AgeRange | null
  purpose: string
  sharePurpose: boolean
}) {
  const [level, setLevel] = useState(defaults.level)
  const [age, setAge] = useState(defaults.ageRange)
  const [minutes, setMinutes] = useState(defaults.minutes === null ? '' : String(defaults.minutes))
  const suggest = (l: GoalLevel | null, a: AgeRange | null) => l && setMinutes(String(suggestGoal(l, a)))

  return (
    <ActionForm action={setGoalAction} done="Saved." className="space-y-4">
      <Card title="Your level">
        <fieldset>
          <legend className="sr-only">Activity level</legend>
          <div className="grid gap-2">
            {(Object.entries(goalLevels) as [GoalLevel, string][]).map(([value, label]) => (
              <label key={value} className={`${chip} grid-cols-[1fr_auto] justify-items-start gap-3 px-4! text-left`}>
                <input
                  type="radio" name="level" value={value} required checked={level === value} className="sr-only"
                  onChange={() => (setLevel(value), suggest(value, age))}
                />
                <span>{label}</span>
                <span className="tabular-nums">{suggestGoal(value, age)} min</span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="mt-4 grid grid-cols-2 items-end gap-3">
          <Field label="Minutes a week">
            <input
              className={input} name="minutes" type="number" inputMode="numeric" min={GOAL.min} max={GOAL.max} required
              value={minutes} onChange={e => setMinutes(e.target.value)}
            />
          </Field>
          <Field label="Age, optional">
            <select
              className={input} name="ageRange" value={age ?? ''}
              onChange={e => {
                const value = (e.target.value || null) as AgeRange | null
                setAge(value)
                suggest(level, value)
              }}
            >
              <option value="">Not set</option>
              {Object.entries(ageRanges).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </Field>
        </div>
        <p className="mt-3 text-muted">
          Only you see your age. It changes the suggestion and never your score. Your family sees your minutes goal.
        </p>
      </Card>
      <Card title="What is it for?">
        <Field label="Your goal, optional">
          <input className={input} name="purpose" maxLength={80} placeholder="Run a half marathon in May" defaultValue={defaults.purpose} />
        </Field>
        <label className="mt-3 flex min-h-12 items-center gap-3 font-semibold">
          <input type="checkbox" name="sharePurpose" defaultChecked={defaults.sharePurpose} className="size-6 shrink-0 accent-ink" />
          Show this to my family
        </label>
      </Card>
      <p>
        {defaults.first
          ? 'Your first goal counts right away and for your earlier weeks. Later changes start the next Monday.'
          : 'A new minutes goal starts next Monday.'}
      </p>
      <button className={primary}>Save goal</button>
    </ActionForm>
  )
}
