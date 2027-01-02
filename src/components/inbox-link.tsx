'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'

export const READ_EVENT = 'board:messages-read'

/** The messages button in the corner of every screen, with the number of new ones. */
export function InboxLink() {
  const path = usePathname()
  const [unread, setUnread] = useState(0)

  useEffect(() => {
    let current = true
    const check = async () => {
      if (document.visibilityState !== 'visible') return
      try {
        const response = await fetch('/api/messages/unread')
        if (!response.ok) return
        const body = (await response.json()) as { unread: number }
        if (!current) return
        setUnread(body.unread)
        // The number on the home screen icon, where the phone has one.
        if (body.unread > 0) void navigator.setAppBadge?.(body.unread).catch(() => {})
        else void navigator.clearAppBadge?.().catch(() => {})
      } catch {
        // No connection. The next check tries again.
      }
    }
    void check()
    const timer = setInterval(check, 30_000)
    document.addEventListener('visibilitychange', check)
    window.addEventListener(READ_EVENT, check)
    return () => {
      current = false
      clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
      window.removeEventListener(READ_EVENT, check)
    }
  }, [path])

  return (
    <Link
      href="/messages"
      aria-label={unread > 0 ? `Messages, ${unread} new` : 'Messages'}
      aria-current={path.startsWith('/messages') ? 'page' : undefined}
      className="press absolute top-[calc(env(safe-area-inset-top)+1rem)] right-[calc(env(safe-area-inset-right)+1rem)] z-30 grid size-12 place-items-center rounded-full bg-[#2b303b] text-white focus-visible:outline-white desk:top-8"
    >
      <svg viewBox="0 0 24 24" aria-hidden="true" className="size-6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 5h16v11H11l-4.500 4v-4H4zM8 9h8M8 12h5" />
      </svg>
      {unread > 0 && (
        <span aria-hidden="true" className="pop absolute -top-1 -right-1 grid h-6 min-w-6 place-items-center rounded-full bg-accent px-1.5 text-sm font-bold text-on-accent">
          {unread > 9 ? '9+' : unread}
        </span>
      )}
    </Link>
  )
}
