// Applies the committed migrations in ./drizzle. Runs before every start, so it must be safe to repeat.
import { drizzle } from 'drizzle-orm/node-postgres'
import { migrate } from 'drizzle-orm/node-postgres/migrator'
import pg from 'pg'

const LOCK = 7_261_001

async function run() {
  const url = process.env.DATABASE_URL
  if (!url) throw new Error('DATABASE_URL is not set')
  if (!URL.canParse(url)) throw new Error('DATABASE_URL is not a valid address')

  const client = new pg.Client({ connectionString: url, connectionTimeoutMillis: 15_000 })
  await client.connect()
  try {
    // Two copies of the app can start together during a deploy, so only one migrates at a time.
    await client.query('select pg_advisory_lock($1)', [LOCK])
    await migrate(drizzle(client), { migrationsFolder: './drizzle' })
    console.log('Migrations are up to date.')
  } finally {
    await client.end()
  }
}

try {
  await run()
} catch (error) {
  // Print the message only. The full error can include connection details.
  const cause = error instanceof Error && error.cause instanceof Error ? error.cause : error
  const { code, message } = cause as { code?: string; message?: string }
  console.error(`Migrations failed: ${[code, message].filter(Boolean).join(' ')}`)
  process.exitCode = 1
}
