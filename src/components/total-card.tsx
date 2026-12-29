import { compareMiles, comparePounds, formatPounds } from '@/lib/pounds'
import { formatMiles } from '@/lib/stats'
import type { FamilyTotal } from '@/server/weeks'
import { Avatar } from './avatar'
import { panel } from './ui'

/** The family's total, with a bar for each person who shares their details. */
const kinds = {
  pounds: {
    label: 'Pounds lifted', verb: 'Lifted', unit: 'lb', format: formatPounds, compare: comparePounds,
    empty: 'The first lift of the week starts the count. ',
  },
  miles: {
    label: 'Miles run', verb: 'Run', unit: 'mi', format: formatMiles, compare: compareMiles,
    empty: 'The first run of the week starts the count. ',
  },
}

export function TotalCard({ what, total, thisWeek }: { what: keyof typeof kinds; total: FamilyTotal; thisWeek: boolean }) {
  const { week, allTime, people, hidden } = total
  const k = kinds[what]
  const compared = k.compare(week)
  const most = Math.max(...people.map(p => p.amount), 0.01)
  return (
    <section aria-label={k.label} className={`${panel} p-4`}>
      <div className="relative">
        <h2 className="font-display text-2xl leading-tight uppercase">{k.verb} together {thisWeek ? 'this' : 'that'} week</h2>
        <p className="mt-1 font-display text-7xl leading-none tabular-nums">
          {k.format(week)}
          <span className="ml-2 text-2xl">{k.unit}</span>
        </p>
        <p className="mt-2">
          {compared ? `That is ${compared}. ` : k.empty}
          <span className="whitespace-nowrap">All time: <b>{k.format(allTime)} {k.unit}</b></span>
        </p>
      </div>
      {people.length > 0 && (
        <ul className="mt-4 space-y-2">
          {people.map(p => (
            <li key={p.id} className="grid grid-cols-[2.25rem_4.5rem_minmax(0,1fr)_auto] items-center gap-2">
              <Avatar name={p.name} color={p.color} size="sm" />
              <b className="truncate">{p.name}</b>
              <span aria-hidden="true">
                <span
                  className="block h-3 min-w-2 rounded-full"
                  style={{ width: `${(p.amount / most) * 100}%`, background: `var(--${p.color}-solid)` }}
                />
              </span>
              <span className="font-semibold tabular-nums">{k.format(p.amount)}</span>
            </li>
          ))}
        </ul>
      )}
      {hidden && <p className="mt-3 text-sm">The total also includes people who keep their details private.</p>}
    </section>
  )
}
