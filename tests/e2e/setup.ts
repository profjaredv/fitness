import { execFileSync } from 'node:child_process'
import { rmSync } from 'node:fs'
import pg from 'pg'

/** Empties the test database and creates the admin. */
export default async function setup() {
  const url = process.env.DATABASE_URL ?? ''
  if (!url.endsWith('_test')) throw new Error('Set DATABASE_URL to a database whose name ends in _test')
  execFileSync('node', ['scripts/migrate.ts'], { stdio: 'inherit' })
  const client = new pg.Client({ connectionString: url })
  await client.connect()
  await client.query('truncate auth_user, members, board_settings, auth_rate_limit, auth_verification cascade')
  await client.end()
  rmSync('.outbox.e2e.jsonl', { force: true })
  rmSync('.push.e2e.jsonl', { force: true })
  execFileSync('node', ['scripts/seed-admin.ts'], { env: { ...process.env, ADMIN_EMAIL: 'admin@example.com' } })
}
