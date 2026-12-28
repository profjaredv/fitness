import { redirect } from 'next/navigation'

// Phase 1 opens on the Board so that the two designs are easy to compare. Today takes over in Phase 2.
export default function Home() {
  redirect('/board')
}
