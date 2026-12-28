// Temporary: lets Jared compare the two Phase 1 designs. Remove after one is chosen.
import { cookies } from 'next/headers'

export type Look = 'lanes' | 'calendar'

export async function getLook(): Promise<Look> {
  return (await cookies()).get('look')?.value === 'calendar' ? 'calendar' : 'lanes'
}
