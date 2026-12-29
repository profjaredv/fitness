import type { Metadata } from 'next'
import { ConsistencyCard } from '@/components/consistency'
import { FamilyActivity } from '@/components/family-activity'
import { Race } from '@/components/race'
import { TotalCard } from '@/components/total-card'
import { Page } from '@/components/ui'
import { WeekNav } from '@/components/week-nav'
import { chase } from '@/lib/awards'
import { isDate, pacificDate, weekday, weekDates, weekStartOf } from '@/lib/time'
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

  const over = week < current
  const left = 7 - weekday(today)
  const clock = over ? '' : left === 1 ? 'Last day!' : `${left} days left`

  return (
    <Page title="Board" wide nav={<WeekNav path="/board" week={week} current={current} max={current} />}>
      <div className="grid items-start gap-5 desk:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Race
          key={week}
          viewerId={viewer.id}
          members={members}
          week={{ dates: weekDates(week), today }}
          over={over}
          clock={clock}
          line={chase(members, viewer.id, over)}
        />
        <ConsistencyCard data={consistency} statuses={Object.fromEntries(members.map(m => [m.id, m.status]))} />
      </div>
      <div className={`grid items-start gap-5 ${miles.allTime > 0 ? 'md:grid-cols-2' : ''}`}>
        <TotalCard what="pounds" total={pounds} thisWeek={week === current} />
        {miles.allTime > 0 && <TotalCard what="miles" total={miles} thisWeek={week === current} />}
      </div>
      <FamilyActivity activity={activity} />
    </Page>
  )
}
