import type { Metadata } from 'next'
import Link from 'next/link'
import { signOutAction } from '../(app)/actions'
import { Welcome } from '@/components/welcome'
import { JoinForm } from '@/components/join-form'
import { primary, secondary } from '@/components/ui'
import { getViewer } from '@/server/viewer'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Join' }

export default async function JoinPage() {
  const viewer = await getViewer()
  if (!viewer) return <Welcome><JoinForm /></Welcome>
  return (
    <Welcome>
      <div className="space-y-3 rounded-[var(--round)] bg-surface  p-5">
        <p>You are signed in as <b>{viewer.displayName}</b>. This link is for someone else, so send it to them.</p>
        <Link href="/today" className={primary}>Go to the board</Link>
        <form action={signOutAction}><button className={`${secondary} w-full`}>Sign out</button></form>
      </div>
    </Welcome>
  )
}
