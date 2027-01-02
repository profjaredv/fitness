import type { Metadata } from 'next'
import Link from 'next/link'
import { dismissProgramAction } from '../../actions'
import { ActionForm } from '@/components/action-form'
import { PlanForm } from '@/components/plan-form'
import { Page, secondary } from '@/components/ui'
import { pacificDate } from '@/lib/time'
import { getNewProgram } from '@/server/sync'
import { requireMember } from '@/server/viewer'

export const metadata: Metadata = { title: 'New plan' }

export default async function NewPlanPage({ searchParams }: { searchParams: Promise<{ from?: string }> }) {
  const member = await requireMember()
  const now = new Date()
  const program = await getNewProgram(member.id, now)
  const today = pacificDate(now)
  const { from } = await searchParams

  if (from === 'bend') {
    return (
      <Page title="Bend plan" intro="Choose the days you want to stretch.">
        <PlanForm key="bend" today={today} bend />
      </Page>
    )
  }

  if (!program || from !== 'tonal') {
    return (
      <Page title="New plan">
        {program && (
          <Link href="/plan/new?from=tonal" className={`${secondary} w-full bg-surface text-center`}>
            Use {program.name} from Tonal
          </Link>
        )}
        <Link href="/plan/new?from=bend" className={`${secondary} w-full bg-surface text-center`}>Plan stretches with Bend</Link>
        <PlanForm key="manual" today={today} />
      </Page>
    )
  }
  return (
    <Page title="Tonal plan" intro="Check the details, then choose your days.">
      <PlanForm key={program.id} today={today} program={program} />
      <ActionForm action={dismissProgramAction}>
        <input type="hidden" name="programId" value={program.id} />
        <button className={`${secondary} w-full`}>Do not add this program</button>
      </ActionForm>
    </Page>
  )
}
