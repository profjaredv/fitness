import { redirect } from 'next/navigation'

// Phase 1 opens on the Board because it is the only finished screen. Today takes over in Phase 2.
export default function Home() {
  redirect('/board')
}
