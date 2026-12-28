import type { Metadata } from 'next'
import { Board } from '@/components/board'
import { WeekNav } from '@/components/week-nav'
import { isDate, pacificDate, weekDates, weekStartOf } from '@/lib/time'
import { requireMember } from '@/server/viewer'
import { closeDueWeeks, getActivity, getBoard } from '@/server/weeks'

export const metadata: Metadata = { title: 'Board' }

export default async function BoardPage({ searchParams }: { searchParams: Promise<{ week?: string }> }) {
  const viewer = await requireMember()
  const now = new Date()
  const today = pacificDate(now)
  const current = weekStartOf(today)
  const asked = (await searchParams).week
  const week = typeof asked === 'string' && isDate(asked) && asked < current ? weekStartOf(asked) : current

  await closeDueWeeks(now)
  const [members, activity] = await Promise.all([getBoard(viewer.id, week, now), getActivity(viewer.id, now)])

  return (
    <div className="mx-auto max-w-[80rem] px-4 pt-5 md:px-6 desk:px-8 desk:pt-8">
      <header className="mb-5 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <h1 className="font-display text-5xl leading-none font-extrabold">Board</h1>
        <WeekNav path="/board" week={week} current={current} max={current} />
      </header>
      <Board key={week} members={members} activity={activity} week={{ dates: weekDates(week), today }} />
    </div>
  )
}
