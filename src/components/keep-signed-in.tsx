'use client'

import { useEffect } from 'react'

/** Renews the 90-day sign-in as the person uses the app. Pages cannot do this, because they cannot set cookies. */
export function KeepSignedIn() {
  useEffect(() => {
    fetch('/api/auth/get-session').catch(() => {})
  }, [])
  return null
}
