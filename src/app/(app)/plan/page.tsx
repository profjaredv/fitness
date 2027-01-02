import type { Metadata } from 'next'
import Link from 'next/link'
import { addPlannedAction, clearLeftoversAction, confirmWeekAction, copyWeekAction, endPlanAction, followProgramAction, setRecoveryAction } from '../actions'
import { ActionForm } from '@/components/action-form'
import { PathDay } from '@/components/path-day'
import { PlannedRow } from '@/components/planned-row'
import { Card, Field, input, kinds, Page, primary, secondary } from '@/components/ui'
import { WeekNav } from '@/components/week-nav'
import { addDays, confirmDeadline, dayName, isDate, pacificDate, shortDate, weekDates, weeksBetween, weekStartOf } from '@/lib/time'
import { getLeftovers, getPlans, getProgramUpdates, passesLeft } from '@/server/plans'
import { getNewProgram, refreshNames } from '@/server/sync'
import { requireMember } from '@/server/viewer'
import { getOwnWeek } from '@/server/weeks'

export const metadata: Metadata = { title: 'Plan' }

export default async function PlanPage({ searchParams }: { searchParams: Promise<{ week?: string }> }) {
  const member = await requireMember()
  const now = new Date()
  const today = pacificDate(now)
  const current = weekStartOf(today)
  const asked = (await searchParams).week
  const start = typeof asked === 'string' && isDate(asked) ? weekStartOf(asked) : current
  const dates = weekDates(start)

  await refreshNames(member.id, now)
  const [week, plans, program, updates, leftovers, ...passes] = await Promise.all([
    getOwnWeek(member.id, start, now),
    getPlans(member.id),
    getNewProgram(member.id, now),
    getProgramUpdates(member.id, now),
    getLeftovers(member.id, now),
    ...dates.map(d => passesLeft(member.id, d)),
  ])
  const { planned, facts } = week
  const isNext = start === addDays(current, 7)
  const notStarted = today < start

  return (
    <Page title="Plan" nav={<WeekNav path="/plan" week={start} current={current} />}>
      <div style={{ '--person': `var(--${member.color})` } as React.CSSProperties}>
        <Card title={planned.length === 0 ? 'No sessions this week' : `${facts.done} of ${facts.planned} done`}>
          <ol>
            {dates.map((date, i) => {
              const rows = planned.filter(p => p.date === date)
              return (
                <PathDay key={date} index={i} date={date} state={week.days[i]!} today={date === today} runner={{ name: member.displayName, color: member.color }}>
                  {rows.map(p => (
                    <PlannedRow key={p.id} planned={p} today={today} isOpen={week.isOpen} passes={passes[i]!} reported={week.reported.has(p.id)} />
                  ))}
                </PathDay>
              )
            })}
          </ol>
          <p className="flex items-center gap-3 text-muted">
            <span aria-hidden="true" className="flex w-24 shrink-0 justify-center"><span className="finish size-8 rounded-full border-2 border-ink" /></span>
            {week.status === 'Done' ? 'Every session is done.' : 'Finish them all for a perfect week.'}
          </p>
        </Card>
      </div>

      {isNext && planned.length > 0 && (
        <Card title={facts.confirmed ? 'Next week is confirmed' : 'Confirm next week'}>
          {facts.confirmed ? (
            <p>You earned the 8 points. You can still change the week until it starts.</p>
          ) : now < confirmDeadline(start) ? (
            <ActionForm action={confirmWeekAction}>
              <input type="hidden" name="week" value={start} />
              <p className="mb-3">Confirm by Sunday at 9 p.m. to earn 8 points.</p>
              <button className={primary}>Confirm next week</button>
            </ActionForm>
          ) : (
            <p>The deadline was Sunday at 9 p.m.</p>
          )}
        </Card>
      )}

      {notStarted && (
        <Card title="Change this week">
          <details>
            <summary className="flex min-h-12 cursor-pointer items-center font-semibold underline">Add a session</summary>
            <ActionForm action={addPlannedAction} className="space-y-3 pt-2 pb-4">
              <Field label="Name">
                <input className={input} name="title" required maxLength={60} />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Type">
                  <select className={input} name="kind" defaultValue={plans[0]?.kind ?? 'run'}>
                    {kinds.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select>
                </Field>
                <Field label="Day">
                  <select className={input} name="date">
                    {dates.map(d => <option key={d} value={d}>{dayName(d)}</option>)}
                  </select>
                </Field>
              </div>
              <Field label="Minutes, optional">
                <input className={input} name="minutes" type="number" inputMode="numeric" min={1} max={600} />
              </Field>
              <button className={secondary}>Add session</button>
            </ActionForm>
          </details>
          <ActionForm
            action={copyWeekAction}
            confirm={planned.length > 0 ? 'Replace the sessions in this week with a copy of the week before?' : undefined}
          >
            <input type="hidden" name="week" value={addDays(start, -7)} />
            <button className="min-h-12 font-semibold underline">Copy the week before</button>
          </ActionForm>
          <ActionForm action={setRecoveryAction}>
            <input type="hidden" name="week" value={start} />
            <input type="hidden" name="on" value={facts.isRecovery ? 'no' : 'yes'} />
            <button className="min-h-12 text-left font-semibold underline">
              {facts.isRecovery ? 'Stop using this as a recovery week' : 'Make this a recovery week'}
            </button>
            <p className="text-muted">
              {facts.isRecovery
                ? 'This is a recovery week, so it takes 40% less effort to earn the effort points.'
                : 'It takes 40% less effort to earn the effort points. You can use one in any 4 weeks.'}
            </p>
          </ActionForm>
        </Card>
      )}

      {leftovers.map(p => (
        <Card key={p.id} title={`${p.name} has ended`}>
          <p className="mb-3">{p.count === 1 ? 'One upcoming session is' : `${p.count} upcoming sessions are`} still on your plan.</p>
          <ActionForm action={clearLeftoversAction}>
            <input type="hidden" name="id" value={p.id} />
            <button className={secondary}>Remove {p.count === 1 ? 'it' : 'them'}</button>
          </ActionForm>
        </Card>
      ))}

      {updates.map(p => (
        <Card key={p.id} title={`${p.name} workouts`}>
          <p className="mb-3">Tonal’s own workout names and minutes are ready for this plan. Your days stay the same.</p>
          <ActionForm action={followProgramAction}>
            <input type="hidden" name="id" value={p.id} />
            <button className={primary}>Use Tonal’s workouts</button>
          </ActionForm>
        </Card>
      ))}

      {program && (
        <Card title="Found on Tonal">
          <p className="mb-3">You are doing {program.name}. Choose your days to add it to the board.</p>
          <Link href="/plan/new?from=tonal" className={primary}>Set up this plan</Link>
        </Card>
      )}

      <Card title="Your plans">
        {plans.length === 0 && <p className="text-muted">You have no plans yet.</p>}
        <ul className="divide-y divide-line">
          {plans.map(p => {
            const n = weeksBetween(p.startDate, current) + 1
            return (
              <li key={p.id} className="flex items-center justify-between gap-3 py-2">
                <span className="min-w-0 break-words">
                  <b className="block">{p.name}</b>
                  <span className="text-muted">
                    {n < 1 ? `Starts ${shortDate(p.startDate)}` : n > p.weeks ? 'Finished' : `Week ${n} of ${p.weeks}`}
                    {p.coach && `, with ${p.coach}`}
                  </span>
                </span>
                <ActionForm action={endPlanAction} confirm={`End ${p.name}? Its upcoming sessions are removed, today’s included. Finished and missed ones stay.`}>
                  <input type="hidden" name="id" value={p.id} />
                  <button className={secondary} aria-label={`End ${p.name}`}>End</button>
                </ActionForm>
              </li>
            )
          })}
        </ul>
        <Link href="/plan/new" className={`${secondary} mt-3 w-full`}>New plan</Link>
        {!plans.some(p => p.kind === 'stretch') && (
          <Link href="/plan/new?from=bend" className={`${secondary} mt-3 w-full`}>Plan stretches with Bend</Link>
        )}
      </Card>
    </Page>
  )
}
