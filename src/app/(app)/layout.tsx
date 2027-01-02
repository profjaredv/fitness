import { InboxLink } from '@/components/inbox-link'
import { KeepSignedIn } from '@/components/keep-signed-in'
import { Nav } from '@/components/nav'
import { requireMember } from '@/server/viewer'

export const dynamic = 'force-dynamic'

// Every page also checks for itself, because a layout does not run again on each navigation.
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  await requireMember()
  return (
    <div className="desk:flex">
      <a
        href="#main"
        className="sr-only z-50 bg-ink p-4 text-ground focus:not-sr-only focus:fixed focus:left-2 focus:top-2"
      >
        Skip to content
      </a>
      <KeepSignedIn />
      <Nav />
      <main
        id="main"
        className="relative min-w-0 flex-1 pr-[env(safe-area-inset-right)] pb-[calc(var(--bottom-nav)+2.5rem)] pl-[env(safe-area-inset-left)] desk:pb-12"
      >
        <InboxLink />
        {children}
      </main>
    </div>
  )
}
