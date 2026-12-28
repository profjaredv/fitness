'use client'

import { useState } from 'react'
import { activity, members, type BoardMember } from '@/lib/sample'
import type { Look } from '@/lib/look'
import { Breakdown } from './breakdown'
import { StatusLabel } from './icons'
import { StripKey, WeekStrip } from './week-strip'

type CardProps = { member: BoardMember; open: boolean; onSelect: () => void }

const personStyle = (m: BoardMember) => ({ '--person': `var(--p${m.color})` }) as React.CSSProperties

export function Board({ look }: { look: Look }) {
  const [selected, setSelected] = useState<string | null>(null)
  const shown = members.find(m => m.id === selected) ?? members[0]!
  const Card = look === 'lanes' ? LaneCard : CalendarCard

  function select(id: string) {
    // The desktop side panel always shows someone, so a second click does not close it.
    const desktop = window.matchMedia('(min-width: 75rem)').matches
    setSelected(current => (current === id && !desktop ? null : id))
  }

  return (
    <div className="desk:grid desk:grid-cols-[minmax(0,1fr)_19rem] desk:items-start desk:gap-8 wide:grid-cols-[minmax(0,1fr)_19rem_15rem]">
      <div>
        <ol
          className={
            look === 'lanes'
              ? 'border-t-2 border-line md:grid md:grid-cols-2 md:gap-x-8 desk:block'
              : 'grid items-start gap-3 md:grid-cols-2 desk:grid-cols-1 wide:gap-4'
          }
        >
          {members.map(m => (
            <Card key={m.id} member={m} open={selected === m.id} onSelect={() => select(m.id)} />
          ))}
        </ol>
        <div className="mt-5">
          <StripKey />
        </div>
      </div>

      <aside
        aria-label="Selected person"
        className={`sticky top-8 hidden desk:block ${look === 'lanes' ? 'border-t-2 border-line pt-4' : 'rounded-[var(--round)] bg-surface p-5'}`}
      >
        <div className="mb-3 flex items-baseline justify-between gap-3">
          <h2 className="font-display text-3xl leading-none font-extrabold">{shown.name}</h2>
          <StatusLabel status={shown.status} />
        </div>
        <Breakdown member={shown} />
        <FamilyActivity className="mt-8 wide:hidden" />
      </aside>

      <aside
        aria-label="Family activity"
        className={`sticky top-8 hidden wide:block ${look === 'lanes' ? 'border-t-2 border-line pt-4' : 'pt-5'}`}
      >
        <FamilyActivity />
      </aside>
    </div>
  )
}

function FamilyActivity({ className = '' }: { className?: string }) {
  return (
    <section className={className}>
      <h2 className="font-display text-2xl leading-none font-extrabold">Family activity</h2>
      <ul className="mt-3 space-y-3">
        {activity.map((a, i) => (
          <li key={i}>
            <b>{members.find(m => m.id === a.member)?.name}</b> {a.text}
            <span className="block text-sm text-muted">{a.when}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** The button's hit area covers the whole summary, and its name stays short for screen readers. */
function NameButton({ member, open, onSelect, className }: CardProps & { className: string }) {
  return (
    <h2 className={`font-display leading-none font-extrabold ${className}`}>
      <button
        type="button"
        onClick={onSelect}
        aria-expanded={open}
        className="text-left after:absolute after:inset-0 after:content-[''] focus-visible:outline-none focus-visible:after:outline-3 focus-visible:after:-outline-offset-3 focus-visible:after:outline-ink"
      >
        {member.name}
        <span className="sr-only"> score details</span>
      </button>
    </h2>
  )
}

function PlanLabel({ member }: { member: BoardMember }) {
  return (
    <div className="leading-snug">
      {member.plans.map(p => (
        <p key={p.name}>
          <span className="font-semibold">{p.name},</span>{' '}
          <span className="whitespace-nowrap text-muted">
            week {p.week} of {p.weeks}
          </span>
        </p>
      ))}
    </div>
  )
}

const count = (m: BoardMember) => (m.status === 'Paused' ? 'All excused' : `${m.done} of ${m.planned} done`)

function Score({ member, className }: { member: BoardMember; className: string }) {
  return (
    <p className={`font-display leading-[0.8] font-extrabold tabular-nums ${className}`}>
      {member.score ? (
        <>
          <span className="sr-only">Score </span>
          {member.score.total}
        </>
      ) : (
        <>
          <span className="sr-only">No score</span>
          <span aria-hidden="true" className="text-muted">–</span>
        </>
      )}
    </p>
  )
}

function LaneCard(props: CardProps) {
  const { member, open } = props
  return (
    <li style={personStyle(member)} className={`border-b-2 border-line ${open ? 'desk:bg-quiet' : ''}`}>
      <div className="relative py-4 desk:px-3 desk:hover:bg-quiet">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5">
              <span
                aria-hidden="true"
                className="grid size-9 shrink-0 place-items-center bg-person font-display text-2xl leading-none font-extrabold text-on-person"
              >
                {member.name[0]}
              </span>
              <NameButton {...props} className="text-4xl" />
            </div>
            <div className="mt-2">
              <PlanLabel member={member} />
            </div>
            <p className="mt-1 flex flex-wrap items-center gap-x-3">
              <StatusLabel status={member.status} />
              <span className="text-muted">{count(member)}</span>
            </p>
          </div>
          <div className="shrink-0 text-right">
            <Score member={member} className="mt-1 text-8xl tracking-tight" />
            <p className="mt-2 text-sm font-semibold text-muted">
              {member.rank ? `Rank ${member.rank}` : 'Not ranked'}
            </p>
          </div>
        </div>
        <div className="mt-3">
          <WeekStrip days={member.days} look="lanes" />
        </div>
      </div>
      {open && (
        <div className="pt-1 pb-5 desk:hidden">
          <Breakdown member={member} />
        </div>
      )}
    </li>
  )
}

function CalendarCard(props: CardProps) {
  const { member, open } = props
  return (
    <li
      style={personStyle(member)}
      className={`overflow-hidden rounded-[var(--round)] bg-surface ${open ? 'desk:ring-3 desk:ring-ink' : ''}`}
    >
      <div className="relative p-4">
        <div className="flex items-center gap-3">
          <span
            aria-hidden="true"
            className="grid size-11 shrink-0 place-items-center rounded-full bg-person font-display text-xl font-bold text-on-person"
          >
            {member.name[0]}
          </span>
          <div className="min-w-0 flex-1">
            <NameButton {...props} className="text-2xl" />
            <p className="text-muted">{member.rank ? `Rank ${member.rank}` : 'Not ranked'}</p>
          </div>
          <span className="rounded-full bg-quiet px-3 py-1.5 text-sm">
            <StatusLabel status={member.status} />
          </span>
        </div>
        <div className="mt-4">
          <WeekStrip days={member.days} look="calendar" />
        </div>
        <div className="mt-4 flex items-end justify-between gap-4">
          <div className="min-w-0">
            <PlanLabel member={member} />
            <p className="text-muted">{count(member)}</p>
          </div>
          <Score member={member} className="shrink-0 text-6xl" />
        </div>
      </div>
      {open && (
        <div className="border-t border-line p-4 desk:hidden">
          <Breakdown member={member} />
        </div>
      )}
    </li>
  )
}
