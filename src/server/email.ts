import { appendFile } from 'node:fs/promises'

/** Sends one email through Resend. Never log the subject or the text, because they can hold a sign-in code. */
export async function sendEmail(message: { to: string; subject: string; text: string }) {
  // Lets tests read emails from a file. It is ignored on Railway, where codes must never reach the disk.
  const outbox = process.env.EMAIL_OUTBOX_FILE
  if (outbox && !process.env.RAILWAY_ENVIRONMENT_ID) {
    await appendFile(outbox, `${JSON.stringify(message)}\n`)
    return
  }
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: process.env.EMAIL_FROM, ...message }),
    signal: AbortSignal.timeout(10_000),
  })
  if (!res.ok) throw new Error(`Resend returned ${res.status}`)
}
