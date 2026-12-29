import type { BoardMember } from '@/server/weeks'
import { Avatar } from './avatar'

const heights: Record<number, string> = { 1: 'h-32', 2: 'h-22', 3: 'h-16' }
const places: Record<number, string> = { 1: '1st', 2: '2nd', 3: '3rd' }

/** The top three once a week is over. Tied people stand equally high. */
export function Podium({ members, onSelect }: { members: BoardMember[]; onSelect: (id: string) => void }) {
  const top = members.filter(m => m.rank !== null && m.rank <= 3).slice(0, 3)
  // Second, first, third, as on a real podium.
  const steps = [top[1], top[0], top[2]]
  return (
    <ol aria-label="Podium" className="mx-auto grid max-w-lg grid-cols-3 items-end gap-2 px-3 pt-2">
      {steps.map((m, i) =>
        m ? (
          <li key={m.id}>
            <button type="button" onClick={() => onSelect(m.id)} className="block w-full text-center">
              <Avatar name={m.name} color={m.color} size={m.rank === 1 ? 'lg' : 'md'} className="mx-auto" />
              <b className="mt-1.5 block truncate text-lg leading-tight">{m.name}</b>
              <span className={`rise mt-1.5 flex flex-col items-center rounded-t-md pt-2 text-on-solid ${heights[m.rank!]}`} style={{ background: `var(--${m.color}-solid)` }}>
                <span className="font-display text-4xl leading-none tabular-nums">{m.total}</span>
                <span className="text-sm font-bold">{places[m.rank!]}</span>
              </span>
            </button>
          </li>
        ) : <li key={i} />,
      )}
    </ol>
  )
}
