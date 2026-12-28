import { and, eq } from 'drizzle-orm'
import { headers } from 'next/headers'
import { notFound, redirect } from 'next/navigation'
import { cache } from 'react'
import { getDb } from '../db/index.ts'
import { members } from '../db/schema.ts'
import { getAuth } from './auth.ts'

/** The signed-in member, or null. Checked against the database on every request. */
export const getViewer = cache(async () => {
  // Pages cannot renew the cookie, so they must not renew the session either. KeepSignedIn does both.
  const session = await getAuth().api.getSession({ headers: await headers(), query: { disableRefresh: true } })
  if (!session) return null
  const [member] = await getDb()
    .select()
    .from(members)
    .where(and(eq(members.userId, session.user.id), eq(members.active, true)))
  return member ?? null
})

export async function requireMember() {
  const member = await getViewer()
  if (!member) redirect('/sign-in')
  return member
}

export async function requireAdmin() {
  const member = await requireMember()
  if (!member.isAdmin) notFound()
  return member
}
