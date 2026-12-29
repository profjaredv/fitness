import { cookies } from 'next/headers'
import { googleReady, startGoogle } from '@/server/google'
import { getViewer } from '@/server/viewer'

export const dynamic = 'force-dynamic'

/** Starts connecting Google Health. A form posts here, so another site cannot start it with a link. */
export async function POST(request: Request) {
  const base = process.env.BETTER_AUTH_URL
  if (!base || request.headers.get('origin') !== new URL(base).origin) return new Response('Not allowed.', { status: 403 })
  const go = (to: string) => new Response(null, { status: 303, headers: { Location: to, 'Cache-Control': 'no-store' } })
  const member = await getViewer()
  if (!member) return go(new URL('/sign-in', base).toString())
  if (!googleReady()) return go(new URL('/me/google', base).toString())
  const { cookie, url } = startGoogle(member.id)
  ;(await cookies()).set('google-connect', cookie, {
    httpOnly: true, secure: true, sameSite: 'lax', path: '/api/google', maxAge: 600,
  })
  return go(url)
}
