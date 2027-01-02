import { appendFile } from 'node:fs/promises'
import { and, eq, gt, ne } from 'drizzle-orm'
import { generateRequestDetails, generateVAPIDKeys } from 'web-push'
import { z } from 'zod'
import { getDb } from '../db/index.ts'
import { authSession, members, messages, pushKeys, pushSubscriptions } from '../db/schema.ts'
import { FAMILY } from '../lib/nudges.ts'
import { hasTokenKey, openToken, sealToken } from '../lib/tonal/token-box.ts'
import { getUnread } from './messages.ts'

// The browser names the address that the server will contact, so only the real notification services are allowed.
const services = [
  /^fcm\.googleapis\.com$/, /^jmt17\.google\.com$/, /(^|\.)push\.apple\.com$/,
  /(^|\.)push\.services\.mozilla\.com$/, /(^|\.)notify\.windows\.com$/,
]
function isPushService(value: string) {
  if (!URL.canParse(value)) return false
  const url = new URL(value)
  return url.protocol === 'https:' && !url.port && !url.username && services.some(s => s.test(url.hostname))
}

export const subscriptionInput = z.object({
  endpoint: z.string().max(2000).refine(isPushService, 'This browser’s notifications are not supported.'),
  keys: z.object({
    p256dh: z.string().regex(/^[\w-]{80,100}={0,2}$/, 'This browser’s notifications are not supported.'),
    auth: z.string().regex(/^[\w-]{20,40}={0,2}$/, 'This browser’s notifications are not supported.'),
  }),
})

/** The board's own key pair for notifications. It is made once, and the private half is stored encrypted. */
async function getKeys() {
  const db = getDb()
  const read = async () => (await db.select().from(pushKeys).where(eq(pushKeys.id, 1)))[0]
  let row = await read()
  if (!row) {
    const made = generateVAPIDKeys()
    const { sealed, keyVersion } = sealToken(made.privateKey, 'board', 'push')
    await db
      .insert(pushKeys)
      .values({ id: 1, publicKey: made.publicKey, encryptedPrivateKey: sealed, keyVersion })
      .onConflictDoNothing()
    row = await read()
  }
  return { publicKey: row!.publicKey, privateKey: openToken(row!.encryptedPrivateKey, row!.keyVersion, 'board', 'push') }
}

/** What a browser needs to subscribe, or null when notifications cannot work on this server. */
export async function getPushKey() {
  if (!hasTokenKey()) return null
  try {
    return (await getKeys()).publicKey
  } catch (error) {
    console.error(`The notification keys could not be read: ${error instanceof Error ? error.name : 'unknown'}`)
    return null
  }
}

/** Turns notifications on for one device. Signing out deletes the session, which deletes this with it. */
export async function savePush(memberId: string, sessionId: string, input: z.infer<typeof subscriptionInput>) {
  const row = { memberId, sessionId, p256dh: input.keys.p256dh, auth: input.keys.auth }
  await getDb()
    .insert(pushSubscriptions)
    .values({ endpoint: input.endpoint, ...row })
    .onConflictDoUpdate({ target: pushSubscriptions.endpoint, set: row })
}

const own = (memberId: string, endpoint: string) =>
  and(eq(pushSubscriptions.endpoint, endpoint), eq(pushSubscriptions.memberId, memberId))

export async function hasPush(memberId: string, endpoint: string) {
  return (await getDb().select({ id: pushSubscriptions.endpoint }).from(pushSubscriptions).where(own(memberId, endpoint))).length > 0
}

export async function removePush(memberId: string, endpoint: string) {
  await getDb().delete(pushSubscriptions).where(own(memberId, endpoint))
}

type Notice = { title: string; body: string; url: string; tag: string; unread?: number }
type Device = Pick<typeof pushSubscriptions.$inferSelect, 'endpoint' | 'p256dh' | 'auth'>

