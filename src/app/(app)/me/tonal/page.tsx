import type { Metadata } from 'next'
import Link from 'next/link'
import { disconnectTonalAction, syncNowAction } from '../../actions'
import { ActionForm } from '@/components/action-form'
import { TonalForm } from '@/components/tonal-form'
import { Card, Page, secondary } from '@/components/ui'
import { hasTokenKey } from '@/lib/tonal/token-box'
import { longDate, pacificDate, pacificTime } from '@/lib/time'
import { getTonalConnection, getTonalSettings } from '@/server/tonal'
import { requireMember } from '@/server/viewer'

export const metadata: Metadata = { title: 'Tonal' }

export default async function TonalPage() {
  const member = await requireMember()
  const [connection, settings] = await Promise.all([getTonalConnection(member.id), getTonalSettings(new Date())])
  const ready = settings.enabled && hasTokenKey()

  return (
    <Page title="Tonal">
      {connection && (
        <Card title={connection.status === 'connected' ? 'Connected' : 'Reconnect Tonal'}>
          {connection.status === 'connected' ? (
            <>
              <p>Workouts arrive every night at 2 a.m. Pacific. Rate each one on the Today screen so that it earns effort points.</p>
              <p className="mt-2 text-muted">
                {connection.lastSyncedAt
                  ? `Last synced ${longDate(pacificDate(connection.lastSyncedAt))} at ${pacificTime(connection.lastSyncedAt)} Pacific.`
                  : 'Not synced yet.'}
              </p>
              {connection.failed && <p className="mt-2 font-semibold">The last sync did not finish. Your saved workouts are safe.</p>}
            </>
          ) : (
            <p>Tonal ended the connection. Enter your password again, or keep logging by hand.</p>
          )}
          <div className="mt-3 flex flex-wrap items-start gap-3">
            {connection.status === 'connected' && ready && (
              <ActionForm action={syncNowAction} done="Synced.">
                <button className={secondary}>Sync now</button>
              </ActionForm>
            )}
            <ActionForm action={disconnectTonalAction} confirm="Disconnect Tonal? The saved token is deleted right away.">
              <button className={secondary}>Disconnect</button>
            </ActionForm>
          </div>
          {connection.status === 'connected' && ready && (
            <p className="mt-3 text-muted">A sync can take a minute. It reads your last 14 days, once every 15 minutes at most.</p>
          )}
        </Card>
      )}

      {connection?.status !== 'connected' && (
        <>
          <Card title="Before you connect">
            <ul className="list-disc space-y-2 pl-5">
              <li>This is an unofficial connection. Tonal does not offer or support it, and it can stop working.</li>
              <li>Tonal’s terms may not allow it, and Tonal could act against your account.</li>
              <li>Your password goes to Tonal once and is not saved. The board keeps an encrypted token instead.</li>
              <li>Do not connect an account that belongs to anyone under 15.</li>
              <li>You can skip this. Google Health also verifies workouts, or a family member can confirm what you log.</li>
            </ul>
          </Card>
          <Card title="Your Tonal account">
            {ready ? (
              <TonalForm />
            ) : (
              <p>{settings.enabled ? 'Tonal is not set up on this board yet.' : 'The admin has turned Tonal off.'}</p>
            )}
          </Card>
        </>
      )}
      <Link href="/me" className="inline-flex min-h-12 items-center font-semibold underline">
        Back to Me
      </Link>
    </Page>
  )
}
