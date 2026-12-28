// Hourly entry point for the Railway `jobs` service. It must always exit.
// Tonal sync and emails (PLAN.md section 4) are added in Phases 3 and 4.
import { closeDb } from '../src/db/index.ts'
import { closeDueWeeks } from '../src/server/weeks.ts'

try {
  console.log(`Closed ${await closeDueWeeks(new Date())} weekly scores.`)
} finally {
  await closeDb()
}
