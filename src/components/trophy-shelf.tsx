import type { Career, trophies } from '@/lib/awards'
import { AwardIcon } from './icons'
import { Card } from './ui'

const marks = { workouts: 'perfect', miles: 'miles', pounds: 'pounds', perfect: 'perfect', streak: 'streak', wins: 'wins' } as const satisfies Record<keyof Career, string>

/** Won trophies are lit. The others show how close they are. */
export function TrophyShelf({ trophies: all }: { trophies: ReturnType<typeof trophies> }) {
  return (
    <Card title={`Trophies: ${all.filter(t => t.won).length} of ${all.length}`}>
      <ul className="grid gap-x-6 sm:grid-cols-2">
        {all.map(t => (
          <li key={t.name} className="flex items-center gap-3 py-2">
            <span className={`grid size-12 shrink-0 place-items-center [clip-path:polygon(50%_0,96%_25%,96%_75%,50%_100%,4%_75%,4%_25%)] ${t.won ? 'bg-accent text-on-accent' : 'bg-quiet text-muted'}`}>
              <AwardIcon name={marks[t.of]} className="size-6" />
            </span>
            <span className="min-w-0 flex-1">
              <b className={`block leading-tight ${t.won ? '' : 'text-muted'}`}>{t.name}</b>
              {t.won ? <span className="text-sm">Won</span> : (
                <span
                  role="progressbar" aria-label={t.name} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.floor(t.progress * 100)}
                  className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-quiet"
                >
                  <span className="block h-full rounded-full bg-muted" style={{ width: `${t.progress * 100}%` }} />
                </span>
              )}
            </span>
          </li>
        ))}
      </ul>
    </Card>
  )
}
