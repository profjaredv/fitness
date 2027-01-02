'use client'

import { useRef, useState } from 'react'
import type { ActionResult } from '@/app/(app)/actions'
import type { Kind } from '@/lib/matching'
import { ActionForm } from './action-form'
import { KindIcon } from './icons'
import { chip, Field, input, kinds, primary } from './ui'

export type WorkoutDefaults = {
  kind: Kind
  minutes: number
  rating: number | null
  title: string
  distance: number | null
  pounds: number | null
  note: string
}

/** Green for easy through red for all out. */
const heat = (n: number) => `color-mix(in oklab, #ff5a4d ${(n - 1) * 11}%, #4fd886)`

const effort: Record<number, string> = {
  1: 'Very easy', 2: 'Easy', 3: 'Easy to moderate', 4: 'Moderate', 5: 'Moderate to hard',
  6: 'Hard', 7: 'Hard to very hard', 8: 'Very hard', 9: 'Nearly all out', 10: 'All out',
}

export function WorkoutForm({
  action, defaults, id, plannedId, latestStart, synced = false,
}: {
  action: (form: FormData) => Promise<ActionResult>
  defaults: WorkoutDefaults
  /** Set when changing a saved workout. */
  id?: string
  plannedId?: string
  /** Set for a new log, to offer a different start time. */
  latestStart?: string
  /** The type, minutes, and name came from Tonal and cannot change here. */
  synced?: boolean
}) {
  const [minutes, setMinutes] = useState(String(defaults.minutes))
  const [rating, setRating] = useState(defaults.rating)
  // One ID per log, made on this device, so that sending it again cannot save it twice.
  const logId = useRef<string>(null)
  const step = (by: number) => setMinutes(m => String(Math.min(600, Math.max(5, (Number(m) || 0) + by))))

  return (
    <ActionForm
      action={action}
      className="space-y-5"
      prepare={form => {
        if (!id) form.set('logId', (logId.current ??= crypto.randomUUID()))
      }}
    >
      {id && <input type="hidden" name="id" value={id} />}
      {plannedId && <input type="hidden" name="plannedId" value={plannedId} />}

      {synced && (
        <>
          <input type="hidden" name="kind" value={defaults.kind} />
          <input type="hidden" name="minutes" value={defaults.minutes} />
          <input type="hidden" name="title" value={defaults.title} />
        </>
      )}

      {!synced && <fieldset>
        <legend className="mb-1 font-semibold">Type</legend>
        <div className="grid grid-cols-4 gap-2">
          {kinds.map(([value, label]) => (
            <label key={value} className={`${chip} px-1! py-1.5 leading-tight`}>
              <input type="radio" name="kind" value={value} defaultChecked={defaults.kind === value} className="sr-only" />
              <span aria-hidden="true"><KindIcon kind={value} /></span>
              <span>{label}</span>
            </label>
          ))}
        </div>
      </fieldset>}

      {!synced && <div>
        <label htmlFor="minutes" className="mb-1 block font-semibold">
          Minutes
        </label>
        <div className="grid grid-cols-[3.5rem_minmax(0,1fr)_3.5rem] gap-2">
          <button type="button" className={`${chip} text-2xl`} onClick={() => step(-5)} aria-label="5 minutes less">
            −
          </button>
          <input
            id="minutes"
            name="minutes"
            type="number"
            inputMode="numeric"
            min={1}
            max={600}
            required
            value={minutes}
            onChange={e => setMinutes(e.target.value)}
            className={`${input} text-center font-display text-4xl!`}
          />
          <button type="button" className={`${chip} text-2xl`} onClick={() => step(5)} aria-label="5 minutes more">
            +
          </button>
        </div>
      </div>}

      <fieldset>
        <legend className="mb-1 font-bold">How hard was it?</legend>
        <div className="mb-2 flex h-14 items-end gap-3">
          <p aria-live="polite" className="w-28 shrink-0 self-center leading-tight font-semibold">{rating ? effort[rating] : 'Choose 1 to 10'}</p>
          <span aria-hidden="true" className="flex h-full flex-1 items-end gap-1">
            {Object.keys(effort).map(n => (
              <span
                key={n}
                className={`flex-1 rounded-sm transition-colors ${rating && Number(n) <= rating ? '' : 'bg-quiet'}`}
                style={{ height: `${Number(n) * 10}%`, background: rating && Number(n) <= rating ? heat(Number(n)) : undefined }}
              />
            ))}
          </span>
        </div>
        <div className="grid grid-cols-5 gap-2">
          {Object.entries(effort).map(([n, label]) => (
            <label
              key={n}
              className={`${chip} text-xl ${rating === Number(n) ? 'border-transparent! bg-(--heat)! text-on-solid!' : ''}`}
              style={{ '--heat': heat(Number(n)) } as React.CSSProperties}
            >
              <input
                type="radio"
                name="rating"
                value={n}
                required
                checked={rating === Number(n)}
                onChange={() => setRating(Number(n))}
                className="sr-only"
                aria-label={`${n}, ${label}`}
              />
              {n}
            </label>
          ))}
        </div>
      </fieldset>

      <button className={`${primary} ${id ? '' : 'sticky bottom-[calc(var(--bottom-nav)+2.25rem)] z-10 desk:static'}`}>{id ? 'Save changes' : 'Save workout'}</button>

      <details open={Boolean(id)}>
        <summary className="flex min-h-12 cursor-pointer items-center font-semibold underline">
          {synced ? 'Distance and note' : 'Name, distance, and more'}
        </summary>
        <div className="space-y-4 pt-2">
          {!synced && (
            <Field label="Name">
              <input className={input} name="title" maxLength={60} defaultValue={defaults.title} />
            </Field>
          )}
          <Field label="Distance in miles">
            <input
              className={input}
              name="distance"
              type="number"
              inputMode="decimal"
              step="any"
              min={0}
              defaultValue={defaults.distance ?? ''}
            />
          </Field>
          {!synced && (
            <Field label="Pounds lifted, for the family total">
              <input
                className={input}
                name="pounds"
                type="number"
                inputMode="numeric"
                min={1}
                max={200000}
                defaultValue={defaults.pounds ?? ''}
              />
            </Field>
          )}
          {latestStart && (
            <Field label="Start time, Pacific">
              <input className={input} name="startedAt" type="datetime-local" max={latestStart} />
              <span className="mt-1 block text-muted">Leave this empty if you just finished.</span>
            </Field>
          )}
          <Field label="Note">
            <textarea className={`${input} py-2`} name="note" rows={2} maxLength={500} defaultValue={defaults.note} />
          </Field>
        </div>
      </details>
    </ActionForm>
  )
}
