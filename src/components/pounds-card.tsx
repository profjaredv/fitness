import { comparePounds, formatPounds } from '@/lib/pounds'
import type { FamilyPounds } from '@/server/weeks'

/** The family's total, with a bar for each person who shares their details. */
export function PoundsCard({ pounds, thisWeek }: { pounds: FamilyPounds; thisWeek: boolean }) {
  const { week, allTime, people, hidden } = pounds
  const compared = comparePounds(week)
  const most = Math.max(...people.map(p => p.pounds), 1)
  return (
    <section aria-label="Pounds lifted" className="rounded-[var(--round)] bg-accent p-5 text-on-accent md:flex md:items-center md:gap-10">
      <div className="md:flex-1">
        <h2 className="font-semibold">{thisWeek ? 'Lifted together this week' : 'Lifted together that week'}</h2>
        <p className="mt-1 font-display text-6xl leading-none font-extrabold tabular-nums max-[22rem]:text-5xl">
          {formatPounds(week)}
          <span className="ml-2 text-2xl">lb</span>
        </p>
        <p className="mt-2">
          {compared ? `That is ${compared}. ` : 'The first lift of the week starts the count. '}
          <span className="whitespace-nowrap">All time: <b>{formatPounds(allTime)} lb</b></span>
        </p>
      </div>
      {people.length > 0 && (
        <ul className="mt-4 space-y-2 md:mt-0 md:flex-1">
          {people.map(p => (
            <li key={p.id} className="grid grid-cols-[4.5rem_minmax(0,1fr)_auto] items-center gap-2">
              <b className="truncate">{p.name}</b>
              <span aria-hidden="true">
                <span
                  className="block h-4 min-w-1 rounded-full"
                  style={{ width: `${(p.pounds / most) * 100}%`, background: `var(--${p.color}-solid)` }}
                />
              </span>
              <span className="font-semibold tabular-nums">{formatPounds(p.pounds)}</span>
            </li>
          ))}
        </ul>
      )}
      {hidden && <p className="mt-3 text-sm md:mt-0 md:max-w-40">The total also includes people who keep their details private.</p>}
    </section>
  )
}
