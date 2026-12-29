import type { BoardMember } from '@/server/weeks'
import { Crown } from './icons'

const heights: Record<number, string> = { 1: 'h-36', 2: 'h-26', 3: 'h-20' }
const places: Record<number, string> = { 1: '1st', 2: '2nd', 3: '3rd' }

/** The top three. Tied people stand equally high. Each step leads to the person's card below. */
export function Podium({ members, line }: { members: BoardMember[]; line: string | null }) {
  const top = members.filter(m => m.rank !== null && m.rank <= 3).slice(0, 3)
  if (top.length === 0) return null
  // Second, first, third, as on a real podium. A free step invites the next person.
  const steps = [top[1], top[0], top[2]]
  return (
    <section aria-label="Podium" className="arena overflow-hidden rounded-[var(--round)] px-3 pt-5">
      <ol className="mx-auto grid max-w-lg grid-cols-3 items-end gap-2">
        {steps.map((m, i) => {
          if (!m) {
            return (
              <li key={i} className="grid h-20 place-items-center rounded-t-2xl border-2 border-b-0 border-dashed border-muted px-1 text-center text-sm leading-tight text-muted">
                Free spot
              </li>
            )
          }
          const rank = m.rank!
          return (
            <li key={m.id} style={{ '--person-solid': `var(--${m.color}-solid)` } as React.CSSProperties}>
              <a href={`#card-${m.id}`} className="block text-center">
                <span className="relative mx-auto block w-fit">
                  {rank === 1 && m.total! > 0 && <Crown className="mx-auto -mb-1 size-9" />}
                  <Avatar name={m.name} className={rank === 1 ? 'size-18 text-4xl ring-gold' : 'size-14 text-3xl ring-white/25'} />
                </span>
                <b className="mt-1.5 block truncate text-lg leading-tight">{m.name}</b>
                <span className={`rise mt-1.5 flex flex-col items-center justify-start rounded-t-2xl bg-person-solid pt-2.5 text-on-solid ${heights[rank]}`}>
                  <span className="font-display text-4xl leading-none font-extrabold tabular-nums">{m.total}</span>
                  <span className="mt-1 text-sm font-semibold">{places[rank]}</span>
                </span>
              </a>
            </li>
          )
        })}
      </ol>
      {line && <p className="-mx-3 bg-accent px-4 py-3 text-center text-lg font-semibold text-on-accent">{line}</p>}
    </section>
  )
}

export function Avatar({ name, className = 'size-12 text-2xl ring-night/25' }: { name: string; className?: string }) {
  return (
    <span aria-hidden="true" className={`mx-auto grid shrink-0 place-items-center rounded-full bg-person-solid font-display leading-none font-extrabold text-on-solid uppercase ring-4 ${className}`}>
      {[...name.trim()][0]}
    </span>
  )
}
