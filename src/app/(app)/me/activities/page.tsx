import type { Metadata } from 'next'
import Link from 'next/link'
import { Card, Page, secondary } from '@/components/ui'
import { WorkoutList } from '@/components/workout-list'
import { pacificDate } from '@/lib/time'
import { requireMember } from '@/server/viewer'
import type { Workout } from '@/server/weeks'
import { getRecentWorkouts } from '@/server/workouts'

export const metadata: Metadata = { title: 'My activities' }

const STEP = 50
const monthName = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })

export default async function ActivitiesPage({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const member = await requireMember()
  const asked = Number((await searchParams).show)
  const show = Number.isInteger(asked) && asked > STEP ? Math.min(asked, 5000) : STEP
  const found = await getRecentWorkouts(member.id, show + 1)
  const months = new Map<string, Workout[]>()
  for (const w of found.slice(0, show)) {
    const month = pacificDate(w.startedAt).slice(0, 7)
    months.set(month, [...(months.get(month) ?? []), w])
  }

  return (
    <Page title="My activities" intro="Everything you have logged or synced. Tap one to rate it or change it.">
      {found.length === 0 && (
        <Card><p>Nothing here yet. Log a workout, or connect Google Health or Tonal on the Me screen.</p></Card>
      )}
      {[...months].map(([month, workouts]) => (
        <Card key={month} title={monthName.format(new Date(`${month}-01T00:00:00Z`))}>
          <WorkoutList workouts={workouts} />
        </Card>
      ))}
      {found.length > show && (
        <Link href={`/me/activities?show=${show + STEP}`} scroll={false} className={`${secondary} w-full bg-surface`}>Show older</Link>
      )}
      <Link href="/me" className="inline-flex min-h-12 items-center font-semibold underline">Back to Me</Link>
    </Page>
  )
}