/** Sends to one device. The text is encrypted for that device, so the notification service cannot read it. */
async function deliver(device: Device, notice: Notice) {
  // Lets tests read notifications from a file. It is ignored on Railway.
  const outbox = process.env.PUSH_OUTBOX_FILE
  if (outbox && !process.env.RAILWAY_ENVIRONMENT_ID) {
    await appendFile(outbox, `${JSON.stringify(notice)}\n`)
    return
  }
  const { publicKey, privateKey } = await getKeys()
  const request = generateRequestDetails(
    { endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth } },
    JSON.stringify(notice),
    {
      vapidDetails: { subject: process.env.BETTER_AUTH_URL!, publicKey, privateKey },
      // A nudge from yesterday is not worth a buzz.
      TTL: 24 * 60 * 60,
      urgency: 'high',
    },
  )
  // fetch works out the length itself.
  const headers = Object.fromEntries(
    Object.entries(request.headers).filter(([k]) => k !== 'Content-Length').map(([k, v]) => [k, String(v)]),
  )
  const response = await fetch(request.endpoint, {
    method: 'POST',
    headers,
    body: new Uint8Array(request.body!),
    redirect: 'error',
    signal: AbortSignal.timeout(10_000),
  })
  if (response.status === 404 || response.status === 410) {
    await getDb().delete(pushSubscriptions).where(eq(pushSubscriptions.endpoint, device.endpoint))
  } else if (!response.ok) {
    // Never log the address. Anyone who has it could try to send to that device.
    console.error(`A notification was refused with ${response.status} by ${new URL(device.endpoint).hostname}`)
  }
}

async function deliverAll(sends: { device: Device; notice: Notice }[]) {
  const results = await Promise.allSettled(sends.map(s => deliver(s.device, s.notice)))
  for (const r of results) {
    if (r.status === 'rejected') console.error(`A notification failed: ${r.reason instanceof Error ? r.reason.name : 'unknown'}`)
  }
}

/** Tells the other person, or everyone else, about a message. A problem here never affects the message itself. */
export async function notifyMessage(messageId: string, now: Date) {
  const db = getDb()
  const [message] = await db
    .select({ body: messages.body, to: messages.toMemberId, fromId: messages.fromMemberId, from: members.displayName })
    .from(messages)
    .innerJoin(members, eq(messages.fromMemberId, members.id))
    .where(eq(messages.id, messageId))
  if (!message) return
  const devices = await db
    .select({ memberId: members.id, endpoint: pushSubscriptions.endpoint, p256dh: pushSubscriptions.p256dh, auth: pushSubscriptions.auth })
    .from(pushSubscriptions)
    .innerJoin(members, eq(pushSubscriptions.memberId, members.id))
    .innerJoin(authSession, eq(pushSubscriptions.sessionId, authSession.id))
    .where(
      and(
        eq(members.active, true),
        gt(authSession.expiresAt, now),
        message.to ? eq(members.id, message.to) : ne(members.id, message.fromId),
      ),
    )
  const unread = new Map<string, number>()
  for (const id of new Set(devices.map(d => d.memberId))) unread.set(id, (await getUnread(id)).length)
  const thread = message.to ? message.fromId : FAMILY
  await deliverAll(
    devices.map(device => ({
      device,
      notice: {
        title: message.to ? message.from : `${message.from} to everyone`,
        body: message.body.length > 180 ? `${message.body.slice(0, 180)}…` : message.body,
        url: `/messages/${thread}`,
        tag: thread,
        unread: unread.get(device.memberId),
      },
    })),
  )
}

/** Shows right away that notifications work on the device that just turned them on. */
export const confirmPush = (input: z.infer<typeof subscriptionInput>) =>
  deliverAll([
    {
      device: { endpoint: input.endpoint, ...input.keys },
      notice: { title: 'Notifications are on', body: 'Messages and nudges from your family will show up here.', url: '/messages', tag: 'board' },
    },
  ])
