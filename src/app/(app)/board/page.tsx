import type { Metadata } from 'next'
import { Board } from '@/components/board'
import { ConsistencyCard } from '@/components/consistency'
import { Podium } from '@/components/podium'
import { TotalCard } from '@/components/total-card'
import { Page } from '@/components/ui'
import { WeekNav } from '@/components/week-nav'
import { chase } from '@/lib/awards'
import { isDate, pacificDate, weekDates, weekStartOf } from '@/lib/time'
import { requireMember } from '@/server/viewer'
import { closeDueWeeks, getActivity, getBoard, getConsistency, getFamilyTotal } from '@/server/weeks'

export const metadata: Metadata = { title: 'Board' }

export default async function BoardPage({ searchParams }: { searchParams: Promise<{ week?: string }> }) {
  const viewer = await requireMember()
  const now = new Date()
  const today = pacificDate(now)
  const current = weekStartOf(today)
  const asked = (await searchParams).week
  const week = typeof asked === 'string' && isDate(asked) && asked < current ? weekStartOf(asked) : current

  await closeDueWeeks(now)
  const [members, activity, pounds, miles, consistency] = await Promise.all([
    getBoard(viewer.id, week, now),
    getActivity(viewer.id, now),
    getFamilyTotal('pounds', viewer.id, week),
    getFamilyTotal('miles', viewer.id, week),
    getConsistency(week, now),
  ])

  return (
    <Page title="Board" wide nav={<WeekNav path="/board" week={week} current={current} max={current} />}>
      <Podium members={members} line={chase(members, viewer.id, week < current)} />
      <ConsistencyCard data={consistency} statuses={Object.fromEntries(members.map(m => [m.id, m.status]))} />
      <div className={`grid gap-4 ${miles.allTime > 0 ? 'md:grid-cols-2' : ''}`}>
        <TotalCard what="pounds" total={pounds} thisWeek={week === current} />
        {miles.allTime > 0 && <TotalCard what="miles" total={miles} thisWeek={week === current} />}
      </div>
      <Board key={week} viewerId={viewer.id} members={members} activity={activity} week={{ dates: weekDates(week), today }} />
    </Page>
  )
}
