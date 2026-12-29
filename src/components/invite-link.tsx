'use client'

import { useState, useTransition } from 'react'
import { createInviteAction } from '@/app/(app)/actions'
import { input, primary, secondary } from './ui'

/** Makes a link first and shares it with a second tap, because phones only open the share sheet right after a tap. */
export function InviteLink({ memberId, name }: { memberId: string; name: string }) {
  const [pending, start] = useTransition()
  const [url, setUrl] = useState('')
  const [message, setMessage] = useState('')

  const create = () =>
    start(async () => {
      try {
        const result = await createInviteAction(memberId)
        if ('url' in result) setUrl(result.url)
        setMessage('error' in result ? result.error : '')
      } catch {
        setMessage('That did not work. Check your connection and try again.')
      }
    })

  async function copy() {
    try {
      await navigator.clipboard.writeText(url)
      setMessage('Copied. Paste it into a text or email.')
    } catch {
      setMessage('Press and hold the link to copy it.')
    }
  }

  async function share() {
    if (!navigator.share) return copy()
    try {
      await navigator.share({ title: 'Family Training Board', text: `Hi ${name}, join our Family Training Board:`, url })
    } catch (error) {
      // Closing the share sheet is not a problem.
      if ((error as Error).name !== 'AbortError') await copy()
    }
  }

  return (
    <div>
      {url ? (
        <div className="space-y-3">
          <input
            className={input}
            readOnly
            value={url}
            aria-label={`Invite link for ${name}`}
            onFocus={e => e.currentTarget.select()}
          />
          <div className="grid grid-cols-2 gap-3">
            <button type="button" className={primary} onClick={share}>Share</button>
            <button type="button" className={secondary} onClick={copy}>Copy</button>
          </div>
          <p className="text-muted">It works for 7 days, and only until {name} signs in. Send it only to {name}.</p>
        </div>
      ) : (
        <button type="button" className={primary} disabled={pending} onClick={create} aria-label={`Get an invite link for ${name}`}>
          Get an invite link
        </button>
      )}
      <p role="status" className="mt-2 font-semibold empty:hidden">{message}</p>
    </div>
  )
}
