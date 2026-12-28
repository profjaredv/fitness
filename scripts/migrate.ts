// Applies the committed migrations in ./drizzle. Railway runs this before each deploy.
import { drizzle } from 'drizzle-orm/node-postgres'
import { migrate } from 'drizzle-orm/node-postgres/migrator'
import pg from 'pg'

const url = process.env.DATABASE_URL
if (!url) throw new Error('DATABASE_URL is not set')

const client = new pg.Client({ connectionString: url })
await client.connect()
try {
  await migrate(drizzle(client), { migrationsFolder: './drizzle' })
  console.log('Migrations are up to date.')
} finally {
  await client.end()
}
