import { sql } from 'drizzle-orm'
import { getDb } from '@/db'

export const dynamic = 'force-dynamic'

const required = ['DATABASE_URL', 'BETTER_AUTH_SECRET', 'BETTER_AUTH_URL', 'RESEND_API_KEY', 'EMAIL_FROM', 'ADMIN_EMAIL']

/** Railway calls this before it sends traffic to a new deploy. */
export async function GET() {
  const missing = required.filter(name => !process.env[name])
  if (missing.length > 0) {
    console.error(`Health check failed because these variables are not set: ${missing.join(', ')}`)
    return Response.json({ ok: false }, { status: 503 })
  }
  try {
    await getDb().execute(sql`select 1`)
    return Response.json({ ok: true })
  } catch (error) {
    console.error(`Health check could not reach the database: ${reason(error)}`)
    return Response.json({ ok: false }, { status: 503 })
  }
}

/** A short cause for the log. Never log the error itself, because it can include connection details. */
function reason(error: unknown) {
  const cause = error instanceof Error && error.cause ? error.cause : error
  const code = (cause as { code?: unknown } | null)?.code
  return typeof code === 'string' ? code : 'unknown error'
}
