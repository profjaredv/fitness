import type { Metadata } from 'next'
import Link from 'next/link'
import { disconnectGoogleAction, syncGoogleNowAction } from '../../actions'
import { ActionForm } from '@/components/action-form'
import { Card, Page, primary, secondary } from '@/components/ui'
import { longDate, pacificDate, pacificTime } from '@/lib/time'
import { getGoogleConnection, googleReady } from '@/server/google'
import { requireMember } from '@/server/viewer'
import type { GoogleReport } from '@/db/schema'

export const metadata: Metadata = { title: 'Google Health' }

const problems: Record<string, string> = {
  again: 'That took too long or started in another browser. Try connecting again.',
  denied: 'Google Health was not connected, because the permission was not given.',
  permission: 'Tick the box for activity and fitness data on Google’s screen, then try again.',
  failed: 'Google did not finish the connection. Try again later.',
}

const when = (at: string) => `${longDate(pacificDate(new Date(at)))} at ${pacificTime(new Date(at))}`

/** Shows what Google sent, so that a missing workout can be traced. */
function Report({ report: r }: { report: GoogleReport }) {
  return (
    <Card title="What Google sent last time">
      <p>
        {r.received === 0
          ? 'No workouts from the last 14 days.'
          : `${r.received} ${r.received === 1 ? 'workout' : 'workouts'} from the last 14 days, ${r.added} new.`}
      </p>
      {r.newest && <p className="mt-2">The newest is {r.newest.title}, {when(r.newest.at)}.</p>}
      {r.newest?.type && (
        <p className="text-sm break-words text-muted">
          Google calls it {r.newest.type}{r.newest.app ? `, from ${r.newest.app}` : ', and does not say which app it came from'}.
        </p>
      )}
      {r.unreadable > 0 && (
        <p className="mt-2 font-semibold">
          {r.unreadable} could not be read{r.field && ` because of ${r.field}`}. Tell the admin.
        </p>
      )}
      <p className="mt-2 text-muted">
        If a workout shows in the Google Health app but not here, Google has not shared it with the board yet. Open the
        Google Health app, wait a few minutes, and sync again.
      </p>
    </Card>
  )
}

export default async function GooglePage({ searchParams }: { searchParams: Promise<{ problem?: string }> }) {
  const member = await requireMember()
  const connection = await getGoogleConnection(member.id)
  const { problem } = await searchParams
  const message = typeof problem === 'string' && Object.hasOwn(problems, problem) ? problems[problem] : null
  const connected = connection?.status === 'connected'
  const ready = googleReady()

  return (
    <Page title="Google Health">
      {message && !connected && (
        <div role="alert" className="rounded-[var(--round)] border-2 border-ink bg-surface p-4 font-semibold">{message}</div>
      )}
      {connection && (
        <Card title={connected ? 'Connected' : 'Reconnect Google Health'}>
          {connected ? (
            <>
              <p>Workouts arrive when you open the board and every night. Rate each one on the Today screen.</p>
              <p className="mt-2 text-muted">
                {connection.lastSyncedAt
                  ? `Last synced ${longDate(pacificDate(connection.lastSyncedAt))} at ${pacificTime(connection.lastSyncedAt)} Pacific.`
                  : 'Not synced yet.'}
              </p>
              {connection.error && (
                <p className="mt-2 font-semibold">
                  The last sync did not finish. Your saved workouts are safe. It stopped at {connection.error}.
                </p>
              )}
            </>
          ) : (
            <p>Google ended the connection. Connect again to keep your workouts verified.</p>
          )}
          <div className="mt-3 flex flex-wrap items-start gap-3">
            {connected && ready && (
              <ActionForm action={syncGoogleNowAction} done="Synced.">
                <button className={secondary}>Sync now</button>
              </ActionForm>
            )}
            <ActionForm action={disconnectGoogleAction} confirm="Disconnect Google Health? Workouts already on the board stay.">
              <button className={secondary}>Disconnect</button>
            </ActionForm>
          </div>
        </Card>
      )}

      {connected && connection.report && <Report report={connection.report} />}

      {!connected && (
        <Card title={connection ? undefined : 'Connect your account'}>
          {ready ? (
            // A normal form, because Google’s screen has to open in the whole window.
            <form method="post" action="/api/google/connect">
              <p className="mb-3">
                Google may say that it has not verified this app. That is expected for a private family app. Choose
                Advanced, then continue.
              </p>
              <button className={primary}>Connect Google Health</button>
            </form>
          ) : (
            <p>Google Health is not set up on this board yet.</p>
          )}
        </Card>
      )}

      <Card title="Set up your phone">
        <ol className="list-decimal space-y-2 pl-5">
          <li>Install the Google Health app and sign in with your Google account.</li>
          <li><b>iPhone:</b> in Google Health, connect Apple Health and allow workouts.</li>
          <li><b>Android:</b> in Google Health, connect Health Connect and allow exercise.</li>
          <li><b>Garmin:</b> in Garmin Connect, turn on sharing with Apple Health or Health Connect.</li>
          <li><b>Bend, on iPhone:</b> in Bend’s settings, turn on Apple Health. Finish a stretch, and check that it shows in Google Health.</li>
          <li>Record a workout, and check that it shows in Google Health.</li>
        </ol>
      </Card>

      <Card title="What the board reads">
        <ul className="list-disc space-y-2 pl-5">
          <li>It saves each workout’s name, start time, active time, and distance, and whether a device measured it.</li>
          <li>A session guided by Bend counts as verified. Other stretches without a heart rate need someone to confirm them.</li>
          <li>It checks for a heart rate or GPS track to tell a measured workout from a typed one. It does not save them.</li>
          <li>For the newest workout, it also keeps Google’s name for the type and the app, to help find problems.</li>
          <li>Workouts of any length count. A walk fills a planned session only if you planned a walk.</li>
          <li>Your family sees names and minutes only if you share your workout details.</li>
          <li>It can never change anything in Google Health.</li>
        </ul>
      </Card>
      <Link href="/me" className="inline-flex min-h-12 items-center font-semibold underline">Back to Me</Link>
    </Page>
  )
}
