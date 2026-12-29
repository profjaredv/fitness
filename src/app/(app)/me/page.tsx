import type { Metadata } from 'next'
import Link from 'next/link'
import { signOutAction, signOutEverywhereAction, updateProfileAction } from '../actions'
import { ActionForm } from '@/components/action-form'
import { Card, Field, input, Page, secondary } from '@/components/ui'
import { longDate, pacificDate, weekLabel } from '@/lib/time'
import { getTonalConnection } from '@/server/tonal'
import { requireMember } from '@/server/viewer'
import { closeDueWeeks, getHistory } from '@/server/weeks'
import { getRecentWorkouts } from '@/server/workouts'

export const metadata: Metadata = { title: 'Me' }

export default async function MePage() {
  const member = await requireMember()
  await closeDueWeeks(new Date())
  const [history, workouts, tonal] = await Promise.all([
    getHistory(member.id),
    getRecentWorkouts(member.id, 10),
    getTonalConnection(member.id),
  ])

  return (
    <Page title={member.displayName}>
      {member.isAdmin && (
        <Link href="/family" className={`${secondary} w-full bg-surface`}>
          Manage the family
        </Link>
      )}

      <Card title="Weekly scores">
        {history.length === 0 && <p className="text-muted">Your first score appears after your first full week, on Monday at noon.</p>}
        <ul className="divide-y divide-line">
          {history.map(w => (
            <li key={w.id}>
              <Link href={`/board?week=${w.weekStart}`} className="flex min-h-12 items-center justify-between gap-3 py-2">
                <span>
                  {weekLabel(w.weekStart)}
                  <span className="block text-muted">
                    {w.status === 'paused' ? 'Paused' : `${w.done} of ${w.planned} done`}
                    {w.reopenedAt && ', reopened'}
                  </span>
                </span>
                <b className="font-display text-3xl tabular-nums">{w.total ?? '–'}</b>
              </Link>
            </li>
          ))}
        </ul>
      </Card>

      <Card title="Recent workouts">
        {workouts.length === 0 && <p className="text-muted">You have not logged a workout yet.</p>}
        <ul className="divide-y divide-line">
          {workouts.map(w => (
            <li key={w.id}>
              <Link href={`/workouts/${w.id}`} className="block min-h-12 py-2">
                <b className="block break-words">{w.title}</b>
                <span className="text-muted">
                  {longDate(pacificDate(w.startedAt))}, {w.minutes} min{w.rating !== null && `, effort ${w.rating}`}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </Card>

      <Card title="Tonal">
        <Link href="/me/tonal" className="flex min-h-12 items-center justify-between gap-3 font-semibold">
          {tonal === null ? 'Connect Tonal' : tonal.status === 'connected' ? 'Connected' : 'Reconnect Tonal'}
          <span aria-hidden="true">→</span>
        </Link>
      </Card>

      <Card title="Name and privacy">
        <ActionForm action={updateProfileAction} done="Saved." className="space-y-4">
          <Field label="Name on the board">
            <input className={input} name="name" required maxLength={30} defaultValue={member.displayName} />
          </Field>
          <label className="flex min-h-12 items-center gap-3">
            <input type="checkbox" name="showDetails" defaultChecked={member.showDetails} className="size-6 shrink-0 accent-ink" />
            <span>
              <b className="block">Show my workout details</b>
              <span className="text-muted">Lets your family see each workout’s name, minutes, effort, and pounds.</span>
            </span>
          </label>
          <p className="text-muted">
            Your family always sees your plan name, finished sessions, and score. The pounds you lift always count in
            the family total, and your own number shows only if you share details. Your notes, reasons, and check-in
            answers stay private.
          </p>
          <button className={secondary}>Save</button>
        </ActionForm>
      </Card>

      <Card title="Put the board on your phone">
        <p><b>iPhone:</b> open this site in Safari, tap Share, then Add to Home Screen.</p>
        <p className="mt-2"><b>Android:</b> open this site in Chrome, tap the menu, then Add to Home screen.</p>
      </Card>

      <div className="flex flex-wrap gap-3">
        <form action={signOutAction}><button className={secondary}>Sign out</button></form>
        <form action={signOutEverywhereAction}><button className={secondary}>Sign out of all devices</button></form>
      </div>
    </Page>
  )
}
