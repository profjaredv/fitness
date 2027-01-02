import type { Metadata } from 'next'
import Link from 'next/link'
import { GoalForm } from '@/components/goal-form'
import { Card, Page } from '@/components/ui'
import { shortDate } from '@/lib/time'
import { getGoals } from '@/server/goals'
import { requireMember } from '@/server/viewer'

export const metadata: Metadata = { title: 'Weekly goal' }

export default async function GoalPage() {
  const member = await requireMember()
  const { current, next } = await getGoals(member.id, new Date())
  const shown = next ?? current
  return (
    <Page title="Weekly goal" intro="You race against your own goal, not anyone else’s.">
      {next && (
        <Card title="Changes Monday">
          <p>Your goal is {current!.minutes} minutes this week, and {next.minutes} minutes from {shortDate(next.fromWeek)}.</p>
        </Card>
      )}
      <GoalForm
        key={`${shown?.minutes}-${shown?.level}`}
        first={!current}
        level={shown?.level ?? null}
        minutes={shown?.minutes ?? null}
        ageRange={member.ageRange}
        purpose={member.purpose ?? ''}
        sharePurpose={member.sharePurpose}
      />
      <Link href="/me" className="inline-flex min-h-12 items-center font-semibold underline">Back to Me</Link>
    </Page>
  )
}
