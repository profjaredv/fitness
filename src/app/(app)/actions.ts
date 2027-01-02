'use server'

import { revalidatePath } from 'next/cache'
import { headers } from 'next/headers'
import { redirect, unstable_rethrow } from 'next/navigation'
import { after } from 'next/server'
import { z } from 'zod'
import { isDate, pacificInstant } from '@/lib/time'
import { getAuth } from '@/server/auth'
import { checkInInput, sendCheckIn } from '@/server/check-ins'
import { UserError } from '@/server/guard'
import { disconnectGoogle, getGoogleConnection, syncGoogleNow } from '@/server/google'
import { createInvite, emailInvite } from '@/server/invites'
import { goalInput, setGoal } from '@/server/goals'
import { addMember, memberInput, profileInput, removeMember, updateProfile } from '@/server/members'
import { deleteMessage, markRead, messageInput, sendMessage, sendNudge, threadField } from '@/server/messages'
import * as plans from '@/server/plans'
import { confirmPush, hasPush, notifyMessage, removePush, savePush, subscriptionInput } from '@/server/push'
import { dismissProgram, getNewProgram, syncNow } from '@/server/sync'
import { disconnectTonal, getTonalConnection, setTonalEnabled } from '@/server/tonal'
import { requireAdmin, requireDevice, requireMember } from '@/server/viewer'
import { closeReopenedWeek, reopenWeek, setVerifiedOnly } from '@/server/weeks'
import { deleteWorkout, logWorkout, matchToday, setConfirmed, setMatch, splitCopy, updateWorkout, workoutInput } from '@/server/workouts'

export type ActionResult = { error: string } | null

/** Turns expected problems into a message for the form. Logs only the kind of any other error. */
async function run(change: () => Promise<unknown>): Promise<ActionResult> {
  try {
    await change()
  } catch (error) {
    unstable_rethrow(error)
    if (error instanceof UserError) return { error: error.message }
    if (error instanceof z.ZodError) return { error: error.issues[0]?.message ?? 'Check the form and try again.' }
    console.error(`An action failed: ${error instanceof Error ? error.name : 'unknown'}`)
    return { error: 'That did not save. Try again.' }
  }
  revalidatePath('/', 'layout')
  return null
}

const text = (form: FormData, name: string) => String(form.get(name) ?? '')
const id = (form: FormData, name = 'id') => z.uuid('That item was not found.').parse(form.get(name))
const optionalId = (form: FormData, name: string) => (text(form, name) ? id(form, name) : null)
const number = (form: FormData, name: string) => (text(form, name).trim() ? Number(text(form, name)) : null)
const date = (form: FormData, name: string) => plans.dateField.parse(form.get(name))

// Plans

export async function createPlanAction(form: FormData) {
  const member = await requireMember()
  const result = await run(async () => {
    const days = form
      .getAll('weekday')
      .map(Number)
      .map(weekday => ({
        weekday,
        title: text(form, `title-${weekday}`) || text(form, 'name'),
        minutes: number(form, `minutes-${weekday}`),
      }))
    const input = plans.planInput.parse({
      name: text(form, 'name'),
      kind: text(form, 'kind'),
      startDate: text(form, 'startDate'),
      weeks: number(form, 'weeks'),
      days,
    })
    const now = new Date()
    // The form only says which program it is for. Everything else about it is looked up here.
    const programId = text(form, 'programId')
    const program = programId ? await getNewProgram(member.id, now) : null
    if (programId && program?.id !== programId) throw new UserError('Your Tonal program changed. Reload this page.')
    await plans.createPlan(member.id, input, now, program)
    await matchToday(member.id, now)
  })
  if (result) return result
  redirect('/plan')
}

export async function followProgramAction(form: FormData) {
  const member = await requireMember()
  return run(() => plans.followProgram(member.id, id(form), new Date()))
}

export async function endPlanAction(form: FormData) {
  const member = await requireMember()
  return run(() => plans.endPlan(member.id, id(form), new Date()))
}

export async function clearLeftoversAction(form: FormData) {
  const member = await requireMember()
  return run(() => plans.clearLeftovers(member.id, id(form), new Date()))
}

const plannedFields = (form: FormData) => ({
  title: text(form, 'title'),
  date: text(form, 'date'),
  minutes: number(form, 'minutes'),
})

export async function addPlannedAction(form: FormData) {
  const member = await requireMember()
  return run(() =>
    plans.addPlanned(member.id, plans.plannedInput.parse({ ...plannedFields(form), kind: text(form, 'kind') }), new Date()),
  )
}

export async function editPlannedAction(form: FormData) {
  const member = await requireMember()
  return run(() =>
    plans.editPlanned(member.id, id(form), plans.plannedInput.omit({ kind: true }).parse(plannedFields(form)), new Date()),
  )
}

export async function removePlannedAction(form: FormData) {
  const member = await requireMember()
  return run(() => plans.removePlanned(member.id, id(form), new Date()))
}

