import type { Metadata } from 'next'
import Link from 'next/link'
import { Avatar } from '@/components/avatar'
import { StatusLabel } from '@/components/icons'
import { Page, panel } from '@/components/ui'
import { FAMILY } from '@/lib/nudges'
import { pacificDate, pacificTime, shortDate, weekStartOf } from '@/lib/time'
import { getThreads } from '@/server/messages'
import { requireMember } from '@/server/viewer'
import { getBoard } from '@/server/weeks'

export const metadata: Metadata = { title: 'Messages' }

type Last = { body: string; at: Date; from: string } | null

export default async function MessagesPage() {
  const member = await requireMember()
  const now = new Date()
  const today = pacificDate(now)
  const [{ family, people }, board] = await Promise.all([getThreads(member.id), getBoard(member.id, weekStartOf(today), now)])

  const row = (id: string, name: string, icon: React.ReactNode, last: Last, unread: number, hint: string, extra?: React.ReactNode) => (
    <li key={id}>
      <Link href={`/messages/${id}`} className={`${panel} press flex min-h-20 items-center gap-3 p-4`}>
        {icon}
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-3">
            <b className="min-w-0 truncate text-lg">{name}</b>
            {last && (
              <span className="shrink-0 text-sm text-muted">
                {pacificDate(last.at) === today ? pacificTime(last.at) : shortDate(pacificDate(last.at))}
              </span>
            )}
          </span>
          <span className={`block truncate ${unread > 0 ? 'font-bold' : 'text-muted'}`}>{last ? `${last.from}: ${last.body}` : hint}</span>
          {extra}
        </span>
        {unread > 0 && (
          <span className="grid h-7 min-w-7 shrink-0 place-items-center rounded-full bg-accent px-2 text-sm font-bold text-on-accent">
            {unread}<span className="sr-only"> new</span>
          </span>
        )}
      </Link>
    </li>
  )

  return (
    <Page title="Messages">
      <ul className="space-y-3">
        {row(
          FAMILY,
          'Everyone',
          <span aria-hidden="true" className="flex size-11 shrink-0 items-center justify-center gap-0.5 rounded-full bg-night -skew-x-6">
            {[member, ...people].slice(0, 3).map(p => <span key={p.id} className="h-5 w-1.5" style={{ background: `var(--${p.color}-solid)` }} />)}
          </span>,
          family.last, family.unread, 'Start the family chat',
        )}
        {people.map(p => {
          const status = board.find(b => b.id === p.id)?.status
          return row(
            p.id, p.name, <Avatar name={p.name} color={p.color} />, p.last, p.unread, 'Send a nudge or write a message',
            status && <span className="text-sm"><StatusLabel status={status} /></span>,
          )
        })}
      </ul>
    </Page>
  )
}
