'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { Field, input, primary } from './ui'

export function TonalForm() {
  const router = useRouter()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  async function connect(form: HTMLFormElement) {
    const data = new FormData(form)
    setPending(true)
    setError('')
    try {
      const res = await fetch('/api/tonal/connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: data.get('email'), password: data.get('password') }),
      })
      const result = (await res.json()) as { error: string | null }
      if (result.error) setError(result.error)
      else router.refresh()
    } catch {
      setError('That did not work. Check your connection and try again.')
    }
    // Do not leave the password on the screen, whatever happened.
    const password = form.elements.namedItem('password')
    if (password instanceof HTMLInputElement) password.value = ''
    setPending(false)
  }

  return (
    <form
      method="post"
      onSubmit={event => {
        event.preventDefault()
        void connect(event.currentTarget)
      }}
    >
      <fieldset disabled={pending} className="min-w-0 space-y-4 disabled:opacity-60">
        <Field label="Tonal email address">
          <input className={input} name="email" type="email" autoComplete="off" required />
        </Field>
        <Field label="Tonal password">
          <input className={input} name="password" type="password" autoComplete="off" required />
        </Field>
        <button className={primary}>{pending ? 'Connecting' : 'Connect Tonal'}</button>
      </fieldset>
      <p role="alert" className="mt-2 font-semibold empty:hidden">
        {error}
      </p>
    </form>
  )
}
