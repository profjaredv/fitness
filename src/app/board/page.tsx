import type { Metadata } from 'next'
import { Board } from '@/components/board'
import { week } from '@/lib/sample'

export const metadata: Metadata = { title: 'Board' }

export default function BoardPage() {
  return (
    <div className="mx-auto max-w-[80rem] px-4 pt-5 md:px-6 desk:px-8 desk:pt-8">
      <header className="mb-5">
        <h1 className="font-display text-5xl leading-none font-extrabold">Board</h1>
        <p className="mt-1.5 text-muted">{week.label}. Sample week with invented people.</p>
      </header>
      <Board />
    </div>
  )
}
