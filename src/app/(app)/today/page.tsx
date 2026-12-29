import type { Metadata } from 'next'
import Link from 'next/link'
import { after } from 'next/server'
import { FamilyActivity } from '@/components/board'
import { Card, Page, primary } from '@/components/ui'
import { StatusLabel } from '@/components/icons'
import { WeekStrip } from '@/components/week-strip'
import { addDays, confirmDeadline, dayName, longDate, pacificDate, weekDates, weekday, weekStartOf } from '@/lib/time'
import { getCheers } from '@/server/cheers'
import { chase } from '@/lib/awards'
import { isVerified } from '@/lib/scoring'
import { checkInWeek, getCheckIn } from '@/server/check-ins'
import { syncGoogleIfStale } from '@/server/google'
import { getNewProgram } from '@/server/sync'
import { requireMember } from '@/server/viewer'
import { getActivity, getBoard, getOwnWeek } from '@/server/weeks'
import { getUnrated, getWorkout } from '@/server/workouts'

export const metadata: Metadata = { title: 'Today' }

export default async function TodayPage({ searchParams }: { searchParams: Promise<{ logged?: string }> }) {
  const member = await requireMember()
  const now = new Date()
  const today = pacificDate(now)
  const thisWeek = weekStartOf(today)
  const checkIn = checkInWeek(now)
  const loggedId = (await searchParams).logged

  after(() => syncGoogleIfStale(member.id, new Date()))
  const [week, next, activity, unrated, sent, logged, program, cheers, board] = await Promise.all([
    getOwnWeek(member.id, thisWeek, now),
    getOwnWeek(member.id, addDays(thisWeek, 7), now),
    getActivity(member.id, now),
    getUnrated(member.id, now),
    checkIn ? getCheckIn(member.id, checkIn) : null,
    typeof loggedId === 'string' && /^[0-9a-f-]{36}$/.test(loggedId) ? getWorkout(member.id, loggedId) : null,
    getNewProgram(member.id, now),
    getCheers(member.id, now),
    getBoard(member.id, thisWeek, now),
  ])
  const mine = board.find(m => m.id === member.id)
  const race = mine?.rank ? chase(board, member.id, false) : null
  const upcoming = [...week.planned, ...next.planned].find(p => p.status === 'planned' && p.date >= today)

  const todo: { href: string; text: string }[] = []
  if (program) todo.push({ href: '/plan/new?from=tonal', text: `Choose your days for ${program.name}` })
  if (checkIn && !sent?.submittedAt) todo.push({ href: '/check-in', text: 'Send your weekly check-in by Monday at noon' })
  if (week.facts.unexplained > 0) {
    const n = week.facts.unexplained
    todo.push({ href: '/plan', text: `Move, excuse, or explain ${n} missed ${n === 1 ? 'session' : 'sessions'}` })
  }
  if (weekday(today) >= 3 && next.planned.length > 0 && !next.facts.confirmed && now < confirmDeadline(next.weekStart)) {
    todo.push({ href: `/plan?week=${next.weekStart}`, text: 'Confirm next week by Sunday at 9 p.m.' })
  }
  for (const w of unrated) todo.push({ href: `/workouts/${w.id}`, text: `Rate ${w.title}` })

  return (
    <Page title="Today" intro={longDate(today)}>
      {logged && (
        <div role="status" className="rounded-[var(--round)] border-2 border-ink bg-surface p-4">
          <p className="font-semibold">Saved: {logged.workout.title}, {logged.workout.minutes} min.</p>
          <p>
            {logged.match
              ? `It counts toward ${dayName(logged.match.date)}: ${logged.match.title}.`
              : 'It is an extra session, not part of your plan.'}{' '}
            {!isVerified(logged.workout) && 'It is self-reported until someone in the family confirms it. '}
            <Link href={`/workouts/${logged.workout.id}`} className="inline-block py-3 font-semibold underline">
              Change
            </Link>
          </p>
        </div>
      )}

      <Card>
        {upcoming ? (
          <>
            <p className="text-muted">{upcoming.date === today ? 'Up next, today' : `Up next, ${dayName(upcoming.date)}`}</p>
            <h2 className="mt-1 font-display text-4xl leading-none font-extrabold break-words">{upcoming.title}</h2>
            {upcoming.targetMinutes && <p className="mt-2 text-lg">{upcoming.targetMinutes} minutes</p>}
            <Link
              href={weekStartOf(upcoming.date) === thisWeek ? `/log?planned=${upcoming.id}` : '/log'}
              className={`${primary} mt-4`}
            >
              Log it
            </Link>
          </>
        ) : (
          <>
            <h2 className="font-display text-3xl leading-tight font-extrabold">
              {week.planned.length > 0 ? 'Nothing left this week' : 'Start with a plan'}
            </h2>
            <p className="mt-2 text-muted">
              {week.planned.length > 0
                ? 'Add a plan if you want sessions for next week.'
                : 'Your score measures you against your own plan.'}
            </p>
            <Link href="/plan/new" className={`${primary} mt-4`}>
              Make a plan
            </Link>
          </>
        )}
      </Card>

      {race && (
        <Link href="/board" className="flex items-center gap-4 rounded-[var(--round)] bg-accent p-4 text-on-accent">
          <b className="font-display text-5xl leading-none font-extrabold tabular-nums"><span className="sr-only">Rank </span>{mine!.rank}</b>
          <span className="min-w-0 flex-1 text-lg leading-snug font-semibold">
            {race}
            {mine!.streak >= 2 && <span className="block text-base font-normal">You are on a {mine!.streak}-week streak.</span>}
          </span>
          <span aria-hidden="true">→</span>
        </Link>
      )}

      {cheers.length > 0 && (
        <Card title="From your family">
          <ul className="space-y-2">
            {cheers.map(c => (
              <li key={c.id} className="flex items-center gap-3 text-lg">
                <span aria-hidden="true" className="size-4 shrink-0 rounded-full" style={{ background: `var(--${c.color})` }} />
                <span className="min-w-0 break-words"><b>{c.from}:</b> {c.text}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {todo.length > 0 && (
        <Card title="To do">
          <ul className="divide-y divide-line">
            {todo.map(t => (
              <li key={t.href + t.text}>
                <Link href={t.href} className="flex min-h-12 items-center justify-between gap-3 py-2 font-semibold">
                  {t.text}
                  <span aria-hidden="true">→</span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card title="Your week">
        <div style={{ '--person': `var(--${member.color})` } as React.CSSProperties}>
          <WeekStrip days={week.days} dates={weekDates(thisWeek)} today={today} />
        </div>
        <p className="mt-3 flex flex-wrap items-center gap-x-3">
          {week.status && <StatusLabel status={week.status} />}
          <span className="text-muted">
            {week.facts.planned === 0 ? 'Nothing planned' : `${week.facts.done} of ${week.facts.planned} done`}
          </span>
        </p>
      </Card>

      <div className="rounded-[var(--round)] bg-surface p-4">
        <FamilyActivity activity={activity} />
      </div>
    </Page>
  )
}
