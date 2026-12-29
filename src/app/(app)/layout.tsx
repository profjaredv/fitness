import { KeepSignedIn } from '@/components/keep-signed-in'
import type { Viewport } from 'next'
import { Nav } from '@/components/nav'
import { solids } from '@/lib/colors'
import { getViewer, requireMember } from '@/server/viewer'

export const dynamic = 'force-dynamic'

/** Colors the browser bar to match the person's band. */
export async function generateViewport(): Promise<Viewport> {
  const viewer = await getViewer()
  return { themeColor: solids[viewer?.color ?? 'p1'] }
}

// Every page also checks for itself, because a layout does not run again on each navigation.
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const member = await requireMember()
  return (
    <div className="desk:flex" data-me={member.color}>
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
        className="min-w-0 flex-1 pr-[env(safe-area-inset-right)] pb-[calc(var(--bottom-nav)+2.5rem)] pl-[env(safe-area-inset-left)] desk:pb-12"
      >
        {children}
      </main>
    </div>
  )
}
