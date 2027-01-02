import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { deleteMessageAction } from '../../actions'
import { ActionForm } from '@/components/action-form'
import { Avatar } from '@/components/avatar'
import { Composer } from '@/components/composer'
import { Nudges } from '@/components/nudges'
import { ThreadLive } from '@/components/thread-live'
import { Page, panel, secondary } from '@/components/ui'
import { addDays, longDate, pacificDate, pacificTime } from '@/lib/time'
import { getThread, threadField } from '@/server/messages'
import { requireMember } from '@/server/viewer'

export const metadata: Metadata = { title: 'Messages' }

export default async function ThreadPage({ params }: { params: Promise<{ id: string }> }) {
  const member = await requireMember()
  const { data: id } = threadField.safeParse((await params).id)
  const thread = id ? await getThread(member.id, id) : null
  if (!id || !thread) notFound()
  const { messages, person, more } = thread
  const today = pacificDate(new Date())
  const day = (at: Date) => {
    const date = pacificDate(at)
    return date === today ? 'Today' : date === addDays(today, -1) ? 'Yesterday' : longDate(date)
  }
  const last = messages.at(-1)

  return (
    <Page
      title={person?.name ?? 'Everyone'}
      nav={<Link href="/messages" className="inline-flex min-h-12 items-center font-bold underline">All messages</Link>}
    >
      <section aria-label="Conversation" className={`${panel} min-h-[40dvh] p-4`}>
        {messages.length === 0 && (
          <p className="text-muted">
            {person ? `Nothing yet. Only you and ${person.name} can read this.` : 'Nothing yet. The whole family can read this.'}
          </p>
        )}
        {more && <p className="mb-3 text-center text-sm text-muted">Only the newest messages are shown.</p>}
        <ol className="space-y-2">
          {messages.map((m, i) => {
            const before = messages[i - 1]
            const newDay = !before || day(before.createdAt) !== day(m.createdAt)
            const grouped = !newDay && before.from === m.from && before.mine === m.mine
            const bubble = `inline-block max-w-full rounded-2xl px-4 py-2.5 text-left text-lg leading-snug break-words whitespace-pre-wrap ${
              m.nudge ? 'font-display text-2xl!' : ''
            }`
            return (
              <li key={m.id}>
                {newDay && <p className="py-2 text-center text-sm font-bold text-muted">{day(m.createdAt)}</p>}
                {m.mine ? (
                  <details className="ml-12 text-right">
                    <summary className="cursor-pointer list-none rounded-2xl [&::-webkit-details-marker]:hidden">
                      <span className="sr-only">You: </span>
                      <span className={`${bubble} rounded-br-md`} style={{ background: `var(--${member.color}-solid)`, color: 'var(--on-solid)' }}>{m.body}</span>
                      <span className="block text-sm text-muted">{pacificTime(m.createdAt)}</span>
                    </summary>
                    <ActionForm action={deleteMessageAction} confirm="Delete this message for everyone?">
                      <input type="hidden" name="id" value={m.id} />
                      <button className={`${secondary} mt-1`}>Delete message</button>
                    </ActionForm>
                  </details>
                ) : (
                  <div className="mr-8 flex items-end gap-2">
                    <Avatar name={m.from} color={m.color} size="sm" className="mb-5" />
                    <div className="min-w-0">
                      {!person && !grouped && <b className="block text-sm">{m.from}</b>}
                      <span className={`${bubble} rounded-bl-md bg-quiet`}>{m.body}</span>
                      <span className="block text-sm text-muted">{pacificTime(m.createdAt)}</span>
                    </div>
                  </div>
                )}
              </li>
            )
          })}
        </ol>
      </section>

      <div className="sticky bottom-[var(--bottom-nav)] z-10 -mx-4 bg-ground px-4 pt-2 pb-7 md:mx-0 md:px-0 desk:bottom-0 desk:pb-4">
        <Nudges
          thread={id}
          done=""
          className="-mx-4 mb-2 flex gap-2 overflow-x-auto px-4 whitespace-nowrap md:mx-0 md:px-0 [&>form]:shrink-0"
        />
        <Composer thread={id} to={person?.name ?? 'everyone'} />
      </div>
      <ThreadLive thread={id} lastId={last?.id ?? null} lastIsMine={last?.mine ?? false} />
    </Page>
  )
}
