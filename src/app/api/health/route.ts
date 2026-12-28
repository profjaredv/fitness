import { sql } from 'drizzle-orm'
import { getDb } from '@/db'

export const dynamic = 'force-dynamic'

/** Railway calls this before it sends traffic to a new deploy. */
export async function GET() {
  try {
    await getDb().execute(sql`select 1`)
    return Response.json({ ok: true })
  } catch {
    console.error('Health check could not reach the database')
    return Response.json({ ok: false }, { status: 503 })
  }
}