export async function copyWeekAction(form: FormData) {
  const member = await requireMember()
  return run(() => plans.copyWeek(member.id, date(form, 'week'), new Date()))
}

export async function movePlannedAction(form: FormData) {
  const member = await requireMember()
  return run(() => plans.movePlanned(member.id, id(form), date(form, 'date'), new Date()))
}

export async function excusePlannedAction(form: FormData) {
  const member = await requireMember()
  return run(() => plans.excusePlanned(member.id, id(form), plans.reasonField.parse(form.get('reason')), new Date()))
}

export async function explainPlannedAction(form: FormData) {
  const member = await requireMember()
  return run(() => plans.explainPlanned(member.id, id(form), plans.noteField.parse(form.get('note')), new Date()))
}

export async function undoPlannedAction(form: FormData) {
  const member = await requireMember()
  return run(() => plans.undoPlanned(member.id, id(form), new Date()))
}

export async function confirmWeekAction(form: FormData) {
  const member = await requireMember()
  return run(() => plans.confirmWeek(member.id, date(form, 'week'), new Date()))
}

export async function setRecoveryAction(form: FormData) {
  const member = await requireMember()
  return run(() => plans.setRecovery(member.id, date(form, 'week'), form.get('on') === 'yes', new Date()))
}

// Workouts

const workoutFields = (form: FormData) =>
  workoutInput.parse({
    kind: text(form, 'kind'),
    title: text(form, 'title'),
    minutes: number(form, 'minutes') ?? undefined,
    rating: number(form, 'rating') ?? undefined,
    distance: number(form, 'distance'),
    pounds: number(form, 'pounds'),
    note: text(form, 'note'),
  })

