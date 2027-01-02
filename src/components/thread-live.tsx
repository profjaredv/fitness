'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useRef } from 'react'
import { markReadAction } from '@/app/(app)/actions'
import { READ_EVENT } from './inbox-link'

const EVERY = 5_000

/** Takes this conversation's notification off the phone once it has been read. */
async function clearNotices(thread: string) {
  const registration = await navigator.serviceWorker?.getRegistration('/')
  for (const notice of (await registration?.getNotifications({ tag: thread })) ?? []) notice.close()
}

/** Keeps an open conversation up to date: it loads new messages, scrolls to them, and marks them as read. */
export function ThreadLive({ thread, lastId, lastIsMine }: { thread: string; lastId: string | null; lastIsMine: boolean }) {
  const router = useRouter()
  const opened = useRef(false)

  useEffect(() => {
    const load = () => document.visibilityState === 'visible' && router.refresh()
    const timer = setInterval(load, EVERY)
    document.addEventListener('visibilitychange', load)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', load)
    }
  }, [router])

  useEffect(() => {
    if (!lastId) return
    const page = document.documentElement
    // Someone reading older messages is not pulled away from them.
    const near = page.scrollHeight - page.scrollTop - page.clientHeight < 400
    if (!opened.current || near || lastIsMine) page.scrollTo({ top: page.scrollHeight })
    opened.current = true

    const seen = () => {
      if (document.visibilityState !== 'visible') return
      document.removeEventListener('visibilitychange', seen)
      clearNotices(thread).catch(() => {})
      markReadAction(thread, lastId).then(() => window.dispatchEvent(new Event(READ_EVENT)), () => {})
    }
    document.addEventListener('visibilitychange', seen)
    seen()
    return () => document.removeEventListener('visibilitychange', seen)
  }, [thread, lastId, lastIsMine])

  return null
}
