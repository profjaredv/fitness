import { getUnread } from '@/server/messages'
import { getViewer } from '@/server/viewer'

export const dynamic = 'force-dynamic'

/** How many new messages the signed-in person has. */
export async function GET() {
  const headers = { 'Cache-Control': 'no-store' }
  const member = await getViewer()
  if (!member) return Response.json({ error: 'Sign in first.' }, { status: 401, headers })
  return Response.json({ unread: (await getUnread(member.id)).length }, { headers })
}
