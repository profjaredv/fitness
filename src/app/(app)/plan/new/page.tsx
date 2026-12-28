import type { Metadata } from 'next'
import { PlanForm } from '@/components/plan-form'
import { Page } from '@/components/ui'
import { pacificDate } from '@/lib/time'
import { requireMember } from '@/server/viewer'

export const metadata: Metadata = { title: 'New plan' }

export default async function NewPlanPage() {
  await requireMember()
  return (
    <Page title="New plan">
      <PlanForm today={pacificDate(new Date())} />
    </Page>
  )
}
