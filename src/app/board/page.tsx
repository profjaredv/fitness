import type { Metadata } from 'next'
import { Board } from '@/components/board'
import { LookSwitch } from '@/components/look-switch'
import { getLook } from '@/lib/look'
import { week } from '@/lib/sample'

export const metadata: Metadata = { title: 'Board' }

export default async function BoardPage() {
  const look = await getLook()
  return (
    <div className="mx-auto max-w-[80rem] px-4 pt-5 md:px-6 desk:px-8 desk:pt-8">
      <header className="mb-5 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="font-display text-5xl leading-none font-extrabold">Board</h1>
          <p className="mt-1.5 text-muted">{week.label}. Sample week with invented people.</p>
        </div>
        <LookSwitch look={look} />
      </header>
      <Board key={look} look={look} />
    </div>
  )
}
