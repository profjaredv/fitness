import Link from 'next/link'
import {
  editPlannedAction, excusePlannedAction, explainPlannedAction, movePlannedAction, removePlannedAction, undoPlannedAction,
} from '@/app/(app)/actions'
import { addDays, dayName, shortDate, weekDates, weekStartOf } from '@/lib/time'
import { excuseReasons } from '@/server/plans'
import type { DayState, Planned } from '@/server/weeks'
import { ActionForm } from './action-form'
import { DayMark } from './icons'
import { Field, input, secondary } from './ui'

function summary(p: Planned, today: string, reported: boolean): { state: DayState; text: string } {
  if (reported) return { state: 'reported', text: 'Self-reported. Ask someone in the family to confirm it on the Board.' }
  if (p.status === 'done') return { state: 'done', text: 'Done' }
  if (p.status === 'excused') return { state: 'excused', text: `Excused: ${excuseReasons[p.reason as keyof typeof excuseReasons]}` }
  if (p.status === 'moved') return { state: 'missed', text: 'Moved to the next week' }
  if (p.status === 'missed') return { state: 'missed', text: `Missed: ${p.note}` }
  return p.date < today ? { state: 'missed', text: 'Missed. Move, excuse, or explain it.' } : { state: 'planned', text: 'Planned' }
}

/** One planned session. Opening it shows only the changes that the rules allow right now. */
export function PlannedRow({ planned: p, today, isOpen, passes, reported }: { planned: Planned; today: string; isOpen: boolean; passes: number; reported: boolean }) {
  const { state, text } = summary(p, today, reported)
  const start = weekStartOf(p.date)
  const notStarted = today < start
  const unfinished = isOpen && (p.status === 'planned' || p.status === 'missed')
  const canUndo = isOpen && (p.status === 'excused' || p.status === 'missed')
  const canRemove = p.date >= today && !p.sessionId && p.status !== 'moved'
  const hasActions = unfinished || canUndo || canRemove || p.sessionId
  const moveDays = [...weekDates(start), ...weekDates(addDays(start, 7))].filter(d => d >= today && d !== p.date)

  const heading = (
    <span className="flex items-start gap-2 py-2">
      <span className={`mt-0.5 grid size-6 shrink-0 place-items-center rounded-full ${state === 'done' ? 'bg-person text-on-person' : 'border-2 border-person text-person'}`}>
        <DayMark state={state} className="size-4" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-bold break-words">
          {p.title}
          {p.targetMinutes ? <span className="font-medium text-muted">, {p.targetMinutes}&nbsp;min</span> : null}
        </span>
        <span className="block text-muted break-words">{text}</span>
      </span>
      {hasActions && <span aria-hidden="true" className="mt-1 transition-transform group-open:rotate-180">⌄</span>}
    </span>
  )
  if (!hasActions) return heading

  const id = <input type="hidden" name="id" value={p.id} />
  return (
    <details className="group">
      <summary className="cursor-pointer list-none rounded-lg [&::-webkit-details-marker]:hidden">{heading}</summary>
      <div className="space-y-5 pb-4">
        {p.sessionId && (
          <Link href={`/workouts/${p.sessionId}`} className={secondary}>
            Open the workout
          </Link>
        )}
        {unfinished && notStarted && (
          <>
            <ActionForm action={editPlannedAction} className="space-y-3">
              {id}
              <Field label="Name">
                <input className={input} name="title" required maxLength={60} defaultValue={p.title} />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Day">
                  <select className={input} name="date" defaultValue={p.date}>
                    {weekDates(start).map(d => <option key={d} value={d}>{dayName(d)}</option>)}
                  </select>
                </Field>
                <Field label="Minutes">
                  <input className={input} name="minutes" type="number" inputMode="numeric" min={1} max={600} defaultValue={p.targetMinutes ?? ''} />
                </Field>
              </div>
              <button className={secondary}>Save changes</button>
            </ActionForm>
          </>
        )}
        {unfinished && !notStarted && (
          <ActionForm action={movePlannedAction} className="space-y-3">
            {id}
            <Field label="Move to">
              <select className={input} name="date">
                {moveDays.map(d => (
                  <option key={d} value={d}>
                    {dayName(d)}, {shortDate(d)}
                    {weekStartOf(d) !== start && ' (next week)'}
                  </option>
                ))}
              </select>
            </Field>
            <button className={secondary}>Move</button>
          </ActionForm>
        )}
        {unfinished && (
          <ActionForm action={excusePlannedAction} className="space-y-3">
            {id}
            <Field label="Excuse it">
              <select className={input} name="reason">
                <option value="illness">Illness</option>
                <option value="injury">Injury</option>
                <option value="travel" disabled={passes === 0}>Travel, uses a pass</option>
                <option value="conflict" disabled={passes === 0}>Other conflict, uses a pass</option>
              </select>
              <span className="mt-1 block text-muted">
                {passes} of 2 passes left this month. Your family sees only “Excused.”
              </span>
            </Field>
            <button className={secondary}>Excuse</button>
          </ActionForm>
        )}
        {unfinished && p.date < today && (
          <ActionForm action={explainPlannedAction} className="space-y-3">
            {id}
            <Field label="Explain it">
              <input className={input} name="note" required maxLength={300} defaultValue={p.note ?? ''} />
              <span className="mt-1 block text-muted">Only you can read this.</span>
            </Field>
            <button className={secondary}>Save explanation</button>
          </ActionForm>
        )}
        {canUndo && (
          <ActionForm action={undoPlannedAction}>
            {id}
            <button className={secondary}>{p.status === 'excused' ? 'Undo the excuse' : 'Remove the explanation'}</button>
          </ActionForm>
        )}
        {canRemove && (
          <ActionForm action={removePlannedAction} confirm={`Remove ${p.title} from your plan?`}>
            {id}
            <button className={secondary}>Remove from plan</button>
          </ActionForm>
        )}
      </div>
    </details>
  )
}
