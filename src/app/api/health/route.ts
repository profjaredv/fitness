import { sql } from 'drizzle-orm'
import { getDb } from '@/db'

export const dynamic = 'force-dynamic'

/** Railway calls this before it sends traffic to a new deploy. */
export async function GET() {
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
  if (!process.env.DATABASE_URL) return 'DATABASE_URL is not set'
  const cause = error instanceof Error && error.cause ? error.cause : error
  const code = (cause as { code?: unknown } | null)?.code
  return typeof code === 'string' ? code : 'unknown error'
}
