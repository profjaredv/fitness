import type { Activity } from '@/server/weeks'
import { Avatar } from './avatar'
import { Badge } from './badge'
import { Card } from './ui'

export function FamilyActivity({ activity }: { activity: Activity }) {
  return (
    <Card title="Family activity">
      <ul className="space-y-4">
        {activity.map(a => (
          <li key={a.id} className="flex items-start gap-3">
            <Avatar name={a.name} color={a.color} size="sm" />
            <span className="min-w-0 leading-snug break-words">
              <b>{a.name}</b> {a.text}
              <span className="flex flex-wrap gap-x-2 text-sm text-muted">{a.when} <Badge verified={a.verified} /></span>
            </span>
          </li>
        ))}
        {activity.length === 0 && <li className="text-muted">Nobody has logged a workout in the last 7 days. Be the first.</li>}
      </ul>
    </Card>
  )
}
