import type { Metadata } from 'next'
import Link from 'next/link'
import { signOutAction, signOutEverywhereAction, updateProfileAction } from '../actions'
import { ActionForm } from '@/components/action-form'
import { PushSettings } from '@/components/push-settings'
import { SyncAll } from '@/components/sync-all'
import { TrophyShelf } from '@/components/trophy-shelf'
import { Card, Field, input, Page, panel, secondary } from '@/components/ui'
import { levelFor, trophies } from '@/lib/awards'
import { longDate, pacificDate, pacificTime, weekLabel } from '@/lib/time'
import { WorkoutList } from '@/components/workout-list'
import { getGoals } from '@/server/goals'
import { getGoogleConnection } from '@/server/google'
import { getPushKey } from '@/server/push'
import { getTonalConnection } from '@/server/tonal'
import { requireMember } from '@/server/viewer'
import { closeDueWeeks, getCareer, getHistory } from '@/server/weeks'
import { getRecentWorkouts } from '@/server/workouts'

export const metadata: Metadata = { title: 'Me' }

type App = { connection: { status: string; lastSyncedAt: Date | null } | null; about: string }
function synced({ connection, about }: App) {
  if (!connection) return about
  if (!connection.lastSyncedAt) return 'Not synced yet'
  return `Last synced ${longDate(pacificDate(connection.lastSyncedAt))} at ${pacificTime(connection.lastSyncedAt)}`
}

export default async function MePage() {
  const member = await requireMember()
  await closeDueWeeks(new Date())
  const [history, workouts, tonal, google, career, pushKey, goals] = await Promise.all([
    getHistory(member.id),
    getRecentWorkouts(member.id, 3),
    getTonalConnection(member.id),
    getGoogleConnection(member.id),
    getCareer(member.id),
    getPushKey(),
    getGoals(member.id, new Date()),
  ])
  const { level, into, size } = levelFor(career.points)
  const apps = [
    { name: 'Google Health', href: '/me/google', connection: google, about: 'Runs, stretches, and other workouts from your watch or phone' },
    { name: 'Tonal', href: '/me/tonal', connection: tonal, about: 'Tonal workouts and programs' },
  ]
  const facts = [
    [career.workouts, career.workouts === 1 ? 'workout' : 'workouts'], [career.streak, 'best streak'], [career.wins, career.wins === 1 ? 'win' : 'wins'],
  ] as const

  return (
    <Page title={member.displayName}>
      <section aria-label="Level and totals" className={`${panel} overflow-hidden`}>
        <div className="p-4 pb-5">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="font-display text-5xl leading-none uppercase">Level {level}</h2>
            <p className="font-semibold text-muted">{size - into} points to level {level + 1}</p>
          </div>
          <div aria-hidden="true" className="mt-3 h-3 overflow-hidden rounded-full bg-quiet">
            <div className="h-full rounded-full" style={{ width: `${(into / size) * 100}%`, background: `var(--${member.color}-solid)` }} />
          </div>
        </div>
        <dl className="grid grid-cols-3 divide-x divide-line border-t border-line py-3 text-center">
          {facts.map(([value, label]) => (
            <div key={label} className="flex flex-col-reverse px-1">
              <dt className="text-sm text-muted">{label}</dt>
              <dd className="font-display text-5xl leading-none tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      </section>

      <Card title="Your apps">
        {(google?.status === 'connected' || tonal?.status === 'connected') && <SyncAll />}
        <ul className="mt-2 divide-y divide-line">
          {apps.map(a => (
            <li key={a.name}>
              <Link href={a.href} className="flex min-h-14 items-center justify-between gap-3 py-2">
                <span className="min-w-0">
                  <b className="block">{a.connection ? a.name : `Connect ${a.name}`}</b>
                  <span className="text-muted">{a.connection?.status === 'reconnect_needed' ? 'Needs to be connected again' : synced(a)}</span>
                </span>
                <span aria-hidden="true">→</span>
              </Link>
            </li>
          ))}
        </ul>
      </Card>

      <Card title="Weekly goal">
        <Link href="/me/goal" className="flex min-h-12 items-center justify-between gap-3 font-semibold">
          <span className="min-w-0 break-words">
            {goals.current ? `${goals.current.minutes} minutes a week` : 'Set your goal'}
            {member.purpose && <span className="block font-normal text-muted">{member.purpose}</span>}
            {goals.next && <span className="block font-normal text-muted">{goals.next.minutes} minutes from next Monday</span>}
          </span>
          <span aria-hidden="true">→</span>
        </Link>
      </Card>

      <TrophyShelf trophies={trophies(career)} />

      {member.isAdmin && (
        <Link href="/family" className={`${secondary} w-full`}>
          Manage the family
        </Link>
      )}

      <Card title="My activities">
        {workouts.length === 0 && <p className="text-muted">You have not logged a workout yet.</p>}
        <WorkoutList workouts={workouts} />
        {workouts.length > 0 && (
          <Link href="/me/activities" className={`${secondary} mt-3 w-full`}>See all my activities</Link>
        )}
      </Card>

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
                <b className="font-display text-4xl tabular-nums">{w.total ?? '–'}</b>
              </Link>
            </li>
          ))}
        </ul>
      </Card>

      {pushKey && <PushSettings publicKey={pushKey} />}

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
            Your family always sees your planned sessions, which ones are done or self-reported, your score, and your total minutes against your weekly goal. The pounds you lift always count in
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
