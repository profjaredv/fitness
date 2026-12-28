// Hourly entry point for the Railway `jobs` service. It must always exit.
// Phase 1 only proves that the service runs and reaches the database.
// The scheduled jobs in PLAN.md section 4 are added in Phases 3 and 4.
import pg from 'pg'

const url = process.env.DATABASE_URL
if (!url) throw new Error('DATABASE_URL is not set')

const client = new pg.Client({ connectionString: url })
await client.connect()
try {
  await client.query('select 1 from job_runs limit 1')
  const pacific = new Date().toLocaleString('en-US', { timeZone: 'America/Los_Angeles' })
  console.log(`Database reached at ${pacific} Pacific. No jobs exist yet.`)
} finally {
  await client.end()
}
