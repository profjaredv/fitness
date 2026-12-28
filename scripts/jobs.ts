// Hourly entry point for the Railway `jobs` service. It must always exit.
// Emails (PLAN.md section 4) are added in Phase 4.
import { closeDb } from '../src/db/index.ts'
import { hasTokenKey } from '../src/lib/tonal/token-box.ts'
import { runDueSync } from '../src/server/sync.ts'
import { closeDueWeeks } from '../src/server/weeks.ts'

try {
  if (!hasTokenKey()) console.error('Tonal sync is skipped because TOKEN_ENCRYPTION_KEY is missing or not valid.')
  const synced = await runDueSync(new Date())
  console.log(
    synced
      ? `Synced ${synced.people} members. Added ${synced.added} workouts. ${synced.failed} failed.`
      : 'No Tonal sync is due.',
  )
  console.log(`Closed ${await closeDueWeeks(new Date())} weekly scores.`)
} finally {
  await closeDb()
}
