import type { Metadata } from 'next'
import { ComingSoon } from '@/components/coming-soon'

export const metadata: Metadata = { title: 'Log' }

export default function Page() {
  return <ComingSoon title="Log">Logging a workout will take four taps or fewer: type, minutes, effort, save.</ComingSoon>
}
