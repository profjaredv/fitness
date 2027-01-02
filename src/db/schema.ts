// Tables from PLAN.md section 6. Better Auth's tables are in auth-schema.ts.
// Times are stored in UTC. Week dates are Pacific calendar dates, and weeks start on Monday.
import {
  type AnyPgColumn,
  boolean,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import { authSession, authUser } from './auth-schema.ts'
import type { AgeRange, GoalLevel } from '../lib/goals.ts'
import type { ProgramWorkout } from '../lib/program.ts'

export * from './auth-schema.ts'

const id = () => uuid('id').primaryKey().defaultRandom()
const utc = (name: string) => timestamp(name, { withTimezone: true })
const createdAt = () => utc('created_at').notNull().defaultNow()
const memberId = () =>
  uuid('member_id')
    .notNull()
    .references(() => members.id, { onDelete: 'cascade' })

export type WorkoutDetails = {
  note?: string
  /** Pounds lifted, from Tonal or typed in. */
  volume?: number
  /** A walk counts toward a planned session only when that session is a walk. */
  walk?: boolean
  /** Exact active seconds from Google Health, for the pace. */
  seconds?: number
  inProgram?: boolean
  /** Null when Tonal was asked and had no program for this workout. Missing when it was not asked yet. */
  program?: {
    id: string
    name: string
    coach: string | null
    week: number | null
    day: number | null
    weeks: number | null
    perWeek: number | null
  } | null
} | null

/** What Google sent in the last sync, so that the person can see why a workout is missing. Only they see it. */
export type GoogleReport = {
  received: number
  added: number
  /** Records that did not have the expected shape, and the first field that was wrong. */
  unreadable: number
  field: string | null
  /** `type` and `app` are Google's own names. Reports saved before they were added do not have them. */
  newest: { title: string; at: string; type?: string; app?: string } | null
}

export const activityKind = pgEnum('activity_kind', ['tonal', 'run', 'stretch', 'other'])
export const planSource = pgEnum('plan_source', ['tonal', 'manual'])
export const planStatus = pgEnum('plan_status', ['active', 'finished', 'archived'])
export const plannedStatus = pgEnum('planned_status', ['planned', 'done', 'missed', 'moved', 'excused'])
export const sessionSource = pgEnum('session_source', ['tonal', 'import', 'manual', 'google'])
export const connectionStatus = pgEnum('connection_status', ['connected', 'reconnect_needed'])
export const cheerKind = pgEnum('cheer_kind', ['cheer', 'help', 'race'])
export const weekStatus = pgEnum('week_status', ['open', 'locked', 'paused', 'reopened'])
export const jobStatus = pgEnum('job_status', ['running', 'succeeded', 'failed'])

export const members = pgTable('members', {
  id: id(),
  // Null after a member is removed. Their training history stays, and they can no longer sign in.
  userId: text('user_id')
    .unique()
    .references(() => authUser.id, { onDelete: 'set null' }),
  displayName: text('display_name').notNull(),
  color: text('color').notNull(),
  isAdmin: boolean('is_admin').notNull().default(false),
  showDetails: boolean('show_details').notNull().default(false),
  // Shown only to this person. It changes the suggested goal and nothing else.
  ageRange: text('age_range').$type<AgeRange>(),
  /** What they are training for, in their own words. */
  purpose: text('purpose'),
  sharePurpose: boolean('share_purpose').notNull().default(false),
  active: boolean('active').notNull().default(true),
  createdAt: createdAt(),
})

/** Links that let an invited person set the address they sign in with. Only a hash of each token is kept. */
export const memberInvites = pgTable('member_invites', {
  id: id(),
  memberId: memberId(),
  tokenHash: text('token_hash').notNull().unique(),
  expiresAt: utc('expires_at').notNull(),
})

export const tonalConnections = pgTable('tonal_connections', {
  memberId: memberId().primaryKey(),
  tonalUserId: text('tonal_user_id').notNull(),
  connectedAt: utc('connected_at').notNull().defaultNow(),
  encryptedRefreshToken: text('encrypted_refresh_token').notNull(),
  keyVersion: integer('key_version').notNull(),
  status: connectionStatus('status').notNull().default('connected'),
  lastSyncedAt: utc('last_synced_at'),
  // Set while a sync runs, so that two syncs cannot use the same refresh token.
  syncingSince: utc('syncing_since'),
  lastAttemptAt: utc('last_attempt_at'),
  // Our own short summary of the last problem. Never holds Tonal's text.
  lastError: text('last_error'),
  // The Tonal program this person chose not to follow on the board.
  dismissedProgramId: text('dismissed_program_id'),
})

export const googleConnections = pgTable('google_connections', {
  memberId: memberId().primaryKey(),
  connectedAt: utc('connected_at').notNull().defaultNow(),
  encryptedRefreshToken: text('encrypted_refresh_token').notNull(),
  keyVersion: integer('key_version').notNull(),
  status: connectionStatus('status').notNull().default('connected'),
  lastSyncedAt: utc('last_synced_at'),
  syncingSince: utc('syncing_since'),
  lastAttemptAt: utc('last_attempt_at'),
  // Our own short summary of the last problem. Never holds Google's text.
  lastError: text('last_error'),
  lastReport: jsonb('last_report').$type<GoogleReport>(),
})

/** One row per try, removed after a success. Limits password guessing to 5 failures an hour. */
export const tonalAttempts = pgTable(
  'tonal_attempts',
  { id: id(), memberId: memberId(), at: utc('at').notNull() },
  t => [index('tonal_attempts_member_idx').on(t.memberId, t.at)],
)

/** A single row of settings for the whole board. */
export const boardSettings = pgTable('board_settings', {
  id: integer('id').primaryKey().default(1),
  tonalEnabled: boolean('tonal_enabled').notNull().default(true),
  /** Set when Tonal refuses a request. Nothing contacts Tonal before this time. */
  tonalBlockedUntil: utc('tonal_blocked_until'),
  /** The Monday from which only verified and confirmed workouts earn points. Null while every workout does. */
  verifiedFrom: date('verified_from'),
})

export const plans = pgTable(
  'plans',
  {
    id: id(),
    memberId: memberId(),
    name: text('name').notNull(),
    kind: activityKind('kind').notNull(),
    source: planSource('source').notNull(),
    tonalProgramId: text('tonal_program_id'),
    coach: text('coach'),
    // True once the dated sessions carry the names of the program's own workouts.
    followsProgram: boolean('follows_program').notNull().default(false),
    startDate: date('start_date').notNull(),
    weeks: integer('weeks').notNull(),
    status: planStatus('status').notNull().default('active'),
    createdAt: createdAt(),
  },
  t => [index('plans_member_idx').on(t.memberId)],
)

/** Program schedules from Tonal's catalog. They hold nothing about any member. */
export const tonalPrograms = pgTable('tonal_programs', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  schedule: jsonb('schedule').$type<ProgramWorkout[]>().notNull(),
  fetchedAt: utc('fetched_at').notNull(),
})

