import { and, asc, count, desc, eq, gte, isNull, ne, or, type SQL, sql } from 'drizzle-orm'
import { z } from 'zod'
import { getDb } from '../db/index.ts'
import { members, messageReads, messages } from '../db/schema.ts'
import { FAMILY, familyNudges, personNudges } from '../lib/nudges.ts'
import { pacificDate, pacificInstant } from '../lib/time.ts'
import { asMember, UserError } from './guard.ts'

/** `family`, or the other person's member ID. */
export const threadField = z.union([z.literal(FAMILY), z.uuid()], 'That conversation was not found.')
export const messageInput = z.object({
  /** Made by the sender's device, so that sending again after a lost connection does not post twice. */
  id: z.uuid('Reload this page and try again.'),
  body: z.string().trim().min(1, 'Write a message first.').max(1000, 'Keep messages under 1,000 characters.'),
})

const SHOWN = 100
const PER_MINUTE = 20

/** The messages in one thread. Private ones match only when the viewer sent or received them. */
const inThread = (viewerId: string, thread: string) =>
  thread === FAMILY
    ? isNull(messages.toMemberId)
    : or(
        and(eq(messages.fromMemberId, viewerId), eq(messages.toMemberId, thread)),
        and(eq(messages.fromMemberId, thread), eq(messages.toMemberId, viewerId)),
      )

async function activeMember(memberId: string) {
  const [person] = await getDb()
    .select({ id: members.id, name: members.displayName, color: members.color })
    .from(members)
    .where(and(eq(members.id, memberId), eq(members.active, true)))
  return person ?? null
}

/**
 * Returns the new message's ID, or null when it was already saved. The sender's row lock makes their messages
 * save one at a time, so that the limits hold.
 */
async function send(
  fromId: string,
  thread: string,
  now: Date,
  message: { id?: string; body: string; nudge?: string },
): Promise<string | null> {
  if (thread === fromId) throw new UserError('Send this to someone else.')
  if (thread !== FAMILY && !(await activeMember(thread))) throw new UserError('That person was not found.')
  const toMemberId = thread === FAMILY ? null : thread
  return asMember(fromId, async tx => {
    const since = (at: Date) => and(eq(messages.fromMemberId, fromId), gte(messages.createdAt, at))
    const [recent] = await tx.select({ n: count() }).from(messages).where(since(new Date(now.getTime() - 60_000)))
    if (recent!.n >= PER_MINUTE) throw new UserError('That is a lot of messages. Wait a minute and try again.')
    if (message.nudge) {
      const [sent] = await tx
        .select({ id: messages.id })
        .from(messages)
        .where(and(since(pacificInstant(pacificDate(now))), inThread(fromId, thread), eq(messages.nudge, message.nudge)))
      if (sent) throw new UserError('You already sent that one today.')
    }
    const [saved] = await tx
      .insert(messages)
      .values({ fromMemberId: fromId, toMemberId, createdAt: now, ...message })
      .onConflictDoNothing()
      .returning({ id: messages.id })
    return saved?.id ?? null
  })
}

export const sendMessage = (fromId: string, thread: string, input: z.infer<typeof messageInput>, now: Date) =>
  send(fromId, thread, now, input)

export async function sendNudge(fromId: string, thread: string, nudge: string, now: Date) {
  const texts: Record<string, string> = thread === FAMILY ? familyNudges : personNudges
  if (!Object.hasOwn(texts, nudge)) throw new UserError('That nudge was not found.')
  return send(fromId, thread, now, { body: texts[nudge]!, nudge })
}

export async function deleteMessage(memberId: string, id: string) {
  const gone = await getDb()
    .delete(messages)
    .where(and(eq(messages.id, id), eq(messages.fromMemberId, memberId)))
    .returning({ id: messages.id })
  if (gone.length === 0) throw new UserError('That message was not found.')
}

/** One thread with its newest messages, oldest first. Null when there is no such person. */
export async function getThread(viewerId: string, thread: string) {
  const person = thread === FAMILY ? null : thread === viewerId ? undefined : ((await activeMember(thread)) ?? undefined)
  if (person === undefined) return null
  const rows = await getDb()
    .select({
      id: messages.id, body: messages.body, nudge: messages.nudge, createdAt: messages.createdAt,
      fromId: messages.fromMemberId, from: members.displayName, color: members.color,
    })
    .from(messages)
    .innerJoin(members, eq(messages.fromMemberId, members.id))
    .where(inThread(viewerId, thread))
    .orderBy(desc(messages.createdAt), desc(messages.id))
    .limit(SHOWN + 1)
  return {
    person,
    more: rows.length > SHOWN,
    messages: rows.slice(0, SHOWN).reverse().map(({ fromId, ...row }) => ({ ...row, mine: fromId === viewerId })),
  }
}

