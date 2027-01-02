'use client'

import { useEffect, useRef } from 'react'
import { formatPounds } from '@/lib/pounds'
import { formatMiles } from '@/lib/stats'
import type { BoardMember } from '@/server/weeks'
import { Avatar } from './avatar'
import { Awards } from './awards'
import { Breakdown } from './breakdown'
import { StatusLabel } from './icons'
import { StripKey, WeekStrip } from './week-strip'

const count = (m: BoardMember) => {
  if (m.status === 'Paused') return 'All excused'
  return m.planned === 0 ? 'Nothing planned' : `${m.done} of ${m.planned} done`
}

/** Everything about one person's week. It slides up on a phone and opens in the middle of a larger screen. */
export function PersonPanel({ member: m, viewerId, week, onClose }: {
  member: BoardMember
  viewerId: string
  week: { dates: string[]; today: string }
  onClose: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal()
  }, [])

  return (
    <dialog
      ref={dialog}
      aria-label={m.name}
      // React also reports the closing of the score help, which opens on top of this panel.
      onClose={event => event.target === event.currentTarget && onClose()}
      // A tap beside the panel lands on the dialog itself.
      onClick={event => event.target === event.currentTarget && dialog.current?.close()}
      style={{ '--person': `var(--${m.color})`, '--person-solid': `var(--${m.color}-solid)` } as React.CSSProperties}
      className="sheet mx-auto mt-auto mb-0 max-h-[92dvh] w-full max-w-xl overflow-y-auto overscroll-contain rounded-t-2xl bg-surface text-ink backdrop:bg-black/60 md:my-auto md:rounded-2xl"
    >
      <header className="relative bg-person-solid px-4 pt-5 pb-4 text-on-solid">
        <button
          type="button"
          onClick={() => dialog.current?.close()}
          aria-label="Close"
          className="absolute top-3 right-3 grid size-12 place-items-center rounded-full bg-black/10 text-2xl font-bold hover:bg-black/20"
        >
          <span aria-hidden="true">✕</span>
        </button>
        <div className="flex items-center gap-4 pr-14">
          <Avatar name={m.name} color={m.color} size="lg" className="ring-2 ring-black/80" />
          <div className="min-w-0">
            <h2 className="font-display text-5xl leading-none break-words uppercase">{m.name}</h2>
            <p className="mt-1 font-bold">
              Level {m.level}, {m.rank ? `rank ${m.rank}` : 'not ranked'}
              {m.gained ? `, ${m.gained > 0 ? 'up' : 'down'} ${Math.abs(m.gained)}` : ''}
              {m.reopened && ', reopened by the admin'}
            </p>
          </div>
        </div>
        <p className="mt-5 font-display text-8xl leading-[0.8] tabular-nums">
          {m.total ?? '–'} <span className="text-2xl">{m.total === null ? 'No score yet' : 'of 100 points'}</span>
        </p>
      </header>
      <div className="p-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
        <WeekStrip days={m.days} dates={week.dates} today={week.today} />
        <div className="mt-3"><StripKey /></div>
        {m.purpose && <p className="mt-4 text-lg"><b>Goal:</b> {m.purpose}</p>}
        <Awards member={m} />
        <div className="mt-4 flex items-start justify-between gap-4">
          <div className="min-w-0">
            {m.plans.map(p => (
              <p key={p.name}><b>{p.name},</b> <span className="whitespace-nowrap text-muted">week {p.week} of {p.weeks}</span></p>
            ))}
            <p className="text-muted">
              {count(m)}
              {m.pounds ? `, ${formatPounds(m.pounds)}\u00a0lb lifted` : ''}
              {m.miles ? `, ${formatMiles(m.miles)}\u00a0mi run` : ''}
            </p>
          </div>
          {m.status && <span className="shrink-0 rounded-full bg-quiet px-3 py-1.5 text-sm"><StatusLabel status={m.status} /></span>}
        </div>
        <div className="mt-4"><Breakdown member={m} viewerId={viewerId} /></div>
      </div>
    </dialog>
  )
}
