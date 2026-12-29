'use client'

import { useState } from 'react'
import { formatPounds } from '@/lib/pounds'
import { formatMiles } from '@/lib/stats'
import type { Activity, BoardMember } from '@/server/weeks'
import { Awards } from './awards'
import { Badge } from './badge'
import { Breakdown } from './breakdown'
import { StatusLabel } from './icons'
import { Avatar } from './podium'
import { StripKey, WeekStrip } from './week-strip'

type Week = { dates: string[]; today: string }
type CardProps = { viewerId: string; member: BoardMember; week: Week; open: boolean; onSelect: () => void }

const personStyle = (m: BoardMember) => ({ '--person': `var(--${m.color})`, '--person-solid': `var(--${m.color}-solid)` }) as React.CSSProperties

export function Board({ viewerId, members, activity, week }: { viewerId: string; members: BoardMember[]; activity: Activity; week: Week }) {
  const [selected, setSelected] = useState<string | null>(null)
  const shown = members.find(m => m.id === selected) ?? members[0]!

  function select(id: string) {
    // The desktop side panel always shows someone, so a second click does not close it.
    const desktop = window.matchMedia('(min-width: 75rem)').matches
    setSelected(current => (current === id && !desktop ? null : id))
  }

  return (
    <div className="desk:grid desk:grid-cols-[minmax(0,1fr)_19rem] desk:items-start desk:gap-8 wide:grid-cols-[minmax(0,1fr)_19rem_15rem]">
      <div>
        <ol className="grid items-start gap-3 md:grid-cols-2 desk:grid-cols-1 wide:gap-4">
          {members.map(m => (
            <MemberCard key={m.id} viewerId={viewerId} member={m} week={week} open={selected === m.id} onSelect={() => select(m.id)} />
          ))}
        </ol>
        <div className="mt-5">
          <StripKey />
        </div>
      </div>

      <aside
        aria-label="Selected person"
        style={personStyle(shown)}
        className="sticky top-8 hidden desk:block rounded-[var(--round)] bg-surface p-5"
      >
        <div className="mb-3 flex items-baseline justify-between gap-3">
          <h2 className="font-display text-3xl leading-none font-extrabold">{shown.name}</h2>
          {shown.status && <StatusLabel status={shown.status} />}
        </div>
        <Breakdown member={shown} viewerId={viewerId} />
        <FamilyActivity activity={activity} className="mt-8 wide:hidden" />
      </aside>

      <aside
        aria-label="Family activity"
        className="sticky top-8 hidden wide:block pt-5"
      >
        <FamilyActivity activity={activity} />
      </aside>
    </div>
  )
}

export function FamilyActivity({ activity, className = '' }: { activity: Activity; className?: string }) {
  return (
    <section className={className}>
      <h2 className="font-display text-2xl leading-none font-extrabold">Family activity</h2>
      <ul className="mt-3 space-y-3">
        {activity.map(a => (
          <li key={a.id}>
            <b>{a.name}</b> {a.text}
            <span className="flex gap-2 text-sm text-muted">{a.when} <Badge verified={a.verified} /></span>
          </li>
        ))}
        {activity.length === 0 && <li className="text-muted">Nobody has logged a workout in the last 7 days.</li>}
      </ul>
    </section>
  )
}

/** The button's hit area covers the whole summary, and its name stays short for screen readers. */
function NameButton({ member, open, onSelect, className }: Omit<CardProps, 'week' | 'viewerId'> & { className: string }) {
  return (
    <h2 className={`font-display leading-none font-extrabold ${className}`}>
      <button
        type="button"
        onClick={onSelect}
        aria-expanded={open}
        className="text-left after:absolute after:inset-0 after:content-[''] focus-visible:outline-none focus-visible:after:outline-3 focus-visible:after:-outline-offset-3 focus-visible:after:outline-accent"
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

const count = (m: BoardMember) => {
  if (m.status === 'Paused') return 'All excused'
  return m.planned === 0 ? 'Nothing planned' : `${m.done} of ${m.planned} done`
}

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
          <span aria-hidden="true">–</span>
        </>
      )}
    </p>
  )
}

function MemberCard(props: CardProps) {
  const { member, open, week } = props
  return (
    <li
      id={`card-${member.id}`}
      style={personStyle(member)}
      className={`scroll-mt-4 overflow-hidden rounded-[var(--round)] bg-surface ${open ? 'desk:ring-4 desk:ring-accent' : ''}`}
    >
      <div className="relative">
        <div className="flex items-center gap-3 bg-person-solid p-4 text-on-solid">
          <Avatar name={member.name} />
          <div className="min-w-0 flex-1">
            <NameButton {...props} className="text-3xl break-words" />
            <p className="mt-1.5">
              {member.rank ? `Rank ${member.rank}` : 'Not ranked'}
              {member.gained ? `, ${member.gained > 0 ? 'up' : 'down'} ${Math.abs(member.gained)}` : ''}
              {member.reopened && ', reopened by the admin'}
            </p>
          </div>
          <Score member={member} className="shrink-0 text-7xl" />
        </div>
        <div className="p-4">
          <WeekStrip days={member.days} dates={week.dates} today={week.today} />
          <Awards member={member} />
          <div className="mt-4 flex items-end justify-between gap-4">
            <div className="min-w-0">
              <PlanLabel member={member} />
              <p className="text-muted">
                {count(member)}
                {member.pounds ? `, ${formatPounds(member.pounds)}\u00a0lb lifted` : ''}
                {member.miles ? `, ${formatMiles(member.miles)}\u00a0mi run` : ''}
              </p>
            </div>
            {member.status && (
              <span className="rounded-full bg-quiet px-3 py-1.5 text-sm text-person">
                <StatusLabel status={member.status} />
              </span>
            )}
          </div>
        </div>
      </div>
      {open && (
        <div className="border-t border-line p-4 desk:hidden">
          <Breakdown member={member} viewerId={props.viewerId} />
        </div>
      )}
    </li>
  )
}
