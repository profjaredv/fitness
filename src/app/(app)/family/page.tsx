import type { Metadata } from 'next'
import { addMemberAction, closeWeekAction, emailInviteAction, removeMemberAction, reopenWeekAction, setTonalEnabledAction } from '../actions'
import { InviteLink } from '@/components/invite-link'
import { ActionForm } from '@/components/action-form'
import { Card, Field, input, Page, primary, secondary } from '@/components/ui'
import { pacificDate, pacificInput, shortDate, weekLabel } from '@/lib/time'
import { listMembers } from '@/server/members'
import { getTonalSettings } from '@/server/tonal'
import { requireAdmin } from '@/server/viewer'
import { closeDueWeeks, getHistory } from '@/server/weeks'

export const metadata: Metadata = { title: 'Family' }

export default async function FamilyPage() {
  const admin = await requireAdmin()
  const now = new Date()
  await closeDueWeeks(now)
  const [members, tonal] = await Promise.all([listMembers(), getTonalSettings(now)])
  const histories = await Promise.all(members.map(m => getHistory(m.id)))

  return (
    <Page title="Family" intro="Only the admin can see this screen.">
      {members.map((m, i) => {
        const weeks = histories[i]!
        const closed = weeks.filter(w => w.status === 'locked' || w.status === 'paused')
        return (
          <Card key={m.id} title={m.name}>
            {m.email && <p className="break-all">{m.email}</p>}
            <p className="text-muted">
              {m.isAdmin && 'Admin. '}
              {m.signedIn ? 'Has signed in.' : 'Has not signed in yet.'}{' '}
              {m.tonal === 'connected' ? 'Tonal is connected.' : m.tonal ? 'Tonal needs to be reconnected.' : 'Tonal is not connected.'}
              {m.tonalSyncedAt && ` Last synced ${shortDate(pacificDate(m.tonalSyncedAt))}.`}
              {m.tonalError && ` The last sync failed at ${m.tonalError}.`}
            </p>
            {!m.signedIn && (
              <div className="mt-3 space-y-3">
                <InviteLink memberId={m.id} name={m.name} />
                {m.email && (
                  <ActionForm action={emailInviteAction} done="Invite sent.">
                    <input type="hidden" name="id" value={m.id} />
                    <button className={`${secondary} w-full`} aria-label={`Email the invite to ${m.name}`}>Email the invite</button>
                  </ActionForm>
                )}
              </div>
            )}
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
      <Card title="Tonal for everyone">
        <p>
          {tonal.enabled
            ? 'Tonal is on. Turning it off stops all contact with Tonal. Logging by hand keeps working.'
            : 'Tonal is off. The board does not contact Tonal, and everyone can log by hand.'}
        </p>
        {tonal.enabled && tonal.blockedUntil && (
          <p className="mt-2 font-semibold">
            Tonal refused a request, so the board is waiting until {pacificInput(tonal.blockedUntil).replace('T', ' at ')} Pacific.
          </p>
        )}
        <div className="mt-3">
          <ActionForm action={setTonalEnabledAction}>
            <input type="hidden" name="on" value={tonal.enabled ? 'no' : 'yes'} />
            <button className={secondary}>{tonal.enabled ? 'Turn Tonal off' : 'Turn Tonal on'}</button>
          </ActionForm>
        </div>
      </Card>
      {members.length < 6 && (
        <Card title="Add a person">
          <ActionForm key={members.length} action={addMemberAction} className="space-y-4">
            <Field label="Name">
              <input className={input} name="name" required maxLength={30} />
            </Field>
            <Field label="Email address, optional">
              <input className={input} name="email" type="email" autoComplete="off" />
            </Field>
            <p className="text-muted">After you add them, get an invite link to text them. They can enter their own email address.</p>
            <button className={primary}>Add person</button>
          </ActionForm>
        </Card>
      )}
    </Page>
  )
}