export const planDays = pgTable(
  'plan_days',
  {
    id: id(),
    planId: uuid('plan_id')
      .notNull()
      .references(() => plans.id, { onDelete: 'cascade' }),
    // 0 is the typical week. Single weeks are edited in planned_sessions, which holds the real dates.
    weekNumber: integer('week_number').notNull().default(0),
    // 1 is Monday and 7 is Sunday.
    weekday: smallint('weekday').notNull(),
    title: text('title').notNull(),
    kind: activityKind('kind').notNull(),
    targetMinutes: integer('target_minutes'),
    targetDistance: doublePrecision('target_distance'),
  },
  t => [index('plan_days_plan_week_idx').on(t.planId, t.weekNumber)],
)

export const sessions = pgTable(
  'sessions',
  {
    id: id(),
    memberId: memberId(),
    source: sessionSource('source').notNull(),
    // Manual logs use an ID made on the phone, so a retry cannot create a second copy.
    externalId: text('external_id').notNull(),
    kind: activityKind('kind').notNull(),
    title: text('title').notNull(),
    startedAt: utc('started_at').notNull(),
    minutes: integer('minutes').notNull(),
    distance: doublePrecision('distance'),
    rating: smallint('rating'),
    // Set when Tonal recorded the workout, or when Google Health says that a device measured it.
    verified: boolean('verified').notNull().default(false),
    // Another family member who vouched for a workout that no device measured.
    confirmedBy: uuid('confirmed_by').references(() => members.id, { onDelete: 'set null' }),
    details: jsonb('details').$type<WorkoutDetails>(),
    planId: uuid('plan_id').references(() => plans.id, { onDelete: 'set null' }),
    duplicateOf: uuid('duplicate_of').references((): AnyPgColumn => sessions.id, { onDelete: 'set null' }),
    // Set when the person says that this is not a copy of another workout.
    countsSeparately: boolean('counts_separately').notNull().default(false),
    deletedAt: utc('deleted_at'),
    createdAt: createdAt(),
  },
  t => [
    uniqueIndex('sessions_member_source_external_idx').on(t.memberId, t.source, t.externalId),
    index('sessions_member_started_idx').on(t.memberId, t.startedAt),
  ],
)

