import type { Metadata } from 'next'
import Link from 'next/link'
import { after } from 'next/server'
import { Avatar } from '@/components/avatar'
import { FamilyActivity } from '@/components/family-activity'
import { Card, Page, panel, primary } from '@/components/ui'
import { Gauge } from '@/components/gauge'
import { AwardIcon, StatusLabel, Verified } from '@/components/icons'
import { PushSettings } from '@/components/push-settings'
import { ScoreHelp } from '@/components/score-help'
import { WeekStrip } from '@/components/week-strip'
import { addDays, confirmDeadline, dayName, longDate, pacificDate, weekDates, weekday, weekStartOf } from '@/lib/time'
import { getUnread } from '@/server/messages'
import { FAMILY } from '@/lib/nudges'
import { chase } from '@/lib/awards'
import { HABIT_POINTS, isVerified, nextSessionPoints } from '@/lib/scoring'
import { getGoals } from '@/server/goals'
import { checkInWeek, getCheckIn } from '@/server/check-ins'
import { syncGoogleIfStale } from '@/server/google'
import { getPushKey } from '@/server/push'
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
  const [week, next, activity, unrated, sent, logged, program, unread, board, pushKey, goals] = await Promise.all([
    getOwnWeek(member.id, thisWeek, now),
    getOwnWeek(member.id, addDays(thisWeek, 7), now),
    getActivity(member.id, now),
    getUnrated(member.id, now),
    checkIn ? getCheckIn(member.id, checkIn) : null,
    typeof loggedId === 'string' && /^[0-9a-f-]{36}$/.test(loggedId) ? getWorkout(member.id, loggedId) : null,
    getNewProgram(member.id, now),
    getUnread(member.id),
    getBoard(member.id, thisWeek, now),
    getPushKey(),
    getGoals(member.id, now),
  ])
  const mine = board.find(m => m.id === member.id)
  const race = mine?.rank ? chase(board, member.id, false) : null
  const upcoming = [...week.planned, ...next.planned].find(p => p.status === 'planned' && p.date >= today)

  const worth = nextSessionPoints(week.facts, upcoming?.targetMinutes ?? null)

  const todo: { href: string; text: string; reward?: string }[] = []
  if (!goals.current) todo.push({ href: '/me/goal', text: 'Set your weekly goal. Until then, it is 150 minutes' })
  if (program) todo.push({ href: '/plan/new?from=tonal', text: `Choose your days for ${program.name}` })
  if (checkIn && !sent?.submittedAt) {
    todo.push({ href: '/check-in', text: 'Send your weekly check-in by Monday at noon', reward: `+${HABIT_POINTS.checkIn}` })
  }
  if (week.facts.unexplained > 0) {
    const n = week.facts.unexplained
    todo.push({ href: '/plan', text: `Move, excuse, or explain ${n} missed ${n === 1 ? 'session' : 'sessions'}`, reward: `+${HABIT_POINTS.explain}` })
  }
  if (weekday(today) >= 3 && next.planned.length > 0 && !next.facts.confirmed && now < confirmDeadline(next.weekStart)) {
    todo.push({ href: `/plan?week=${next.weekStart}`, text: 'Confirm next week by Sunday at 9 p.m.', reward: `+${HABIT_POINTS.confirm}` })
  }
  for (const w of unrated) todo.push({ href: `/workouts/${w.id}`, text: `Rate ${w.title}`, reward: 'Effort' })

  return (
    <Page
      title="Today"
      intro={longDate(today)}
    >
      {logged && (
        <div role="status" className={`${panel} pop border-l-6 border-accent p-5`}>
          <p className="flex items-center gap-2 font-display text-4xl leading-none uppercase"><Verified className="size-8" />Workout saved</p>
          <p className="mt-2 text-lg font-bold">Saved: {logged.workout.title}, {logged.workout.minutes} min.</p>
          <p className="mt-1">
            {logged.match
              ? `It counts toward ${dayName(logged.match.date)}: ${logged.match.title}.`
              : 'It is an extra session, not part of your plan.'}{' '}
            {!isVerified(logged.workout) && 'It is self-reported until someone in the family confirms it.'}
          </p>
          <p className="mt-2 flex gap-6 font-bold underline">
            <Link href="/board" className="inline-flex min-h-12 items-center">See the race</Link>
            <Link href={`/workouts/${logged.workout.id}`} className="inline-flex min-h-12 items-center">Change</Link>
          </p>
        </div>
      )}

      <section aria-label="Up next" className={`${panel} p-5`}>
        {upcoming ? (
          <>
            <div className="flex items-center justify-between gap-3">
              <p className="font-bold text-muted">{upcoming.date === today ? 'Up next, today' : `Up next, ${dayName(upcoming.date)}`}</p>
              {worth !== null && weekStartOf(upcoming.date) === thisWeek && (
                <span className="shrink-0 rounded-full bg-quiet px-3 py-1 text-sm font-bold">{worth}+ points</span>
              )}
            </div>
            <h2 className="mt-2 font-display text-6xl leading-[0.9] break-words uppercase">{upcoming.title}</h2>
            {upcoming.targetMinutes && <p className="mt-2 text-lg font-bold">{upcoming.targetMinutes} minutes</p>}
            <Link href={weekStartOf(upcoming.date) === thisWeek ? `/log?planned=${upcoming.id}` : '/log'} className={`${primary} mt-5`}>
              Log it
            </Link>
          </>
        ) : (
          <>
            <h2 className="font-display text-5xl leading-none uppercase">
              {week.planned.length > 0 ? 'Nothing left this week' : 'Start with a plan'}
            </h2>
            <p className="mt-2 text-muted">
              {week.planned.length > 0
                ? 'Add a plan if you want sessions for next week.'
                : 'Your score measures you against your own plan.'}
            </p>
            <Link href="/plan/new" className={`${primary} mt-5`}>Make a plan</Link>
          </>
        )}
      </section>

      <Card title="Your week" aside={<ScoreHelp className="-my-2 -mr-2" />}>
        <div className="mb-4 flex items-center gap-5">
          <Gauge value={mine?.total ?? 0} color={member.color}>
            <span className="sr-only">Score </span>
            <b className="block font-display text-6xl leading-[0.85] tabular-nums">{mine?.total ?? '–'}</b>
            <span className="text-sm text-muted">of 100</span>
          </Gauge>
          <div className="min-w-0 flex-1 space-y-1.5">
            <p className="font-display text-3xl leading-none">
              {week.facts.planned === 0 ? 'Nothing planned' : `${week.facts.done} of ${week.facts.planned} done`}
            </p>
            {mine && mine.status !== 'Paused' && <p className="font-semibold tabular-nums">{mine.minutes} of {mine.goal} minutes</p>}
            {week.status && <p><StatusLabel status={week.status} /></p>}
            {mine && mine.streak >= 2 && <p className="flex items-center gap-1 font-semibold"><AwardIcon name="streak" />{mine.streak}-week streak</p>}
          </div>
        </div>
        <div style={{ '--person': `var(--${member.color})` } as React.CSSProperties}>
          <WeekStrip days={week.days} dates={weekDates(thisWeek)} today={today} />
        </div>
      </Card>

      {race && (
        <Link href="/board" className="track press flex items-center gap-4 rounded-[var(--round)] p-4">
          <b className="font-display text-7xl leading-[0.8] text-[#ff8a5c] tabular-nums"><span className="sr-only">Rank </span>{mine!.rank}</b>
          <span className="min-w-0 flex-1 text-lg leading-snug font-bold">{race}</span>
          <span aria-hidden="true" className="finish h-12 w-3" />
        </Link>
      )}

      {unread.length > 0 && (
        <section aria-label="From your family">
          <ul className="space-y-3">
            {unread.slice(0, 3).map((m, i) => (
              <li key={m.id} className="pop" style={{ animationDelay: `${i * 0.12}s` }}>
                <Link href={`/messages/${m.thread}`} className="press flex items-center gap-3">
                  <Avatar name={m.from} color={m.color} />
                  <span className={`${panel} min-w-0 rounded-bl-md px-4 py-3 text-lg`}>
                    {m.thread === FAMILY && <span className="block text-sm text-muted">To the family</span>}
                    <span className="line-clamp-3 break-words"><b>{m.from}:</b> {m.body}</span>
                  </span>
                </Link>
              </li>
            ))}
            {unread.length > 3 && (
              <li><Link href="/messages" className="inline-flex min-h-12 items-center font-bold underline">See all {unread.length} new messages</Link></li>
            )}
          </ul>
        </section>
      )}

      {pushKey && <PushSettings publicKey={pushKey} prompt />}

      <Card title="Earn more points">
        {todo.length === 0 && <p className="text-muted">Nothing else to do right now.</p>}
        <ul className="space-y-2">
          {todo.map(q => (
            <li key={q.href + q.text}>
              <Link href={q.href} className="press flex min-h-14 items-center gap-3 rounded-lg bg-quiet px-3 py-2 font-bold">
                <span className="min-w-0 flex-1 leading-snug break-words">{q.text}</span>
                {q.reward && (
                  <span className="shrink-0 rounded-full bg-accent px-3 py-1 text-sm font-bold text-on-accent">
                    {q.reward}<span className="sr-only"> points</span>
                  </span>
                )}
              </Link>
            </li>
          ))}
        </ul>
      </Card>

      <FamilyActivity activity={activity} />
    </Page>
  )
}
