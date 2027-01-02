import type { Metadata } from 'next'
import Link from 'next/link'
import { Card, Page } from '@/components/ui'

export const metadata: Metadata = { title: 'Privacy' }

const list = 'list-disc space-y-2 pl-5'

/** Open to everyone, because Google links to it from its permission screen. */
export default function PrivacyPage() {
  return (
    <main className="pb-12">
      <Page title="Privacy" intro="Family Training Board. Last updated January 2, 2027.">
        <Card title="What this is">
          <p>
            Family Training Board is a private app where one family shares weekly workout plans and progress. Only people
            the family invites can sign in. It has no ads and no analytics, and it is not a business.
          </p>
        </Card>
        <Card title="What it stores">
          <ul className={list}>
            <li>Your name, your email address, and when you signed in.</li>
            <li>Your weekly goal, and your age range if you add it. Only you see your age range.</li>
            <li>Your plans, workouts, effort ratings, notes, check-ins, and weekly scores.</li>
            <li>The messages you send on the board.</li>
            <li>If you connect Google Health or Tonal, an encrypted token that lets the board read your workouts.</li>
          </ul>
        </Card>
        <Card title="Google Health data">
          <ul className={list}>
            <li>With your permission, the board reads your exercise records. It cannot change them.</li>
            <li>It saves each workout’s name, start time, active time, and distance, and whether a device measured it.</li>
            <li>It checks for a heart rate or GPS track to tell a measured workout from a typed one, and saves neither.</li>
            <li>It uses this only to show your workouts, count them toward your plan, and work out your weekly score.</li>
            <li>It is never sold, used for ads, or used to train AI models.</li>
          </ul>
          <p className="mt-3">
            The app’s use of information received from Google APIs follows the{' '}
            <a className="font-semibold underline" href="https://developers.google.com/terms/api-services-user-data-policy">
              Google API Services User Data Policy
            </a>
            , including its Limited Use requirements.
          </p>
        </Card>
        <Card title="Who can see it">
          <ul className={list}>
            <li>Your family sees your planned sessions, which are done, your score, your total minutes and weekly goal, and that you finished a workout.</li>
            <li>They see workout names, minutes, effort, and pounds only if you turn that on.</li>
            <li>Your pounds always count in the family total.</li>
            <li>The whole family sees messages in the family chat. Only you and the other person see a private one.</li>
            <li>
              Railway hosts the app and its database. Resend delivers its emails. If you turn on notifications, Apple, Google, or your browser’s
              maker delivers them, and the text is encrypted so that they cannot read it. Nobody else receives your data.
            </li>
          </ul>
        </Card>
        <Card title="Stopping and deleting">
          <ul className={list}>
            <li>Disconnect Google Health on the Me screen at any time. The token is deleted right away, and saved workouts stay.</li>
            <li>
              You can also remove access in your{' '}
              <a className="font-semibold underline" href="https://myaccount.google.com/connections">Google account</a>.
            </li>
            <li>To have your data deleted, ask the family member who invited you. They run this board.</li>
          </ul>
        </Card>
        <Link href="/" className="inline-flex min-h-12 items-center font-semibold underline">Go to the board</Link>
      </Page>
    </main>
  )
}
