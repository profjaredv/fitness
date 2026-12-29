import { UserError } from '@/server/guard'
import { acceptInvite, inviteInput, readInvite } from '@/server/invites'

export const dynamic = 'force-dynamic'

const answer = (status: number, body: object) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })

/** Open to visitors, because the invite token is the permission. Never log the request or its body here. */
export async function POST(request: Request) {
  const expected = process.env.BETTER_AUTH_URL
  if (!expected || request.headers.get('origin') !== new URL(expected).origin) return answer(403, { error: 'Not allowed.' })
  const input = inviteInput.safeParse(await request.json().catch(() => null))
  if (!input.success) return answer(400, { error: 'This invite link is not complete. Ask for a new one.' })
  const { token, email } = input.data
  try {
    if (!email) return answer(200, await readInvite(token, new Date()))
    await acceptInvite(token, email, new Date())
    return answer(200, {})
  } catch (error) {
    if (error instanceof UserError) return answer(422, { error: error.message })
    console.error('An invitation failed for an unexpected reason')
    return answer(500, { error: 'That did not work. Try again later.' })
  }
}
