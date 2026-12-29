'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { input, primary } from './ui'

const KEY = 'sign-in-email'
const TEN_MINUTES = 600_000

async function post(path: string, body: object) {
  const res = await fetch(`/api/auth/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (res.status === 429) throw new Error('Too many tries. Wait 10 minutes, then try again.')
  return res.ok
}

type Props = {
  initialEmail?: string
  intro?: React.ReactNode
  /** Runs before a code is sent. An error stops it and is shown. */
  beforeCode?: (email: string) => Promise<void>
}

export function SignInForm({ initialEmail = '', intro, beforeCode }: Props) {
  const router = useRouter()
  const [email, setEmail] = useState(initialEmail)
  const [step, setStep] = useState<'email' | 'code'>('email')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const code = useRef<HTMLInputElement>(null)

  // Phones can reload the app while the person reads the email, so pick up at the code step.
  useEffect(() => {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { email: string; at: number } | null
    if (!saved || Date.now() - saved.at > TEN_MINUTES) return
    // eslint-disable-next-line react-hooks/set-state-in-effect -- only the browser knows this value
    setEmail(saved.email)
    setStep('code')
  }, [])
  useEffect(() => {
    if (step === 'code') code.current?.focus()
  }, [step])

  async function attempt(work: () => Promise<void>) {
    setPending(true)
    setError('')
    try {
      await work()
    } catch (e) {
      setError(e instanceof TypeError ? 'Check your connection and try again.' : (e as Error).message)
    }
    setPending(false)
  }

  const sendCode = () =>
    attempt(async () => {
      await beforeCode?.(email)
      if (!(await post('email-otp/send-verification-otp', { email, type: 'sign-in' }))) {
        throw new Error('Enter a valid email address.')
      }
      localStorage.setItem(KEY, JSON.stringify({ email, at: Date.now() }))
      setStep('code')
    })

  const signIn = (otp: string) =>
    attempt(async () => {
      if (!(await post('sign-in/email-otp', { email, otp }))) {
        throw new Error('That code did not work. Check it, or get a new one.')
      }
      localStorage.removeItem(KEY)
      router.replace('/today')
      router.refresh()
    })

  return (
    <div className="rounded-[var(--round)] bg-surface  p-5">
      {step === 'email' ? (
        <form
          onSubmit={e => {
            e.preventDefault()
            void sendCode()
          }}
        >
          {intro}
          <label className="block">
            <span className="mb-1 block font-semibold">Email address</span>
            <input
              className={input}
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={e => setEmail(e.target.value.trim())}
            />
          </label>
          <button className={`${primary} mt-4`} disabled={pending}>
            Email me a code
          </button>
        </form>
      ) : (
        <form
          onSubmit={e => {
            e.preventDefault()
            void signIn(code.current!.value)
          }}
        >
          <p className="mb-4">
            If <b className="break-all">{email}</b> is on the board, a 6-digit code is on its way. It works for 10
            minutes.
          </p>
          <label className="block">
            <span className="mb-1 block font-semibold">Code</span>
            <input
              ref={code}
              className={`${input} text-center font-display text-3xl! tracking-[0.3em]`}
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6}"
              maxLength={6}
              required
            />
          </label>
          <button className={`${primary} mt-4`} disabled={pending}>
            Sign in
          </button>
          <div className="mt-2 flex flex-wrap justify-between gap-x-4">
            <button type="button" className="min-h-12 font-semibold underline" disabled={pending} onClick={sendCode}>
              Send a new code
            </button>
            <button
              type="button"
              className="min-h-12 font-semibold underline"
              onClick={() => {
                localStorage.removeItem(KEY)
                setError('')
                setStep('email')
              }}
            >
              Use another address
            </button>
          </div>
        </form>
      )}
      <p role="alert" className="mt-2 font-semibold empty:hidden">
        {error}
      </p>
    </div>
  )
}