function startTime(value: string) {
  if (!value) return null
  const [day = '', time = ''] = value.split('T')
  if (!isDate(day) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new UserError('Check the start time.')
  return pacificInstant(day, time)
}

export async function logWorkoutAction(form: FormData) {
  const member = await requireMember()
  let saved = ''
  const result = await run(async () => {
    saved = await logWorkout(
      member.id,
      {
        ...workoutFields(form),
        logId: id(form, 'logId'),
        startedAt: startTime(text(form, 'startedAt')),
        plannedId: optionalId(form, 'plannedId'),
      },
      new Date(),
    )
  })
  if (result) return result
  redirect(`/today?logged=${saved}`)
}

export async function updateWorkoutAction(form: FormData) {
  const member = await requireMember()
  const result = await run(() => updateWorkout(member.id, id(form), workoutFields(form), new Date()))
  if (result) return result
  redirect('/today')
}

export async function setMatchAction(form: FormData) {
  const member = await requireMember()
  return run(() => setMatch(member.id, id(form), optionalId(form, 'plannedId'), new Date()))
}

export async function splitCopyAction(form: FormData) {
  const member = await requireMember()
  return run(() => splitCopy(member.id, id(form), new Date()))
}

export async function deleteWorkoutAction(form: FormData) {
  const member = await requireMember()
  const result = await run(() => deleteWorkout(member.id, id(form), new Date()))
  if (result) return result
  redirect('/today')
}

export async function confirmWorkoutAction(form: FormData) {
  const member = await requireMember()
  return run(() => setConfirmed(member.id, id(form), form.get('on') === 'yes', new Date()))
}

// Messages

/** Saves a message, then tells the other phones about it without making the sender wait. */
async function sendAndNotify(send: () => Promise<string | null>) {
  const sent: string[] = []
  const result = await run(async () => {
    const saved = await send()
    if (saved) sent.push(saved)
  })
  for (const messageId of sent) after(() => notifyMessage(messageId, new Date()))
  return result
}

export async function sendMessageAction(form: FormData) {
  const member = await requireMember()
  return sendAndNotify(async () =>
    sendMessage(member.id, threadField.parse(form.get('thread')), messageInput.parse({ id: form.get('id'), body: form.get('body') }), new Date()),
  )
}

export async function sendNudgeAction(form: FormData) {
  const member = await requireMember()
  return sendAndNotify(async () => sendNudge(member.id, threadField.parse(form.get('thread')), text(form, 'nudge'), new Date()))
}

export async function deleteMessageAction(form: FormData) {
  const member = await requireMember()
  return run(() => deleteMessage(member.id, id(form)))
}

/** Saves that the newest message on the screen was seen. Nothing on the page changes, so nothing is reloaded. */
export async function markReadAction(thread: string, messageId: string) {
  const member = await requireMember()
  await markRead(member.id, threadField.parse(thread), z.uuid().parse(messageId))
}

export async function sendCheckInAction(form: FormData) {
  const member = await requireMember()
  const result = await run(() =>
    sendCheckIn(
      member.id,
      date(form, 'week'),
      checkInInput.parse({ wentWell: text(form, 'wentWell'), changeNextWeek: text(form, 'changeNextWeek') }),
      new Date(),
    ),
  )
  if (result) return result
  redirect('/today')
}

// Notifications

export async function savePushAction(subscription: string): Promise<ActionResult> {
  const { member, sessionId } = await requireDevice()
  return run(async () => {
    const { data, error } = subscriptionInput.safeParse(JSON.parse(String(subscription)))
    if (error) throw new UserError('This browser’s notifications are not supported.')
    await savePush(member.id, sessionId, data)
    after(() => confirmPush(data))
  })
}

export async function hasPushAction(endpoint: string) {
  const member = await requireMember()
  return hasPush(member.id, String(endpoint))
}

export async function removePushAction(endpoint: string) {
  const member = await requireMember()
  await removePush(member.id, String(endpoint))
}

// Me

export async function updateProfileAction(form: FormData) {
  const member = await requireMember()
  return run(() =>
    updateProfile(
      member.id,
      profileInput.parse({ name: text(form, 'name'), showDetails: form.get('showDetails') === 'on' }),
    ),
  )
}

export async function setGoalAction(form: FormData) {
  const member = await requireMember()
  return run(() =>
    setGoal(
      member.id,
      goalInput.parse({
        level: form.get('level'),
        minutes: number(form, 'minutes'),
        ageRange: text(form, 'ageRange') || null,
        purpose: text(form, 'purpose'),
        sharePurpose: form.get('sharePurpose') === 'on',
      }),
      new Date(),
    ),
  )
}

export async function syncNowAction() {
  const member = await requireMember()
  const result = await run(() => syncNow(member.id, new Date()))
  // A sync that stops partway can still have saved workouts or ended the connection.
  revalidatePath('/', 'layout')
  return result
}

export type SyncResult = { app: string; message: string }

/** Syncs every app that this person has connected, at the same time. */
export async function syncAllAction(): Promise<SyncResult[]> {
  const member = await requireMember()
  const now = new Date()
  const [google, tonal] = await Promise.all([getGoogleConnection(member.id), getTonalConnection(member.id)])
  const sync = async (app: string, status: string | undefined, start: () => Promise<unknown>) => {
    if (!status) return []
    if (status !== 'connected') return [{ app, message: 'Connect it again to sync.' }]
    return [{ app, message: (await run(start))?.error ?? 'Synced.' }]
  }
  const results = await Promise.all([
    sync('Google Health', google?.status, () => syncGoogleNow(member.id, now)),
    sync('Tonal', tonal?.status, () => syncNow(member.id, now)),
  ])
  revalidatePath('/', 'layout')
  return results.flat()
}

export async function dismissProgramAction(form: FormData) {
  const member = await requireMember()
  const result = await run(() => dismissProgram(member.id, z.string().max(64).parse(form.get('programId'))))
  if (result) return result
  redirect('/plan')
}

export async function disconnectTonalAction() {
  const member = await requireMember()
  return run(() => disconnectTonal(member.id))
}

export async function syncGoogleNowAction() {
  const member = await requireMember()
  const result = await run(() => syncGoogleNow(member.id, new Date()))
  revalidatePath('/', 'layout')
  return result
}

export async function disconnectGoogleAction() {
  const member = await requireMember()
  return run(() => disconnectGoogle(member.id))
}

export async function signOutAction() {
  await getAuth().api.signOut({ headers: await headers() })
  redirect('/sign-in')
}

export async function signOutEverywhereAction() {
  await requireMember()
  const requestHeaders = await headers()
  await getAuth().api.revokeSessions({ headers: requestHeaders })
  await getAuth().api.signOut({ headers: requestHeaders })
  redirect('/sign-in')
}

// Admin

export async function addMemberAction(form: FormData) {
  await requireAdmin()
  return run(() => addMember(memberInput.parse({ name: text(form, 'name'), email: text(form, 'email') || undefined })))
}

export async function createInviteAction(memberId: string): Promise<{ url: string } | { error: string }> {
  await requireAdmin()
  let url = ''
  const result = await run(async () => {
    url = (await createInvite(z.uuid().parse(memberId), new Date())).url
  })
  return result ?? { url }
}

export async function emailInviteAction(form: FormData) {
  const admin = await requireAdmin()
  return run(() => emailInvite(id(form), admin.displayName, new Date()))
}

export async function removeMemberAction(form: FormData) {
  const admin = await requireAdmin()
  return run(() => removeMember(admin.id, id(form)))
}

export async function reopenWeekAction(form: FormData) {
  await requireAdmin()
  return run(() => reopenWeek(id(form), date(form, 'week'), new Date()))
}

export async function closeWeekAction(form: FormData) {
  await requireAdmin()
  return run(() => closeReopenedWeek(id(form), date(form, 'week'), new Date()))
}

export async function setVerifiedOnlyAction(form: FormData) {
  await requireAdmin()
  return run(() => setVerifiedOnly(form.get('on') === 'yes', new Date()))
}

export async function setTonalEnabledAction(form: FormData) {
  await requireAdmin()
  return run(() => setTonalEnabled(form.get('on') === 'yes'))
}
