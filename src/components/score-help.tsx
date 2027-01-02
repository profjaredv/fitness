'use client'

import { useEffect, useRef, useState } from 'react'
import { GOAL } from '@/lib/goals'
import { EXAMPLE, HABIT_POINTS, PART_POINTS } from '@/lib/scoring'

const show = (points: number) => Number(points.toFixed(1))

const parts = [
  {
    key: 'consistency', label: 'Kept the plan', color: 'var(--p1-solid)',
    how: 'Sessions done out of sessions planned. Excused ones do not count against you.',
    example: `${EXAMPLE.facts.done} of ${EXAMPLE.facts.planned} sessions`,
  },
  {
    key: 'goal', label: 'Reached the goal', color: 'var(--p3-solid)',
    how: `Active minutes out of your own weekly goal. Extra workouts count, and walks count if you planned them. Without a goal of your own, it is ${GOAL.default} minutes.`,
    example: `${EXAMPLE.facts.minutes} of ${EXAMPLE.facts.goal} minutes`,
  },
  {
    key: 'effort', label: 'Effort', color: 'var(--accent)',
    how: 'Rate each workout from 1 to 10. In your first weeks, rated minutes count toward your goal. After that, minutes times effort is compared with your own usual week.',
    example: 'every workout rated, first weeks',
  },
  {
    key: 'accountability', label: 'Accountability', color: 'var(--p4-solid)',
    how: `${HABIT_POINTS.confirm} for confirming your week by 9 p.m. the Sunday before, ${HABIT_POINTS.explain} for leaving no missed session unexplained, and ${HABIT_POINTS.checkIn} for the weekly check-in.`,
    example: 'all three done',
  },
] as const

/** A question mark that explains the score. */
export function ScoreHelp({ className = '' }: { className?: string }) {
  const [open, setOpen] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (open && !dialog.current?.open) dialog.current?.showModal()
  }, [open])
  return (
    <>
      <button
        type="button"
        aria-label="How scores work"
        onClick={() => setOpen(true)}
        className={`press grid size-12 shrink-0 place-items-center ${className}`}
      >
        <span aria-hidden="true" className="grid size-8 place-items-center rounded-full border-2 border-current text-lg leading-none font-bold">?</span>
      </button>
      {open && <dialog
        ref={dialog}
        onClose={() => setOpen(false)}
        aria-label="How scores work"
        // A tap beside the sheet lands on the dialog itself.
        onClick={event => event.target === event.currentTarget && dialog.current?.close()}
        className="sheet mx-auto mt-auto mb-0 max-h-[92dvh] w-full max-w-xl overflow-y-auto overscroll-contain rounded-t-2xl bg-surface text-left font-body text-base text-ink not-italic backdrop:bg-black/60 md:my-auto md:rounded-2xl"
      >
        <div className="p-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
          <div className="flex items-start justify-between gap-3">
            <h2 className="font-display text-4xl leading-none uppercase">How scores work</h2>
            <button
              type="button" aria-label="Close" onClick={() => dialog.current?.close()}
              className="-mt-1 grid size-12 shrink-0 place-items-center rounded-full bg-quiet text-2xl font-bold"
            >
              <span aria-hidden="true">✕</span>
            </button>
          </div>
          <p className="mt-2">You race against your own plan and your own goal. A full week is 100 points.</p>
          <div aria-hidden="true" className="mt-4 flex h-4 gap-0.5 overflow-hidden rounded-full">
            {parts.map(p => <span key={p.key} style={{ flexGrow: PART_POINTS[p.key], background: p.color }} />)}
          </div>
          <dl className="mt-4 space-y-4">
            {parts.map(p => (
              <div key={p.key} className="border-l-4 pl-3" style={{ borderColor: p.color }}>
                <dt className="flex items-baseline justify-between gap-3 text-lg font-bold">
                  {p.label}<span className="shrink-0 tabular-nums">{PART_POINTS[p.key]} points</span>
                </dt>
                <dd>{p.how}</dd>
              </div>
            ))}
          </dl>
          <h3 className="mt-5 font-display text-2xl">For example</h3>
          <ul className="mt-1 divide-y divide-line">
            {parts.map(p => (
              <li key={p.key} className="flex items-baseline justify-between gap-3 py-2">
                <span>{p.label}<span className="block text-sm text-muted">{p.example}</span></span>
                <b className="tabular-nums">{show(EXAMPLE.score[p.key])}</b>
              </li>
            ))}
            <li className="flex items-baseline justify-between gap-3 py-2 text-lg font-bold">
              Total, rounded<span className="font-display text-4xl tabular-nums">{EXAMPLE.score.total}</span>
            </li>
          </ul>
          <h3 className="mt-5 font-display text-2xl">Good to know</h3>
          <ul className="mt-1 list-disc space-y-1.5 pl-5">
            <li>Going past your goal earns nothing extra, so nobody has to overtrain.</li>
            <li>Pounds, miles, badges, and streaks are for fun and never change a score.</li>
            <li>Scores lock on Monday at noon, so rate your workouts before then.</li>
            <li>If the admin turns on verified-only scoring, a workout you typed in needs someone to confirm it first.</li>
          </ul>
        </div>
      </dialog>}
    </>
  )
}
