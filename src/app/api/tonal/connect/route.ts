import { connectInput, connectTonal } from '@/server/tonal'
import { UserError } from '@/server/guard'
import { getViewer } from '@/server/viewer'

export const dynamic = 'force-dynamic'

const answer = (status: number, error: string | null) =>
  Response.json({ error }, { status, headers: { 'Cache-Control': 'no-store' } })

/**
 * Receives a Tonal password once. Never log the request, its body, or an unexpected error here.
 * This is a route and not a server action, because development tools can log a server action's arguments.
 */
export async function POST(request: Request) {
  const expected = process.env.BETTER_AUTH_URL
  if (!expected || request.headers.get('origin') !== new URL(expected).origin) return answer(403, 'Not allowed.')
  const member = await getViewer()
  if (!member) return answer(401, 'Sign in again, then connect Tonal.')

  const input = connectInput.safeParse(await request.json().catch(() => null))
  if (!input.success) return answer(400, input.error.issues[0]?.message ?? 'Check the form and try again.')
  try {
    await connectTonal(member.id, input.data, new Date())
    return answer(200, null)
  } catch (error) {
    if (error instanceof UserError) return answer(422, error.message)
    console.error('Connecting Tonal failed for an unexpected reason')
    return answer(500, 'That did not work. Try again later.')
  }
}