export const plannedSessions = pgTable(
  'planned_sessions',
  {
    id: id(),
    memberId: memberId(),
    planId: uuid('plan_id').references(() => plans.id, { onDelete: 'cascade' }),
    date: date('date').notNull(),
    title: text('title').notNull(),
    kind: activityKind('kind').notNull(),
    targetMinutes: integer('target_minutes'),
    status: plannedStatus('status').notNull().default('planned'),
    reason: text('reason'),
    note: text('note'),
    sessionId: uuid('session_id').references(() => sessions.id, { onDelete: 'set null' }),
  },
  t => [index('planned_sessions_member_date_idx').on(t.memberId, t.date)],
)

export const strengthScores = pgTable(
  'strength_scores',
  {
    id: id(),
    memberId: memberId(),
    date: date('date').notNull(),
    upper: doublePrecision('upper'),
    lower: doublePrecision('lower'),
    core: doublePrecision('core'),
    overall: doublePrecision('overall'),
  },
  t => [uniqueIndex('strength_scores_member_date_idx').on(t.memberId, t.date)],
)

export const weekCommitments = pgTable(
  'week_commitments',
  {
    id: id(),
    memberId: memberId(),
    weekStart: date('week_start').notNull(),
    lockedAt: utc('locked_at'),
    isRecovery: boolean('is_recovery').notNull().default(false),
  },
  t => [uniqueIndex('week_commitments_member_week_idx').on(t.memberId, t.weekStart)],
)

export const checkIns = pgTable(
  'check_ins',
  {
    id: id(),
    memberId: memberId(),
    weekStart: date('week_start').notNull(),
    wentWell: text('went_well'),
    changeNextWeek: text('change_next_week'),
    submittedAt: utc('submitted_at'),
  },
  t => [uniqueIndex('check_ins_member_week_idx').on(t.memberId, t.weekStart)],
)

/** A person's weekly minutes, from a Monday on. One row per change, so that past weeks keep the goal they had. */
export const activityGoals = pgTable(
  'activity_goals',
  {
    memberId: memberId(),
    fromWeek: date('from_week').notNull(),
    level: text('level').$type<GoalLevel>().notNull(),
    minutes: integer('minutes').notNull(),
  },
  t => [primaryKey({ columns: [t.memberId, t.fromWeek] })],
)

