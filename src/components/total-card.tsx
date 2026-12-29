import { compareMiles, comparePounds, formatPounds } from '@/lib/pounds'
import { formatMiles } from '@/lib/stats'
import type { FamilyTotal } from '@/server/weeks'

/** The family's total, with a bar for each person who shares their details. */
const kinds = {
  pounds: {
    label: 'Pounds lifted', verb: 'Lifted', unit: 'lb', format: formatPounds, compare: comparePounds,
    empty: 'The first lift of the week starts the count. ', look: 'bg-accent text-on-accent',
  },
  // Always dark, so that the bars use the lighter colors.
  miles: {
    label: 'Miles run', verb: 'Run', unit: 'mi', format: formatMiles, compare: compareMiles,
    empty: 'The first run of the week starts the count. ', look: 'bg-[#1b1e2a] text-white [color-scheme:dark]',
  },
}

export function TotalCard({ what, total, thisWeek }: { what: keyof typeof kinds; total: FamilyTotal; thisWeek: boolean }) {
  const { week, allTime, people, hidden } = total
  const k = kinds[what]
  const compared = k.compare(week)
  const most = Math.max(...people.map(p => p.amount), 0.01)
  return (
    <section aria-label={k.label} className={`rounded-[var(--round)] p-5 ${k.look}`}>
      <div>
        <h2 className="font-semibold">{k.verb} together {thisWeek ? 'this' : 'that'} week</h2>
        <p className="mt-1 font-display text-6xl leading-none font-extrabold tabular-nums max-[22rem]:text-5xl">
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
            <li key={p.id} className="grid grid-cols-[4.5rem_minmax(0,1fr)_auto] items-center gap-2">
              <b className="truncate">{p.name}</b>
              <span aria-hidden="true">
                <span
                  className="block h-4 min-w-1 rounded-full"
                  style={{ width: `${(p.amount / most) * 100}%`, background: what === 'pounds' ? `var(--${p.color}-solid)` : `var(--${p.color})` }}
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
