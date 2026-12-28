import { drizzle } from 'drizzle-orm/node-postgres'
import pg from 'pg'
import * as schema from './schema.ts'

let pool: pg.Pool | undefined

/** Opens the pool on first use, so that builds do not need a database. */
export function getDb() {
  if (!pool) {
    if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set')
    pool = new pg.Pool({
      connectionString: process.env.DATABASE_URL,
      max: 5,
      connectionTimeoutMillis: 5_000,
    })
    pool.on('error', () => console.error('An idle database connection was lost'))
  }
  return drizzle(pool, { schema })
}

export type Db = ReturnType<typeof getDb>
/** A transaction, or the database itself. */
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]

/** Closes the pool so that a script can exit. */
export async function closeDb() {
  await pool?.end()
  pool = undefined
}
