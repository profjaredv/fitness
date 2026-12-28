import type { Metadata } from 'next'
import { ComingSoon } from '@/components/coming-soon'

export const metadata: Metadata = { title: 'Plan' }

export default function Page() {
  return <ComingSoon title="Plan">Your week as a list, where you can move, excuse, or explain a session.</ComingSoon>
}
