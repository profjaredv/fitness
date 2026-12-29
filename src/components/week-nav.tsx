import Link from 'next/link'
import { addDays, weekLabel } from '@/lib/time'

/** Arrows for the week before and after. Leave out `max` or `min` for no limit. */
export function WeekNav({ path, week, current, min, max }: { path: string; week: string; current: string; min?: string; max?: string }) {
  const names: Record<string, string> = {
    [addDays(current, -7)]: 'Last week',
    [current]: 'This week',
    [addDays(current, 7)]: 'Next week',
  }
  const link = (to: string, label: string, arrow: string, shown: boolean) =>
    shown ? (
      <Link
        href={to === current ? path : `${path}?week=${to}`}
        aria-label={label}
        className="grid size-12 shrink-0 place-items-center press rounded-lg bg-white/15 text-xl font-bold"
      >
        <span aria-hidden="true">{arrow}</span>
      </Link>
    ) : (
      <span className="size-12 shrink-0" />
    )
  return (
    <nav aria-label="Week" className="flex items-center justify-between gap-3">
      {link(addDays(week, -7), 'Week before', '←', !min || week > min)}
      <p className="text-center leading-tight">
        <b className="block font-display text-2xl ">{names[week] ?? weekLabel(week)}</b>
        {names[week] && <span className="font-bold">{weekLabel(week)}</span>}
      </p>
      {link(addDays(week, 7), 'Week after', '→', !max || week < max)}
    </nav>
  )
}
