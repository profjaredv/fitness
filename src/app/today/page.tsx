import type { Metadata } from 'next'
import { ComingSoon } from '@/components/coming-soon'

export const metadata: Metadata = { title: 'Today' }

export default function Page() {
  return <ComingSoon title="Today">Your next session, workouts that need a rating, and family activity will go here.</ComingSoon>
}