export const weeklyScores = pgTable(
  'weekly_scores',
  {
    id: id(),
    memberId: memberId(),
    weekStart: date('week_start').notNull(),
    // Null when the week is paused. The parts are unrounded, and only the total is rounded.
    consistency: doublePrecision('consistency'),
    goal: doublePrecision('goal'),
    effort: doublePrecision('effort'),
    accountability: doublePrecision('accountability'),
    total: integer('total'),
    status: weekStatus('status').notNull().default('open'),
    // Saved when the week locks, because later weeks use the load as their baseline.
    planned: integer('planned').notNull(),
    done: integer('done').notNull(),
    load: integer('load').notNull(),
    rulesVersion: integer('rules_version').notNull(),
    // Stays set after the week is closed again, so that the board can show it was reopened.
    reopenedAt: utc('reopened_at'),
  },
  t => [uniqueIndex('weekly_scores_member_week_idx').on(t.memberId, t.weekStart)],
)

export const reactions = pgTable(
  'reactions',
  {
    id: id(),
    fromMemberId: uuid('from_member_id')
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    sessionId: uuid('session_id')
      .notNull()
      .references(() => sessions.id, { onDelete: 'cascade' }),
    emoji: text('emoji').notNull(),
    createdAt: createdAt(),
  },
  t => [uniqueIndex('reactions_from_session_emoji_idx').on(t.fromMemberId, t.sessionId, t.emoji)],
)

/** No longer used. The first version of nudges, which migration 0009 copied into `messages`. */
export const cheers = pgTable(
  'cheers',
  {
    id: id(),
    fromMemberId: uuid('from_member_id')
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    toMemberId: uuid('to_member_id')
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    kind: cheerKind('kind').notNull(),
    date: date('date').notNull(),
    createdAt: createdAt(),
  },
  t => [uniqueIndex('cheers_to_from_kind_date_idx').on(t.toMemberId, t.fromMemberId, t.kind, t.date)],
)

export const jobRuns = pgTable(
  'job_runs',
  {
    id: id(),
    job: text('job').notNull(),
    period: text('period').notNull(),
    status: jobStatus('status').notNull(),
    startedAt: utc('started_at').notNull().defaultNow(),
    finishedAt: utc('finished_at'),
    error: text('error'),
  },
  t => [uniqueIndex('job_runs_job_period_idx').on(t.job, t.period)],
)

/** A message to one person, or to the whole family when `to_member_id` is empty. */
export const messages = pgTable(
  'messages',
  {
    id: id(),
    fromMemberId: uuid('from_member_id')
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    toMemberId: uuid('to_member_id').references(() => members.id, { onDelete: 'cascade' }),
    body: text('body').notNull(),
    /** Which one-tap message this was, or null when it was typed. */
    nudge: text('nudge'),
    createdAt: createdAt(),
  },
  t => [
    index('messages_to_idx').on(t.toMemberId, t.createdAt),
    index('messages_from_idx').on(t.fromMemberId, t.createdAt),
  ],
)

/** How far each person has read. The thread is `family` or the other person's member ID. */
export const messageReads = pgTable(
  'message_reads',
  { memberId: memberId(), thread: text('thread').notNull(), readAt: utc('read_at').notNull() },
  t => [primaryKey({ columns: [t.memberId, t.thread] })],
)

/** The board's own keys for sending notifications. One row. */
export const pushKeys = pgTable('push_keys', {
  id: integer('id').primaryKey().default(1),
  publicKey: text('public_key').notNull(),
  encryptedPrivateKey: text('encrypted_private_key').notNull(),
  keyVersion: smallint('key_version').notNull(),
})

/** One device that gets notifications. It belongs to a sign-in, so signing out ends it. */
export const pushSubscriptions = pgTable(
  'push_subscriptions',
  {
    endpoint: text('endpoint').primaryKey(),
    memberId: memberId(),
    sessionId: text('session_id')
      .notNull()
      .references(() => authSession.id, { onDelete: 'cascade' }),
    p256dh: text('p256dh').notNull(),
    auth: text('auth').notNull(),
    createdAt: createdAt(),
  },
  t => [index('push_subscriptions_member_idx').on(t.memberId)],
)
