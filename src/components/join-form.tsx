'use client'

import { useEffect, useState } from 'react'
import { SignInForm } from './sign-in-form'

type Invite = { token: string; name: string; email: string | null }

async function ask(body: { token: string; email?: string }) {
  const res = await fetch('/api/invite', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const result = (await res.json()) as { error?: string; name?: string; email?: string | null }
  if (result.error) throw new Error(result.error)
  return result
}

export function JoinForm() {
  const [invite, setInvite] = useState<Invite | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    const token = window.location.hash.slice(1)
    ask({ token })
      .then(({ name, email }) => setInvite({ token, name: name!, email: email ?? null }))
      .catch((e: unknown) =>
        setError(e instanceof TypeError ? 'Check your connection, then open the link again.' : (e as Error).message),
      )
  }, [])

  if (!invite) {
    return (
      <p role={error ? 'alert' : 'status'} className="rounded-[var(--round)] bg-surface  p-5 font-semibold">
        {error || 'Checking your invite'}
      </p>
    )
  }
  return (
    <SignInForm
      initialEmail={invite.email ?? ''}
      beforeCode={email => ask({ token: invite.token, email }).then(() => undefined)}
      intro={
        <>
          <h2 className="font-display text-2xl leading-tight font-bold">Hi {invite.name}!</h2>
          <p className="mt-1 mb-4">
            Enter your email address to join. To use the board as an app later, add it to your home screen and sign in
            there with the same address.
          </p>
        </>
      }
    />
  )
}
