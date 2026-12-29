import type { Consistency, DotState } from '@/server/weeks'
import { shortDate } from '@/lib/time'
import type { Status } from '@/lib/scoring'
import { Avatar } from './avatar'
import { StatusLabel } from './icons'
import { panel } from './ui'

const words: Record<DotState, string> = {
  active: 'Worked out', reported: 'Self-reported', missed: 'Missed', planned: 'Planned', off: 'Rest or excused',
}

/** Each state has its own shape, so that it does not rely on color. */
function Dot({ state }: { state: DotState }) {
  return (
    <svg viewBox="0 0 12 12" className="block w-full text-person" aria-hidden="true">
      {state === 'active' && <circle cx="6" cy="6" r="5.5" fill="currentColor" />}
      {state === 'reported' && <><circle cx="6" cy="6" r="4.7" fill="none" stroke="currentColor" strokeWidth="1.6" /><path d="M6 1.300a4.7 4.7 0 0 0 0 9.400z" fill="currentColor" /></>}
      {state === 'planned' && <circle cx="6" cy="6" r="4.7" fill="none" stroke="currentColor" strokeWidth="1.4" />}
      {state === 'missed' && <path d="m2.5 2.5 7 7m0-7-7 7" stroke="var(--ink)" strokeWidth="1.8" strokeLinecap="round" />}
      {state === 'off' && <circle cx="6" cy="6" r="1.3" className="fill-muted" opacity=".6" />}
    </svg>
  )
}

const inWords = (status: Status | null) =>
  status ? (
    <span className={`rounded-full px-2.5 py-1 text-sm ${status === 'Behind' ? 'bg-accent text-on-accent' : 'bg-quiet text-ink'}`}>
      <StatusLabel status={status} />
    </span>
  ) : (
    <span className="text-sm text-muted">No plan this week</span>
  )

const done = (p: Consistency['people'][number]) => p.weeks.reduce((sum, w) => sum + w.done, 0)
const due = (p: Consistency['people'][number]) => p.weeks.reduce((sum, w) => sum + w.due, 0)

/** Three weeks of everyone's training, one dot a day. Opening a row gives the same facts in words. */
export function ConsistencyCard({ data, statuses }: { data: Consistency; statuses: Record<string, Status | null> }) {
  const used = new Set(data.people.flatMap(p => p.weeks.flatMap(w => w.dots.map(d => d.state))))
  return (
    <section aria-label="Consistency" className={`${panel} p-4`}>
      <h2 className="font-display text-3xl leading-tight">Who’s on track</h2>
      <p className="text-muted">Three weeks, one dot a day. Tap a person for details.</p>
      <ul className="mt-2 grid gap-x-10 divide-y divide-line md:grid-cols-2 md:divide-y-0 desk:grid-cols-1 desk:divide-y">
        {data.people.map(p => (
          <li key={p.id} style={{ '--person': `var(--${p.color})` } as React.CSSProperties}>
            <details className="py-3">
              <summary className="block cursor-pointer list-none [&::-webkit-details-marker]:hidden">
                <span className="mb-2 flex items-center justify-between gap-3">
                  <Avatar name={p.name} color={p.color} size="sm" />
                  <span className="min-w-0 flex-1 leading-tight">
                    <b className="block text-lg break-words">{p.name}</b>
                    {due(p) > 0 && <span className="whitespace-nowrap text-muted">{done(p)} of {due(p)} done</span>}
                  </span>
                  {inWords(statuses[p.id] ?? null)}
                </span>
                <span className="grid grid-cols-3 gap-2" aria-hidden="true">
                  {p.weeks.map(w => (
                    <span key={w.start} className="grid grid-cols-7 gap-px">
                      {w.dots.map(d => (
                        <span key={d.date} title={`${shortDate(d.date)}: ${words[d.state].toLowerCase()}`}><Dot state={d.state} /></span>
                      ))}
                    </span>
                  ))}
                </span>
              </summary>
              <ul className="mt-3">
                {p.weeks.map(w => (
                  <li key={w.start} className="flex justify-between gap-3">
                    <span>Week of {shortDate(w.start)}</span>
                    <span className="text-right text-muted">
                      {w.due > 0 ? `${w.done} of ${w.due} planned done` : 'Nothing due'}, {w.active} active {w.active === 1 ? 'day' : 'days'}
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          </li>
        ))}
      </ul>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
        {(Object.keys(words) as DotState[]).filter(s => used.has(s)).map(s => (
          <li key={s} className="flex items-center gap-1.5 [--person:var(--ink)]"><span className="w-3"><Dot state={s} /></span>{words[s]}</li>
        ))}
      </ul>
    </section>
  )
}
