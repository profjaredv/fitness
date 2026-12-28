// Creates the admin from ADMIN_EMAIL. Safe to run on every deploy.
import { closeDb } from '../src/db/index.ts'
import { seedAdmin } from '../src/server/members.ts'

const email = process.env.ADMIN_EMAIL
if (!email) {
  console.warn('ADMIN_EMAIL is not set, so no admin was created.')
} else {
  try {
    console.log(`Admin: ${await seedAdmin(email)}.`)
  } finally {
    await closeDb()
  }
}
