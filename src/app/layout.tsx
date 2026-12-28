import type { Metadata, Viewport } from 'next'
import { Nav } from '@/components/nav'
import { getLook } from '@/lib/look'
import './globals.css'

export const metadata: Metadata = {
  title: { default: 'Family Training Board', template: '%s | Family Training Board' },
  description: 'A private weekly training board.',
  robots: { index: false, follow: false },
  appleWebApp: { capable: true, title: 'Training', statusBarStyle: 'default' },
}

export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover' }

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-look={await getLook()}>
      <body className="desk:flex">
        <a
          href="#main"
          className="sr-only z-50 bg-ink p-4 text-ground focus:not-sr-only focus:fixed focus:left-2 focus:top-2"
        >
          Skip to content
        </a>
        <Nav />
        <main
          id="main"
          className="min-w-0 flex-1 pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pb-[calc(var(--bottom-nav)+2.5rem)] pl-[env(safe-area-inset-left)] desk:pb-12"
        >
          {children}
        </main>
      </body>
    </html>
  )
}
