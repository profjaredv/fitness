import type { Metadata } from 'next'
import { sendCheckInAction } from '../actions'
import { ActionForm } from '@/components/action-form'
import { PlannedRow } from '@/components/planned-row'
import { Card, Field, input, Page, primary } from '@/components/ui'
import { pacificDate, weekLabel } from '@/lib/time'
import { checkInWeek, getCheckIn } from '@/server/check-ins'
import { passesLeft } from '@/server/plans'
import { requireMember } from '@/server/viewer'
import { getOwnWeek } from '@/server/weeks'

export const metadata: Metadata = { title: 'Check-in' }

export default async function CheckInPage() {
  const member = await requireMember()
  const now = new Date()
  const today = pacificDate(now)
  const start = checkInWeek(now)
  if (!start) {
    return (
      <Page title="Check-in">
        <Card>
          <p>Check-in opens on Sunday and closes on Monday at noon.</p>
        </Card>
      </Page>
    )
  }
  const [week, sent] = await Promise.all([getOwnWeek(member.id, start, now), getCheckIn(member.id, start)])
  const missed = week.planned.filter(p => p.status === 'planned' && p.date < today)
  const passes = await Promise.all(missed.map(p => passesLeft(member.id, p.date)))

  return (
    <Page title="Check-in" intro={weekLabel(start)}>
      {missed.length > 0 && (
        <div style={{ '--person': `var(--${member.color})` } as React.CSSProperties}>
          <Card title="First, your missed sessions">
            <p className="text-muted">Move, excuse, or explain each one to earn 8 points.</p>
            {missed.map((p, i) => (
              <PlannedRow reported={false} key={p.id} planned={p} today={today} isOpen={week.isOpen} passes={passes[i]!} />
            ))}
          </Card>
        </div>
      )}
      <Card title={sent?.submittedAt ? 'Your check-in is sent' : 'Two questions'}>
        <ActionForm action={sendCheckInAction} className="space-y-4">
          <input type="hidden" name="week" value={start} />
          <Field label="What went well?">
            <textarea className={`${input} py-2`} name="wentWell" rows={3} required maxLength={1000} defaultValue={sent?.wentWell ?? ''} />
          </Field>
          <Field label="What will you change?">
            <textarea className={`${input} py-2`} name="changeNextWeek" rows={3} required maxLength={1000} defaultValue={sent?.changeNextWeek ?? ''} />
          </Field>
          <p className="text-muted">Only you can read your answers. Sending them by Monday at noon earns 4 points.</p>
          <button className={primary}>{sent?.submittedAt ? 'Update check-in' : 'Send check-in'}</button>
        </ActionForm>
      </Card>
    </Page>
  )
}
