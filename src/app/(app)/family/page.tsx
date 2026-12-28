import type { Metadata } from 'next'
import { addMemberAction, closeWeekAction, removeMemberAction, reopenWeekAction } from '../actions'
import { ActionForm } from '@/components/action-form'
import { Card, Field, input, Page, primary, secondary } from '@/components/ui'
import { weekLabel } from '@/lib/time'
import { listMembers } from '@/server/members'
import { requireAdmin } from '@/server/viewer'
import { closeDueWeeks, getHistory } from '@/server/weeks'

export const metadata: Metadata = { title: 'Family' }

export default async function FamilyPage() {
  const admin = await requireAdmin()
  await closeDueWeeks(new Date())
  const members = await listMembers()
  const histories = await Promise.all(members.map(m => getHistory(m.id)))

  return (
    <Page title="Family" intro="Only the admin can see this screen.">
      {members.map((m, i) => {
        const weeks = histories[i]!
        const closed = weeks.filter(w => w.status === 'locked' || w.status === 'paused')
        return (
          <Card key={m.id} title={m.name}>
            <p className="break-all">{m.email}</p>
            <p className="text-muted">
              {m.isAdmin && 'Admin. '}
              {m.signedIn ? 'Has signed in.' : 'Has not signed in yet.'}
            </p>
            {weeks
              .filter(w => w.status === 'reopened')
              .map(w => (
                <ActionForm key={w.id} action={closeWeekAction} className="mt-3 flex flex-wrap items-center gap-3">
                  <input type="hidden" name="id" value={m.id} />
                  <input type="hidden" name="week" value={w.weekStart} />
                  <span>{weekLabel(w.weekStart)} is open for changes.</span>
                  <button className={secondary}>Close it again</button>
                </ActionForm>
              ))}
            {closed.length > 0 && (
              <ActionForm action={reopenWeekAction} className="mt-3 flex items-end gap-3">
                <input type="hidden" name="id" value={m.id} />
                <div className="min-w-0 flex-1">
                  <Field label="Reopen a week">
                    <select className={input} name="week">
                      {closed.map(w => <option key={w.id} value={w.weekStart}>{weekLabel(w.weekStart)}</option>)}
                    </select>
                  </Field>
                </div>
                <button className={secondary}>Reopen</button>
              </ActionForm>
            )}
            {m.id !== admin.id && (
              <div className="mt-3">
                <ActionForm
                  action={removeMemberAction}
                  confirm={`Remove ${m.name}? They are signed out right away and leave the board.`}
                >
                  <input type="hidden" name="id" value={m.id} />
                  <button className={secondary} aria-label={`Remove ${m.name}`}>Remove</button>
                </ActionForm>
              </div>
            )}
          </Card>
        )
      })}
      {members.length < 6 && (
        <Card title="Add a person">
          <ActionForm key={members.length} action={addMemberAction} className="space-y-4">
            <Field label="Name">
              <input className={input} name="name" required maxLength={30} />
            </Field>
            <Field label="Email address">
              <input className={input} name="email" type="email" required autoComplete="off" />
            </Field>
            <p className="text-muted">No invitation is sent. Give them this site’s address, and they sign in with this email.</p>
            <button className={primary}>Add person</button>
          </ActionForm>
        </Card>
      )}
    </Page>
  )
}
