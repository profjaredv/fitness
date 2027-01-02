import type { BoardMember } from '@/server/weeks'
import { AwardIcon } from './icons'

const labels = { perfect: 'Perfect week', minutes: 'Most minutes', easy: 'Easy win', pounds: 'Most pounds', miles: 'Most miles' }
const chip = 'inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-semibold'

/** Streak, wins, and this week's badges. */
export function Awards({ member: m }: { member: BoardMember }) {
  if (m.streak < 2 && m.wins === 0 && m.awards.length === 0) return null
  return (
    <ul className="mt-4 flex flex-wrap gap-2">
      {m.streak >= 2 && <li className={`${chip} bg-accent text-on-accent`}><AwardIcon name="streak" />{m.streak}-week streak</li>}
      {m.awards.map(a => <li key={a} className={`${chip} ${a === 'easy' ? 'bg-quiet' : 'bg-accent text-on-accent'}`}><AwardIcon name={a} />{labels[a]}</li>)}
      {m.wins > 0 && <li className={`${chip} bg-quiet`}><AwardIcon name="wins" />{m.wins} {m.wins === 1 ? 'win' : 'wins'}</li>}
    </ul>
  )
}
