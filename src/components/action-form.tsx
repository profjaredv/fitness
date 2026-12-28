'use client'

import { unstable_rethrow } from 'next/navigation'
import { startTransition, useActionState } from 'react'
import type { ActionResult } from '@/app/(app)/actions'

type Props = {
  action: (form: FormData) => Promise<ActionResult>
  children: React.ReactNode
  className?: string
  /** Asks this question before sending. */
  confirm?: string
  /** Shown after a save that leaves the screen looking the same. */
  done?: string
  /** Adds values just before sending. */
  prepare?: (form: FormData) => void
}

/** A form that keeps what was typed when something goes wrong, and cannot be sent twice at once. */
export function ActionForm({ action, children, className = '', confirm, done, prepare }: Props) {
  const [result, send, pending] = useActionState(async (_: ActionResult | 'saved', form: FormData) => {
    try {
      return (await action(form)) ?? 'saved'
    } catch (error) {
      unstable_rethrow(error)
      return { error: 'That did not save. Check your connection and try again.' }
    }
  }, null)

  return (
    <form
      onSubmit={event => {
        event.preventDefault()
        if (confirm && !window.confirm(confirm)) return
        const form = new FormData(event.currentTarget, (event.nativeEvent as SubmitEvent).submitter)
        prepare?.(form)
        startTransition(() => send(form))
      }}
    >
      <fieldset disabled={pending} className={`min-w-0 disabled:opacity-60 ${className}`}>
        {children}
      </fieldset>
      {result === 'saved' && done && !pending && (
        <p role="status" className="mt-2 font-semibold">
          {done}
        </p>
      )}
      {result && result !== 'saved' && (
        <p role="alert" className="mt-2 font-semibold">
          {result.error}
        </p>
      )}
    </form>
  )
}
