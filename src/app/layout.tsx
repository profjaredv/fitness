import type { Metadata, Viewport } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: { default: 'Family Training Board', template: '%s | Family Training Board' },
  description: 'A private weekly training board.',
  robots: { index: false, follow: false },
  appleWebApp: { capable: true, title: 'Training', statusBarStyle: 'black' },
}

export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#0b0d12' }

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}
