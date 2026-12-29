import { cookies } from 'next/headers'
import { GoogleError } from '@/lib/google/client'
import { checkState, connectGoogle, syncGoogleNow } from '@/server/google'
import { getViewer } from '@/server/viewer'

export const dynamic = 'force-dynamic'

/** Google sends the person back here. Never log the address, because it holds a one-time code. */
export async function GET(request: Request) {
  const go = (path: string) =>
    new Response(null, {
      status: 303,
      headers: { Location: new URL(path, process.env.BETTER_AUTH_URL).toString(), 'Cache-Control': 'no-store' },
    })
  const jar = await cookies()
  const cookie = jar.get('google-connect')?.value
  jar.delete({ name: 'google-connect', path: '/api/google' })

  const member = await getViewer()
  if (!member) return go('/sign-in')
  const query = new URL(request.url).searchParams
  const verifier = checkState(cookie, member.id, query.get('state'))
  if (!verifier) return go('/me/google?problem=again')
  const code = query.get('code')
  if (!code) return go('/me/google?problem=denied')
  try {
    await connectGoogle(member.id, code, verifier, new Date())
  } catch (error) {
    const known = error instanceof GoogleError ? error : null
    console.error(`Google Health connection failed at ${known?.summary ?? 'an unexpected step'}`)
    return go(`/me/google?problem=${known?.summary === 'connect: permission not given' ? 'permission' : 'failed'}`)
  }
  // The connection is saved. The page shows how the first sync went.
  await syncGoogleNow(member.id, new Date()).catch(() => {})
  return go('/me/google')
}
