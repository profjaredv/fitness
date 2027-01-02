'use client'

import { unstable_rethrow } from 'next/navigation'
import { startTransition, useActionState, useRef, useState } from 'react'
import { type ActionResult, sendMessageAction } from '@/app/(app)/actions'

/** Writes a message. The text stays when sending fails. */
export function Composer({ thread, to }: { thread: string; to: string }) {
  const [body, setBody] = useState('')
  // The same text keeps its ID, so that sending it again after a lost connection does not post it twice.
  const id = useRef('')
  const [result, send, pending] = useActionState(async (_: ActionResult, form: FormData): Promise<ActionResult> => {
    try {
      const problem = await sendMessageAction(form)
      if (!problem) {
        id.current = ''
        setBody('')
      }
      return problem
    } catch (error) {
      unstable_rethrow(error)
      return { error: 'That did not send. Check your connection and try again.' }
    }
  }, null)

  return (
    <form
      onSubmit={event => {
        event.preventDefault()
        if (pending || !body.trim()) return
        id.current ||= crypto.randomUUID()
        const form = new FormData()
        form.set('id', id.current)
        form.set('thread', thread)
        form.set('body', body)
        startTransition(() => send(form))
      }}
    >
      {result && <p role="alert" className="mb-2 font-semibold">{result.error}</p>}
      <div className="flex items-end gap-2">
        <textarea
          aria-label={`Message ${to}`}
          placeholder={`Message ${to}`}
          rows={1}
          maxLength={1000}
          value={body}
          readOnly={pending}
          onChange={event => {
            id.current = ''
            setBody(event.target.value)
          }}
          onKeyDown={event => {
            // On a phone, Enter adds a line, and the button sends.
            if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing || !matchMedia('(pointer: fine)').matches) return
            event.preventDefault()
            event.currentTarget.form?.requestSubmit()
          }}
          className="field-sizing-content max-h-36 min-h-12 min-w-0 flex-1 resize-none rounded-lg border-2 border-muted bg-surface px-3 py-2.5 text-base font-semibold text-ink placeholder:text-muted"
        />
        <button disabled={pending} className="press min-h-12 shrink-0 rounded-lg bg-accent px-4 text-lg font-bold text-on-accent">Send</button>
      </div>
    </form>
  )
}
