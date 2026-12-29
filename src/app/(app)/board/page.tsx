import type { Metadata } from 'next'
import { Board } from '@/components/board'
import { PoundsCard } from '@/components/pounds-card'
import { Page } from '@/components/ui'
import { WeekNav } from '@/components/week-nav'
import { isDate, pacificDate, weekDates, weekStartOf } from '@/lib/time'
import { requireMember } from '@/server/viewer'
import { closeDueWeeks, getActivity, getBoard, getFamilyPounds } from '@/server/weeks'

export const metadata: Metadata = { title: 'Board' }

export default async function BoardPage({ searchParams }: { searchParams: Promise<{ week?: string }> }) {
  const viewer = await requireMember()
  const now = new Date()
  const today = pacificDate(now)
  const current = weekStartOf(today)
  const asked = (await searchParams).week
  const week = typeof asked === 'string' && isDate(asked) && asked < current ? weekStartOf(asked) : current

  await closeDueWeeks(now)
  const [members, activity, pounds] = await Promise.all([
    getBoard(viewer.id, week, now),
    getActivity(viewer.id, now),
    getFamilyPounds(viewer.id, week),
  ])

  return (
    <Page title="Board" wide nav={<WeekNav path="/board" week={week} current={current} max={current} />}>
      <PoundsCard pounds={pounds} thisWeek={week === current} />
      <Board key={week} viewerId={viewer.id} members={members} activity={activity} week={{ dates: weekDates(week), today }} />
    </Page>
  )
}
