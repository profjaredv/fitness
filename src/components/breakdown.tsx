import type { BoardMember } from '@/server/weeks'

import { PART_POINTS } from '@/lib/scoring'
import { Badge } from './badge'
import { DayMark, KindIcon } from './icons'
import { ScoreHelp } from './score-help'
import { Support } from './support'
import { stateNames } from './week-strip'

const parts = [
  { key: 'consistency', label: 'Kept the plan' },
  { key: 'goal', label: 'Reached the goal' },
  { key: 'effort', label: 'Effort' },
  { key: 'accountability', label: 'Accountability' },
] as const

export function Breakdown({ member, viewerId }: { member: BoardMember; viewerId: string }) {
  const { score, workouts, note, sessions } = member
  return (
    <div>
      <p>{note}</p>
      {sessions.length > 0 && (
        <section className="mt-4">
          <h3 className="font-display text-2xl">The plan</h3>
          <ul className="mt-1 space-y-1.5">
            {sessions.map(p => (
              <li key={p.id} className="flex items-baseline gap-3">
                <span className="w-9 shrink-0 text-muted">{p.day}</span>
                <span className="min-w-0 flex-1 break-words">
                  <b>{p.title}</b>
                  {p.minutes && <span className="text-muted">, {p.minutes}&nbsp;min</span>}
                </span>
                <span className="flex shrink-0 items-center gap-1 self-center text-sm">
                  <span className="text-person"><DayMark state={p.state} className="size-4" /></span>
                  <span className="inline-block first-letter:uppercase">{stateNames[p.state]}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {score && (
        <div className="mt-4 flex items-center justify-between gap-3">
          <h3 className="font-display text-2xl">The score</h3>
          <ScoreHelp className="-my-2 -mr-2" />
        </div>
      )}
      {score && (
        <dl className="mt-1 space-y-3">
          {parts.map(({ key, label }) => [key, label, PART_POINTS[key]] as const).map(([key, label, max]) => (
            <div key={key}>
              <div className="flex items-baseline justify-between gap-3">
                <dt className="font-semibold">
                  {label}
                  {key === 'consistency' && <span className="block text-sm font-normal text-muted">{member.done} of {member.planned} sessions</span>}
                  {key === 'goal' && <span className="block text-sm font-normal text-muted">{member.minutes} of {member.goal} minutes</span>}
                </dt>
                <dd className="tabular-nums">
                  <b>{Number(score[key].toFixed(1))}</b> <span className="text-muted">of {max}</span>
                </dd>
              </div>
              <div className="mt-1 h-3 overflow-hidden rounded-full bg-quiet" aria-hidden="true">
                <div className="h-full rounded-full bg-person" style={{ width: `${(score[key] / max) * 100}%` }} />
              </div>
            </div>
          ))}
        </dl>
      )}
      {workouts?.length === 0 ? (
        <p className="mt-4 text-muted">No workouts are logged for this week.</p>
      ) : workouts ? (
        <ul className="mt-4 border-t border-line">
          {workouts.map(w => (
            <li key={w.id} className="flex flex-wrap items-baseline gap-x-3 border-b border-line py-2">
              <span className="w-9 text-muted">{w.day}</span>
              <span className="flex min-w-0 flex-1 items-center gap-1.5 font-semibold"><KindIcon kind={w.kind} />{w.title}</span>
              <span className="w-full pl-12 tabular-nums">
                {[...w.stats, w.rating === null ? 'not rated' : `effort ${w.rating}`].join(', ')}
              </span>
              <span className="w-full pl-12 text-sm"><Badge verified={w.verified} /></span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-4 text-muted">{member.name} keeps workout details private.</p>
      )}
      {member.id !== viewerId && <Support key={member.id} member={member} />}
    </div>
  )
}