const threadOf = (viewerId: string): SQL<string> =>
  sql`case when ${messages.toMemberId} is null then ${FAMILY}::text
    when ${messages.fromMemberId} = ${viewerId}::uuid then ${messages.toMemberId}::text
    else ${messages.fromMemberId}::text end`

/** Messages from others that this member has not seen, newest first. A removed person's private ones are left out. */
export function getUnread(viewerId: string) {
  return getDb()
    .select({
      id: messages.id, body: messages.body, from: members.displayName, color: members.color,
      thread: sql<string>`case when ${messages.toMemberId} is null then ${FAMILY}::text else ${messages.fromMemberId}::text end`,
    })
    .from(messages)
    .innerJoin(members, eq(messages.fromMemberId, members.id))
    .leftJoin(
      messageReads,
      and(
        eq(messageReads.memberId, viewerId),
        sql`${messageReads.thread} = case when ${messages.toMemberId} is null then ${FAMILY}::text else ${messages.fromMemberId}::text end`,
      ),
    )
    .where(
      and(
        ne(messages.fromMemberId, viewerId),
        or(isNull(messages.toMemberId), and(eq(messages.toMemberId, viewerId), eq(members.active, true))),
        // Someone new does not start with everything the family ever wrote as unread.
        sql`${messages.createdAt} > coalesce(${messageReads.readAt}, (select m.created_at from members m where m.id = ${viewerId}::uuid))`,
      ),
    )
    .orderBy(desc(messages.createdAt), desc(messages.id))
}

/** The family chat first, then everyone else, with the most recent conversation on top. */
export async function getThreads(viewerId: string) {
  const db = getDb()
  const thread = threadOf(viewerId)
  const [people, newest, unread] = await Promise.all([
    db
      .select({ id: members.id, name: members.displayName, color: members.color })
      .from(members)
      .where(and(eq(members.active, true), ne(members.id, viewerId)))
      .orderBy(asc(members.createdAt)),
    db
      .select({ thread: thread.as('thread'), body: messages.body, at: messages.createdAt, fromId: messages.fromMemberId, from: members.displayName })
      .from(messages)
      .innerJoin(members, eq(messages.fromMemberId, members.id))
      .where(
        and(
          or(isNull(messages.toMemberId), eq(messages.toMemberId, viewerId), eq(messages.fromMemberId, viewerId)),
          sql`not exists (select 1 from messages n where n.created_at > ${messages.createdAt} and (
            (${messages.toMemberId} is null and n.to_member_id is null)
            or (n.from_member_id = ${messages.fromMemberId} and n.to_member_id = ${messages.toMemberId})
            or (n.from_member_id = ${messages.toMemberId} and n.to_member_id = ${messages.fromMemberId})))`,
        ),
      ),
    getUnread(viewerId),
  ])
  const details = (id: string) => {
    const last = newest.find(n => n.thread === id)
    return {
      last: last ? { body: last.body, at: last.at, from: last.fromId === viewerId ? 'You' : last.from } : null,
      unread: unread.filter(u => u.thread === id).length,
    }
  }
  const others = people.map(p => ({ ...p, ...details(p.id) }))
  others.sort((a, b) => (b.last?.at.getTime() ?? 0) - (a.last?.at.getTime() ?? 0))
  return { family: details(FAMILY), people: others }
}

/** Remembers the newest message that was on the screen. It never moves backward. */
export async function markRead(viewerId: string, thread: string, messageId: string) {
  const db = getDb()
  const [message] = await db
    .select({ at: messages.createdAt })
    .from(messages)
    .where(and(eq(messages.id, messageId), inThread(viewerId, thread)))
  if (!message) return
  await db
    .insert(messageReads)
    .values({ memberId: viewerId, thread, readAt: message.at })
    .onConflictDoUpdate({
      target: [messageReads.memberId, messageReads.thread],
      set: { readAt: sql`greatest(${messageReads.readAt}, excluded.read_at)` },
    })
}
