'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { hasPushAction, removePushAction, savePushAction } from '@/app/(app)/actions'
import { Card, primary, secondary } from './ui'

type State = 'checking' | 'unsupported' | 'install' | 'blocked' | 'off' | 'on'

const DISMISSED = 'board:push-later'
const isApplePhone = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
const isSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

async function currentSubscription() {
  const registration = await navigator.serviceWorker.getRegistration('/')
  return (await registration?.pushManager.getSubscription()) ?? null
}

async function findState(): Promise<State> {
  // An iPhone allows notifications only from an app on the home screen.
  if (!isSupported()) return isApplePhone() ? 'install' : 'unsupported'
  if (Notification.permission === 'denied') return 'blocked'
  const subscription = Notification.permission === 'granted' ? await currentSubscription() : null
  return subscription && (await hasPushAction(subscription.endpoint)) ? 'on' : 'off'
}

async function subscribe(publicKey: string) {
  await navigator.serviceWorker.register('/sw.js')
  const { pushManager } = await navigator.serviceWorker.ready
  const options = { userVisibleOnly: true, applicationServerKey: publicKey }
  try {
    return await pushManager.subscribe(options)
  } catch (error) {
    // A subscription made with an older key has to go first.
    const old = await pushManager.getSubscription()
    if (!old) throw error
    await old.unsubscribe()
    return pushManager.subscribe(options)
  }
}

/** Turns notifications on and off for this device. The `prompt` version shows only while there is something to do. */
export function PushSettings({ publicKey, prompt = false }: { publicKey: string; prompt?: boolean }) {
  const [state, setState] = useState<State>('checking')
  const [hidden, setHidden] = useState(prompt)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')

  useEffect(() => {
    let current = true
    findState()
      .catch((): State => 'off')
      .then(found => {
        if (!current) return
        setState(found)
        if (prompt) setHidden(localStorage.getItem(DISMISSED) === 'yes' || !['off', 'install'].includes(found))
      })
    return () => {
      current = false
    }
  }, [prompt])

  async function turnOn() {
    setBusy(true)
    setProblem('')
    try {
      // This has to come first, because phones allow the question only right after a tap.
      const answer = await Notification.requestPermission()
      if (answer !== 'granted') {
        setState(answer === 'denied' ? 'blocked' : 'off')
        setProblem(answer === 'denied' ? '' : 'Notifications are still off. Tap the button again and choose Allow.')
        return
      }
      const result = await savePushAction(JSON.stringify(await subscribe(publicKey)))
      if (result) setProblem(result.error)
      else setState('on')
    } catch {
      setProblem('That did not work. Check your connection and try again.')
    } finally {
      setBusy(false)
    }
  }

  async function turnOff() {
    setBusy(true)
    setProblem('')
    try {
      const subscription = await currentSubscription()
      if (subscription) {
        await removePushAction(subscription.endpoint)
        await subscription.unsubscribe()
      }
      setState('off')
    } catch {
      setProblem('That did not work. Check your connection and try again.')
    } finally {
      setBusy(false)
    }
  }

  if (hidden) return null
  return (
    <Card title={prompt ? 'Hear from your family' : 'Notifications'}>
      <div aria-live="polite">
        {state === 'checking' && <p className="text-muted">Checking this device…</p>}
        {state === 'off' && <p>Get a notification when someone sends you a message or a nudge.</p>}
        {state === 'on' && <p>On for this device. You will hear about messages and nudges.</p>}
        {state === 'blocked' && <p>This device is blocking them. Allow notifications for the board in your phone or browser settings, then come back.</p>}
        {state === 'unsupported' && <p className="text-muted">This browser does not support notifications.</p>}
        {state === 'install' && (
          <p>To get notifications on an iPhone, open this site in Safari, tap Share, then Add to Home Screen. Open the board from there and come back to this screen.</p>
        )}
        {problem && <p role="alert" className="mt-2 font-semibold">{problem}</p>}
      </div>
      <div className="mt-3 flex flex-wrap gap-3 empty:hidden">
        {state === 'off' && <button type="button" disabled={busy} onClick={turnOn} className={primary}>Turn on notifications</button>}
        {state === 'on' && !prompt && <button type="button" disabled={busy} onClick={turnOff} className={secondary}>Turn off on this device</button>}
        {state === 'on' && prompt && <Link href="/messages" className={secondary}>Send someone a nudge</Link>}
        {prompt && state !== 'on' && (
          <button
            type="button"
            onClick={() => {
              localStorage.setItem(DISMISSED, 'yes')
              setHidden(true)
            }}
            className="min-h-12 font-semibold underline"
          >
            Not now
          </button>
        )}
      </div>
    </Card>
  )
}
