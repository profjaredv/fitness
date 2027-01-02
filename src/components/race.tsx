'use client'

import { useState } from 'react'
import type { BoardMember } from '@/server/weeks'
import { Avatar } from './avatar'
import { AwardIcon } from './icons'
import { PersonPanel } from './person-panel'
import { ScoreHelp } from './score-help'
import { Podium } from './podium'

type Props = {
  viewerId: string
  members: BoardMember[]
  week: { dates: string[]; today: string }
  over: boolean
  /** How long the race has left. */
  clock: string
  /** One line about the nearest rival. */
  line: string | null
}

const place = ['', '1st', '2nd', '3rd', '4th', '5th', '6th']

/** Everyone on one track. The score is the distance, and 100 points is the finish line. */
export function Race({ viewerId, members, week, over, clock, line }: Props) {
  const [selected, setSelected] = useState<string | null>(null)
  const shown = members.find(m => m.id === selected)
  const top = over && members.some(m => m.rank !== null)

  return (
    <>
      <section aria-label="Race" className="track overflow-hidden rounded-[var(--round)]">
        <div className="flex items-center justify-between gap-3 px-4 pt-1 pb-0.5">
          <div className="flex items-center gap-1">
            <h2 className="font-display text-3xl leading-none uppercase">{over ? 'Final result' : 'Race to 100'}</h2>
            <ScoreHelp />
          </div>
          <p className="font-display text-xl text-[#ff8a5c]">{clock}</p>
        </div>
        {top && <Podium members={members} onSelect={setSelected} />}
        <ol className="relative border-t border-white/20">
          <span aria-hidden="true" className="finish absolute inset-y-0 right-3 w-2" />
          {members.map((m, i) => (
            <li key={m.id} className="relative border-b border-white/20 last:border-b-0">
              <button
                type="button"
                onClick={() => setSelected(m.id)}
                aria-label={`${m.name}${m.id === viewerId ? ' (you)' : ''}, ${m.total === null ? 'not ranked' : `${m.total} points, ${place[m.rank!]} place`}. Open details`}
                className="block w-full px-3 pt-2 pb-2.5 text-left hover:bg-white/5 focus-visible:-outline-offset-4 focus-visible:outline-white"
              >
                <span className="flex items-baseline gap-2 pr-5">
                  <span className="w-8 shrink-0 font-display text-xl text-muted">{m.rank ? place[m.rank] : '–'}</span>
                  <span className="min-w-0 truncate text-lg font-bold">{m.name}</span>
                  {m.id === viewerId && <span className="shrink-0 rounded-full bg-white px-2 text-xs font-bold text-on-solid uppercase">You</span>}
                  {m.streak >= 2 && <span className="flex shrink-0 items-center gap-0.5 font-bold text-[#ff8a5c]"><AwardIcon name="streak" /><span className="sr-only">Streak in weeks: </span>{m.streak}</span>}
                  {m.gained ? <span className="shrink-0 text-sm font-bold">{m.gained > 0 ? '▲' : '▼'} {Math.abs(m.gained)}</span> : null}
                  <span className="ml-auto shrink-0 font-display text-4xl leading-none tabular-nums">
                    {m.total ?? <span className="font-body text-sm font-bold">Not ranked</span>}
                  </span>
                </span>
                <span className="relative mt-1 mr-5 block h-11" style={{ '--at': (m.total ?? 0) / 100, '--wait': `${i * 0.12}s` } as React.CSSProperties}>
                  <span className="absolute inset-x-0 top-1/2 h-2.5 -translate-y-1/2 rounded-full bg-white/10" />
                  <span className="trail absolute top-1/2 left-0 h-2.5 -translate-y-1/2 rounded-full" style={{ background: `linear-gradient(90deg, transparent, var(--${m.color}-solid))` }} />
                  <span className="runner absolute top-0">
                    <Avatar name={m.name} color={m.color} className="ring-4 ring-track" />
                  </span>
                </span>
                {m.total !== null && (
                  <span className="mt-1 block text-sm text-muted tabular-nums">{m.minutes} of {m.goal} min goal</span>
                )}
              </button>
            </li>
          ))}
        </ol>
        {line && <p className="bg-accent px-4 py-2.5 text-center text-lg font-bold text-on-accent">{line}</p>}
      </section>
      {shown && <PersonPanel key={shown.id} member={shown} viewerId={viewerId} week={week} onClose={() => setSelected(null)} />}
    </>
  )
}
