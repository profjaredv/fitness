import { formatPounds } from '@/lib/pounds'
import type { BoardMember } from '@/server/weeks'

const parts = [
  { key: 'consistency', label: 'Consistency', max: 50 },
  { key: 'effort', label: 'Effort', max: 30 },
  { key: 'accountability', label: 'Accountability', max: 20 },
] as const

export function Breakdown({ member }: { member: BoardMember }) {
  const { score, workouts, note } = member
  return (
    <div>
      <p>{note}</p>
      {score && (
        <dl className="mt-4 space-y-3">
          {parts.map(({ key, label, max }) => (
            <div key={key}>
              <div className="flex items-baseline justify-between gap-3">
                <dt className="font-semibold">{label}</dt>
                <dd className="tabular-nums">
                  <b>{Number(score[key].toFixed(1))}</b> <span className="text-muted">of {max}</span>
                </dd>
              </div>
              <div className="mt-1 h-2 overflow-hidden rounded-full bg-quiet" aria-hidden="true">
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
              <span className="flex-1 font-semibold">{w.title}</span>
              <span className="text-muted tabular-nums">
                {w.minutes} min{w.rating === null ? ', not rated' : `, effort ${w.rating}`}
                {w.pounds ? `, ${formatPounds(w.pounds)} lb` : ''}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-4 text-muted">{member.name} keeps workout details private.</p>
      )}
    </div>
  )
}
