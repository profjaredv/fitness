'use server'

import { cookies } from 'next/headers'

/** Temporary design switch for Phase 1. It stores a display choice only. */
export async function setLook(form: FormData) {
  const look = form.get('look') === 'calendar' ? 'calendar' : 'lanes'
  ;(await cookies()).set('look', look, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 60 * 60 * 24 * 30,
  })
}
