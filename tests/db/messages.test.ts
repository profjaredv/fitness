import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { eq, sql } from 'drizzle-orm'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { closeDb, getDb } from '@/db'
import { cheers, members, messages } from '@/db/schema'
import { pacificInstant } from '@/lib/time'
import { addMember, removeMember } from '@/server/members'
import { deleteMessage, getThread, getThreads, getUnread, markRead, sendMessage, sendNudge } from '@/server/messages'

const now = pacificInstant('2026-06-10', '20:00')
const later = (minutes: number) => new Date(now.getTime() + minutes * 60_000)
let nadia: string
let otis: string
let omar: string

beforeEach(async () => {
  await getDb().execute(sql`truncate auth_user, members, board_settings cascade`)
  for (const name of ['Nadia', 'Otis', 'Omar']) await addMember({ name, email: `${name.toLowerCase()}@example.com` })
  await getDb().update(members).set({ createdAt: pacificInstant('2026-06-01') })
  const people = await getDb().select().from(members)
  ;[nadia, otis, omar] = ['Nadia', 'Otis', 'Omar'].map(n => people.find(p => p.displayName === n)!.id) as [string, string, string]
})
afterAll(closeDb)

const write = (from: string, to: string, body: string, at = now, id: string = randomUUID()) => sendMessage(from, to, { id, body }, at)
const bodies = async (viewer: string, thread: string) => (await getThread(viewer, thread))?.messages.map(m => m.body)

describe('messages', () => {
  it('shows private messages to two people and family messages to everyone', async () => {
    await write(nadia, otis, 'Just us')
    await write(otis, nadia, 'Yes', later(1))
    await write(omar, 'family', 'Hello all', later(2))
    expect(await bodies(nadia, otis)).toEqual(['Just us', 'Yes'])
    expect((await getThread(otis, nadia))?.messages.map(m => m.mine)).toEqual([false, true])
    expect(await bodies(omar, nadia)).toEqual([])
    expect(await bodies(omar, otis)).toEqual([])
    expect(await bodies(nadia, 'family')).toEqual(['Hello all'])
    expect(JSON.stringify(await getThreads(omar))).not.toContain('Just us')
    expect(JSON.stringify(await getUnread(omar))).not.toContain('Just us')
    expect(await getThread(nadia, nadia)).toBeNull()
    expect(await getThread(nadia, randomUUID())).toBeNull()
  })

  it('counts new messages until they are read, without going backward', async () => {
    const [first, second] = [randomUUID(), randomUUID()]
    await write(otis, nadia, 'One', now, first)
    await write(otis, nadia, 'Two', later(1), second)
    await write(omar, 'family', 'Three', later(2))
    await write(nadia, 'family', 'Mine', later(3))
    expect((await getUnread(nadia)).map(m => [m.thread, m.body])).toEqual([['family', 'Three'], [otis, 'Two'], [otis, 'One']])
    const threads = await getThreads(nadia)
    expect(threads.family).toMatchObject({ unread: 1, last: { body: 'Mine', from: 'You' } })
    expect(threads.people.map(p => [p.name, p.unread, p.last?.body])).toEqual([['Otis', 2, 'Two'], ['Omar', 0, undefined]])
    await markRead(nadia, otis, second)
    await markRead(nadia, otis, first)
    expect((await getUnread(nadia)).map(m => m.body)).toEqual(['Three'])
    // Someone else's message ID changes nothing.
    await markRead(omar, nadia, first)
    expect((await getUnread(omar)).map(m => m.body)).toEqual(['Mine'])
  })

  it('does not show someone new the whole past as unread', async () => {
    await write(otis, 'family', 'Old news')
    await getDb().update(members).set({ createdAt: later(5) }).where(eq(members.id, omar))
    expect(await getUnread(omar)).toEqual([])
    expect(await bodies(omar, 'family')).toEqual(['Old news'])
  })

  it('posts a repeated send once, and stops a flood', async () => {
    const id = randomUUID()
    await write(nadia, otis, 'Once', now, id)
    await write(nadia, otis, 'Once', now, id)
    expect(await bodies(nadia, otis)).toEqual(['Once'])
    const sent = await Promise.allSettled(Array.from({ length: 25 }, (_, i) => write(nadia, 'family', `m${i}`)))
    expect(sent.filter(s => s.status === 'fulfilled')).toHaveLength(19)
    await write(nadia, 'family', 'Later', later(2))
  })

  it('lets only the sender delete a message', async () => {
    const id = randomUUID()
    await write(nadia, 'family', 'Oops', now, id)
    await expect(deleteMessage(otis, id)).rejects.toThrow('not found')
    await deleteMessage(nadia, id)
    expect(await bodies(otis, 'family')).toEqual([])
  })

  it('leaves out someone who was removed', async () => {
    await write(omar, nadia, 'Private')
    await write(omar, 'family', 'Public')
    await removeMember(nadia, omar)
    expect((await getUnread(nadia)).map(m => m.body)).toEqual(['Public'])
    expect((await getThreads(nadia)).people.map(p => p.name)).toEqual(['Otis'])
    await expect(write(nadia, omar, 'Hi')).rejects.toThrow('not found')
    await expect(write(omar, nadia, 'Hi')).rejects.toThrow('no longer active')
    await expect(write(nadia, nadia, 'Hi')).rejects.toThrow('someone else')
  })
})

it('sends each nudge once a day to each person', async () => {
  await sendNudge(otis, nadia, 'move', now)
  await expect(sendNudge(otis, nadia, 'move', later(60))).rejects.toThrow('already sent')
  await sendNudge(otis, nadia, 'cheer', now)
  await sendNudge(otis, omar, 'move', now)
  await sendNudge(otis, nadia, 'move', pacificInstant('2026-06-11', '00:01'))
  await sendNudge(otis, 'family', 'who', now)
  await expect(sendNudge(otis, 'family', 'who', now)).rejects.toThrow('already sent')
  await expect(sendNudge(otis, 'family', 'move', now)).rejects.toThrow('not found')
  await expect(sendNudge(otis, nadia, 'toString', now)).rejects.toThrow('not found')
  expect((await getUnread(nadia)).map(m => m.body).sort()).toEqual(['Time to move!', 'Time to move!', 'Who’s working out today?', 'You’ve got this!'])
})

it('copies the first version of nudges into messages', async () => {
  await getDb().insert(cheers).values({ fromMemberId: otis, toMemberId: nadia, kind: 'race', date: '2026-06-10', createdAt: now })
  const migration = readFileSync('drizzle/0009_messages.sql', 'utf8')
  await getDb().execute(sql.raw(migration.slice(migration.indexOf('INSERT INTO "messages"'))))
  expect(await getDb().select().from(messages)).toMatchObject([{ fromMemberId: otis, toMemberId: nadia, body: 'Catch me if you can!', nudge: 'race' }])
})
