# Family Training Board: Claude Code build plan

This plan covers a private training board for six family members. It runs on Railway and is built with Claude Code. "Family Training Board" is a working name.

## 1. How to use this plan

1. Create an empty private GitHub repo and save this file in it as `PLAN.md`.
2. Open Claude Code in the repo and say: "Read PLAN.md. Create a CLAUDE.md from section 2. Then do Phase 0 only and stop."
3. Run the check at the end of each phase yourself. Move to the next phase only after the check passes.

## 2. Rules for every Claude Code session

Copy these rules into `CLAUDE.md`.

- Build one phase at a time. Stop at the end of each phase and list what to check on a phone.
- Design every screen at 390 px wide first. Add the desktop layout after the phone layout works.
- Never log, store, or return a Tonal password. Never log a token, a sign-in code, or an auth request body.
- Only send `GET` requests to `api.tonal.com`, and only to the paths listed in section 7. Do not add Tonal create, edit, or delete calls.
- If Tonal returns 403 or 429, stop syncing until the next night. Do not work around a block.
- Never put real family data in tests, screenshots, or seed files. Use invented names.
- Check who is signed in on the server for every read and write. Hiding a button is not a permission check.
- Keep scoring in one pure module with tests. Screens display scores and never calculate them.
- Change the database only through migrations that are committed to the repo.

## 3. What the app does

The board tracks three things each week: consistency, effort, and accountability.

- Each person has one or more training plans, and the plan name shows on their card.
- Tonal workouts arrive automatically. Runs and other exercise can be logged by hand or imported.
- A weekly score ranks people against their own plan and their own recent effort. Strength and pounds lifted never affect the ranking.

**Not in the first version:** Strava, Garmin, native apps, chat, public sign-up, body weight, calories, and photos.

## 4. Tech stack

| Part | Choice |
|---|---|
| App | Next.js (App Router), TypeScript, Tailwind CSS |
| Database | Railway Postgres with Drizzle ORM |
| Sign-in | Better Auth with the email code (`emailOTP`) plugin, then passkeys |
| Email | Resend, from a domain you have verified there |
| Phone install | Web app manifest and service worker, so it installs from the browser |
| Tests | Vitest for scoring and sync, Playwright for phone and desktop screens |

Use the current stable version of each package and the current Node LTS release. Commit the lockfile.

### Railway project

| Service | What it does |
|---|---|
| `web` | Runs the Next.js app. Migrations run each time it starts, before the app opens. |
| `jobs` | Uses the same repo. Runs `npm run jobs` on the cron schedule `0 * * * *`, then exits. |
| `postgres` | Stores the data. Turn on backups and keep it on the private network. |

Railway cron runs on UTC, so the hourly job checks the current time in `America/Los_Angeles` and decides what is due. The `job_runs` table stops a job from running twice. This avoids daylight saving errors.

| Job | Pacific time |
|---|---|
| Tonal and Google Health sync | Nightly at 2 a.m., and Monday at 11 a.m., an hour before scores lock |
| Plan reminder email | Sunday at 6 p.m. |
| Close the week and email the results | Monday at noon |

If the hourly job misses its hour, the next run picks up anything overdue.

### Environment variables

`DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `TOKEN_ENCRYPTION_KEY` (32 random bytes, base64), `RESEND_KEY`, `EMAIL_FROM`, `ADMIN_EMAIL`, and for Google Health `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`

Set these in Railway and in a local `.env` file that is listed in `.gitignore`. Use a different `TOKEN_ENCRYPTION_KEY` locally. Save the production key in your password manager, because losing it means everyone has to reconnect Tonal.

## 5. Authentication

There are two separate sign-ins. The first lets a person into the board. The second connects that person's Tonal account.

### 5a. Signing in to the board

1. The person enters their email address.
2. The app emails a 6-digit code through Resend.
3. The person types the code and stays signed in on that device for 90 days, renewed as they use it.
4. After the first sign-in, the app offers a passkey so that Face ID or a fingerprint works next time.

Use a code and not an emailed link. On an iPhone, an emailed link opens in Safari, which does not share its sign-in with the installed app.

**Requirements**

- Set `disableSignUp: true` and `storeOTP: "hashed"`. Codes expire after 10 minutes and allow 3 attempts.
- A seed command creates the admin from `ADMIN_EMAIL`. The admin adds the other five people on the Family screen, with or without an email address.
- The admin can share or email an invite link. It works for 7 days, until that person signs in. It lets them enter their address, and they still need the emailed code. The token sits after the `#`, so it never reaches a server log, and only its hash is stored.
- An unknown email address gets the same on-screen message as a known one, and no email is sent.
- Turn on rate limits for sending and checking codes, stored in Postgres.
- Session cookies are `HttpOnly`, `Secure`, and `SameSite=Lax`.
- Everyone can sign out of all devices. The admin can remove a member, which ends their sessions and deletes their Tonal token.
- The code field uses `inputmode="numeric"` and `autocomplete="one-time-code"`.

### 5b. Connecting a Tonal account

Tonal has no public "Sign in with Tonal" option. Its unofficial sign-in accepts an email and password and returns tokens.

1. The person opens **Me > Connect Tonal** while signed in as themselves.
2. The screen says that this is an unofficial connection, that it uses their Tonal password once, and that they can skip it and log by hand.
3. The person types their own Tonal email and password.
4. The server exchanges them for a refresh token, encrypts the token, saves it, and drops the password.
5. The nightly sync uses the refresh token. The person does not type the password again unless Tonal ends the connection.

**Requirements**

- The password passes through the server once, over HTTPS, in a POST body. Turn off request body logging and error-report capture on this route.
- Encrypt tokens with AES-256-GCM, a new random IV each time, and the member ID as additional authenticated data. Store a key version so that the key can be changed later.
- Tonal may return a new refresh token each time one is used. Save the new token before making any other request.
- Take a Postgres advisory lock per member before refreshing, so that the nightly job and "Sync now" cannot use the same token at once.
- If the refresh is rejected, mark the connection `reconnect_needed`, stop trying, and show "Reconnect Tonal" on that person's own screen. Their manual logging still works.
- Allow 5 failed connection attempts per hour per member.
- Do not save the Tonal email address.
- **Disconnect** deletes the token right away and asks whether to keep or delete the imported workouts.
- The admin can see whether a member is connected. The admin cannot see tokens or connect an account for someone else.

## 6. Database tables

Better Auth creates its own user, session, account, verification, rate limit, and passkey tables. Add these:

| Table | Main fields |
|---|---|
| `members` | user_id, display_name, color, is_admin, show_details, active |
| `member_invites` | member_id, token_hash, expires_at |
| `google_connections` | member_id, encrypted_refresh_token, key_version, status, last_synced_at, last_error |
| `messages` | from_member_id, to_member_id (empty for the whole family), body, nudge |
| `message_reads` | member_id, thread, read_at |
| `push_keys` | public_key, encrypted_private_key, key_version |
| `push_subscriptions` | endpoint, member_id, session_id, p256dh, auth. Signing out deletes it |
| `cheers` | No longer used. Copied into `messages` |
| `tonal_connections` | member_id, tonal_user_id, encrypted_refresh_token, key_version, status, last_synced_at |
| `plans` | member_id, name, kind (tonal, run, stretch, other), source (tonal, manual), tonal_program_id, coach, start_date, weeks, status |
| `plan_days` | plan_id, week_number, weekday, title, kind, target_minutes, target_distance |
| `planned_sessions` | member_id, plan_id, date, title, kind, status (planned, done, missed, moved, excused), reason, note, session_id |
| `sessions` | member_id, source (tonal, import, manual), external_id, kind, title, started_at, minutes, distance, rating, details, plan_id, duplicate_of, deleted_at |
| `strength_scores` | member_id, date, upper, lower, core, overall |
| `week_commitments` | member_id, week_start, locked_at, is_recovery |
| `check_ins` | member_id, week_start, went_well, change_next_week, submitted_at |
| `weekly_scores` | member_id, week_start, consistency, effort, accountability, total, status, rules_version |
| `reactions` | from_member_id, session_id, emoji |
| `job_runs` | job, period, status, started_at, finished_at, error |

- Add a unique index on `sessions (member_id, source, external_id)`, so that syncing twice never creates a second copy.
- Add a unique index on `job_runs (job, period)`.
- Store times in UTC and week dates as Pacific calendar dates. Weeks run Monday through Sunday.
- Keep only the Tonal fields the app uses. Drop body weight, height, birth date, and device details before saving.

## 7. Tonal connection

Write a small read-only client in `lib/tonal`. Use [dlwiest/ts-tonal-client](https://github.com/dlwiest/ts-tonal-client) as the reference and keep its MIT notice with any copied code. Do not install the package as it stands. It needs the password in memory, does not expose the refresh token, caches to disk, and can edit and delete workouts.

- **Sign-in URL:** `https://tonal.auth0.com/oauth/token`
- **Data URL:** `https://api.tonal.com/v6`
- **Header:** `Authorization: Bearer <id_token>`

| Allowed path | Used for |
|---|---|
| `/users/userinfo` | The Tonal user ID. Save nothing else from it. |
| `/users/{id}/activity-summaries` | Workout list, minutes, volume, completion, and imported activities |
| `/users/{id}/workout-activities` | Older history. Page with the `pg-offset` and `pg-limit` headers, 100 at most. |
| `/users/{id}/workout-summaries/{activityId}` | Program name, program week and day, coach, and rep goal percentage |
| `/formatted/users/{id}/workout-summaries/{activityId}` | A fallback if the path above returns 404, because the two reference projects disagree |
| `/programs/{programId}` | Program length, sessions per week, and each week's workout names, days, and minutes |
| `/users/{id}/strength-scores/history?limit={days}` | The private strength chart |

**Sync steps for each member**

1. Lock the member, refresh the token, and save the new token.
2. Read the activity list. Save workouts from the last 14 days that are new or changed.
3. Fetch the detailed summary only for new Tonal workouts. Wait 2 seconds between requests.
4. Update the person's Tonal plan from the newest program workout.
5. Match sessions to planned sessions, then recalculate the open week.

Sync members one at a time. One member's failure must not stop the others. Validate every response with Zod. If a field changes shape, record an error and leave the saved data alone. "Sync now" is limited to once every 15 minutes per person.

**Naming the plan:** Tonal's reference clients show no "current program" field. Use the program from the newest workout, and ask the person to confirm when it changes. A custom workout or free lift has no program name, so the person names that plan.

**Known risks**

- The client is unofficial and can break without notice.
- The Tonal terms found while writing this plan were dated January 2021. They prohibit scraping without consent, reverse engineering, and sharing logins, and they allow Tonal to end an account. They also bar anyone under 15. Read the current terms before connecting anyone.
- The app must stay fully usable with Tonal turned off. Add an admin switch that stops all syncing.

## 7b. Google Health connection

This is an official Google API. It verifies workouts from iPhones (through Apple Health) and Android phones (through Health Connect), including Garmin.

- Ask only for `googlehealth.activity_and_fitness.readonly`, with OAuth, PKCE, and a state value tied to the member and the browser.
- Send only `GET` requests to `health.googleapis.com`, and only to `/v4/users/me/dataTypes/exercise/dataPoints`.
- Encrypt the refresh token the same way as Tonal's. Disconnecting deletes it and revokes it at Google.
- Sync nightly with Tonal, when the person taps "Sync now", and when they open Today and the last sync is over an hour old.
- Save the name, start, active time, distance, and whether a device measured it. Do not save heart rate, GPS, or calories.
- **Measured** means Google's recording method is not manual. When the method is unknown, the workout needs a heart rate or a GPS track.
- Stretching, mobility, and yoga become the Stretch type. A session from the Bend app counts as verified, because the app times it.
- Save workouts of every length. A walk counts only toward a planned walk.

## 8. Plans and logging

- **Tonal plan:** The app fills in the name, coach, length, and sessions per week. The person picks the days.
- **Running or other plan:** The person enters a name, start date, number of weeks, and the days of a typical week. They can copy a week and edit single days.
- **Several plans:** A person can follow more than one plan. The weekly goal is the total of all planned sessions.
- **Plan label on the card:** Show the plan name, the week, and sessions done, such as "Half Marathon, week 5 of 12, 3 of 4 done."
- **Quick log:** Ask for the type, minutes, and effort rating. Distance, notes, and a different start time are optional.
- **Effort rating:** Use 1 to 10 with plain labels: 2 easy, 4 moderate, 6 hard, 8 very hard, 10 all out. Every session gets one, including Tonal workouts.
- **Matching:** Match a session to a planned session of the same kind on the same day, then in the same week. The person can change the match.
- **Extra sessions:** An unplanned session can replace one missed session in the same week.
- **Duplicates:** If two sessions from different sources overlap by more than half of the shorter one, count only one. A Tonal workout logged by hand on the same day as a synced one also counts once, even if the times do not overlap. Prefer Tonal, then Google Health, then imported, then manual. Keep the rating, and let the person undo it.

## 9. Weekly scoring (rules versions 3 and 4)

Each person is measured against their own plan, goal, and usual effort. Versions 1 and 2 had no activity goal and gave 50 points for the plan. On January 2, 2027, the family chose to score their earlier weeks again with these rules.

Both versions give the same points. In version 4, only verified workouts earn plan, goal, and effort points. The admin starts version 4 on the Family screen, and it applies from the next Monday.

- **Verified:** Tonal recorded it, or Google Health says that a device measured it.
- **Self-reported:** Anything typed in, and anything Tonal imported from another app. It shows on the Board, fills its planned session, and needs no explanation, but it earns no points until another family member confirms it.
- Nobody can confirm their own workout. Changing a confirmed workout removes the confirmation.
- A verified workout takes over a planned session that only a self-reported one was filling.

The total is 100 points. Round only the final total.

### Kept the plan: 25 points

`25 x min(1, sessions done / sessions planned)`

Excused sessions come out of the planned count.

### Reached the goal: 25 points

`25 x min(1, active minutes / weekly goal)`

- Each person sets a weekly goal of 60 to 900 minutes. The default is 150.
- The board suggests 75, 150, or 240 minutes by activity level, or 60, 120, or 200 for someone under 18 or 65 and older. Age only changes the suggestion, and only that person sees it.
- Unplanned workouts count. An everyday walk counts only when it was planned.
- The first goal applies to every week so far. Later changes start the next Monday.
- Excused sessions and a recovery week lower the goal in the same way as the effort baseline below.
- Everyone sees each person's minutes and goal, so an easy goal is visible.

### Effort: 30 points

Each session's load is `minutes x effort rating`. A session with no rating has a load of 0 until it is rated.

`30 x min(1, this week's load / baseline)`

- The baseline is the person's average weekly load over their last 4 scored weeks.
- With some sessions excused, multiply the baseline by `remaining planned sessions / original planned sessions`.
- In a recovery week, multiply the baseline by 0.6. A person can mark one recovery week in any 4 weeks, before the week starts.
- With fewer than 2 scored weeks, use `30 x min(1, rated active minutes / weekly goal)`.
- Going over the baseline earns no extra points, so nobody gains by overtraining.

### Accountability: 20 points

- 8 points: The person confirmed their week by Sunday at 9 p.m.
- 8 points: Every missed session was explained or moved by Monday at noon. A week with no missed sessions earns all 8.
- 4 points: The weekly check-in was sent by Monday at noon.

### Excused sessions, paused weeks, and ties

- Illness and injury are always excused, and nobody has to give details.
- Travel and other conflicts use a pass. Each person gets 2 passes per calendar month.
- If every session is excused, the week is paused. It has no score, does not break a streak, and stays out of the baseline.
- If no sessions were planned, the plan score is 0. Unplanned workouts still earn goal and effort points.
- A person can remove one upcoming session, or end a plan to remove all of its upcoming ones, today's included. They leave the planned count. Finished and missed ones stay.
- Tied totals share the same rank.
- A streak counts consecutive weeks with at least 80% of planned sessions done.
- Streaks, wins, and badges never change a score. A win needs at least two scored people that week.
- An easy win: the leader missed their own minutes goal, and finished one workout at most or less than half the minutes of the most active person. The board says so from Saturday on. It still counts as a win.
- Badges for the most pounds and miles compare only people who share their workout details.
- Scores lock on Monday at noon. Only the admin can reopen a week, and the board shows that it was reopened.

### Test cases

| Case | Expected total |
|---|---|
| 5 planned, 4 done, 1 explained, load 1,000, baseline 1,200, goal reached, week confirmed, check-in sent | 90 |
| 3 planned, 3 done, load 900, baseline 600, goal reached, week confirmed, check-in sent | 100 |
| 4 planned, 1 excused for illness, 2 done, 1 explained, load 540, baseline 800, 90 of 160 minutes (120 after the excuse), week not confirmed, check-in sent | 74 |
| New member, 1 planned, 1 done, 30 rated minutes of 75, week confirmed, check-in sent | 67 |
| New member, 10 planned, 7 done, 200 rated minutes of 240, misses explained, week confirmed, check-in sent | 83 |
| Recovery week, 3 planned, 3 done, load 500, baseline 800, 90 of 150 minutes (90 after recovery), week confirmed, check-in sent | 100 |
| Every session excused | Paused, no score |

## 10. Screens

The phone has a bottom bar with five items: **Today, Board, Log, Plan, Me**. Log is the large center button.

| Screen | Phone layout |
|---|---|
| **Today** | Your next session is at the top with one main button. Below it are unrated workouts, your week, and family activity. |
| **Board** | Six cards in rank order. Each shows the name, plan, Monday to Sunday strip, status, and score. Tap a card for the three-part breakdown. |
| **Log** | A sheet slides up from the bottom with large type buttons, a minutes stepper, and the effort rating. |
| **Plan** | This week as a vertical list. Tap a session to move, excuse, or explain it. Confirm next week here. |
| **Me** | History, private strength chart, Tonal connection, privacy, passkeys, and sign out. |
| **Check-in** | Resolve missed sessions, then answer "What went well?" and "What will you change?" |
| **Family** | Admin only. Add or remove members, view connection status, reopen a week, and stop syncing. |

**Status labels:** Use "Done," "On pace," "Behind," and "Paused," each with an icon. Color cannot be the only signal.

**Privacy:** The family always sees the planned sessions, whether each is done, and the score, but never the reason for a miss. Each person chooses whether others see workout details. The family's total pounds lifted includes everyone, and a person's own pounds count as workout details. Strength scores and check-in answers are private unless the person shares them. An illness or injury shows only as "Excused."

## 11. Phone-first requirements

- Every screen works from 320 px wide with no sideways scrolling.
- Tap targets are at least 48 px. Main actions sit in the lower half of the screen.
- Form text is at least 16 px, so that iPhones do not zoom in on a field.
- Use safe-area spacing around the notch and home bar. Use `dvh` units for full-height layouts.
- Logging a workout takes no more than 4 taps from opening the app when the default minutes are right. Default the type and minutes to the person's last session.
- Swipes are shortcuts only. Every swipe action also has a visible button.
- A workout logged offline is saved on the phone and sent when the connection returns. Give each log an ID on the phone so that a retry cannot create a duplicate.
- The app installs to the home screen with its own icon and opens without browser bars. Show short iPhone and Android install steps once.
- Support light mode, dark mode, larger text, reduced motion, and screen readers.
- The Today screen's main content appears within 2.5 seconds on a mid-range phone using a throttled 4G connection.

### Desktop layout

- At 768 px, the family totals sit side by side.
- At 1,200 px, the bottom bar becomes a left sidebar, and the Board shows the race and everyone's consistency side by side. A person's details open in a panel.
- Limit the content width so that lines and cards do not stretch across a large monitor.
- Support keyboard navigation, visible focus, and hover details.

### Visual direction

A serious sports look, closer to Strava or Garmin than to a cartoon. No mascots or emoji. Graphite and white, one hot orange for actions, and one color per person for everything that person does. Headings and numbers use a condensed italic face. A dark masthead with trail-map lines tops every screen.

- **Board:** everyone races along one track toward 100 points. Tapping a person opens their week in a panel. A finished week ends on a podium.
- **Today:** the next session, a score gauge with the week so far, and what else can earn points.
- **Plan:** a route that winds through the week, with the person's marker on today.
- **Log:** big type tiles and an effort meter that runs from green to red.
- **Me:** a level with a progress bar, totals, and trophies. Levels and trophies are for fun and never change a score.

The seven-day strip still appears on Today and in each person's panel. Motion is short, and people who prefer less motion see none.

## 12. Build phases

### Phase 0: Test the Tonal connection

1. Read Tonal's current terms and decide whether to go on.
2. Save the script in section 13 as `scripts/tonal-probe.mjs`. Add `.tonal-probe.json` and `.env` to `.gitignore`.
3. Jared runs `login` in his own terminal, then runs `check`. Claude Code must not ask for the password.
4. Log one outdoor run in Apple Health with Tonal connected to it, then run `check` again.
5. Run `check` once a day for 3 more days.

**Check:** The last 10 workouts match the Tonal app. The program name and week are right. The token still works on day 4. Note whether the run arrived and whether it includes distance.

Phases 1 and 2 do not depend on Tonal, so start them while this test runs.

### Phase 1: Build the app shell and choose the design

Create the Next.js app, Railway services, database, navigation, and invented sample data. Build two looks for the Board.

**Check:** Open the Railway address on an iPhone, an Android phone, and a laptop. Pick a look.

### Phase 2: Build sign-in, plans, logging, and scoring

Build board sign-in, the Family screen, running and custom plans, quick log, the weekly plan, check-ins, and scoring with every test case in section 9.

**Check:** Two people sign in on their own phones from the installed app. Each creates a plan and logs a workout. An email address that was not invited cannot get in. The board shows the right scores.

The family can start using the app after this phase.

### Phase 3: Connect Tonal

1. Build only the connect screen and one profile request. Deploy it and connect Jared's account from Railway. Stop if Tonal blocks the server.
2. Build the nightly sync, program detection, duplicate handling, and disconnect.
3. Run it for Jared and one other person for a week, then invite the rest.

**Check:** New workouts appear once with the right plan name. Running the sync twice adds nothing. Disconnecting removes the token. A search of the logs finds no password, token, or email code.

### Phase 4: Add reminders and family features

Add the Sunday reminder, Monday results email, reactions, streaks, and passkeys. Each person can turn off reminder emails.

**Check:** One full week runs from Sunday planning to Monday results without anyone fixing data by hand.

### Phase 5: Polish and protect

Add offline logging, the final desktop layout, accessibility fixes, and a data export for each person. Test restoring a database backup.

**Check:** Log a workout in airplane mode, reconnect, and confirm that it appears once. Playwright screenshots pass at 320, 390, 768, and 1,440 px in light and dark mode.

## 13. Tonal test script

The script only reads workout data. It saves the refresh token to a local file that only your user account can read, and it does not save the password. Delete `.tonal-probe.json` when Phase 0 is finished.

```js
// Read-only Tonal test. Usage: node scripts/tonal-probe.mjs login | check
import { readFile, writeFile, chmod } from 'node:fs/promises'
import { createInterface } from 'node:readline'

const FILE = '.tonal-probe.json' // must be in .gitignore
const AUTH = 'https://tonal.auth0.com/oauth/token'
const API = 'https://api.tonal.com/v6'
const CLIENT_ID = 'ERCyexW-xoVG_Yy3RDe-eV4xsOnRHP6L'

function ask(label, hidden = false) {
  return new Promise(resolve => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true })
    rl.question(label, answer => { rl.close(); if (hidden) console.log(); resolve(answer) })
    if (hidden) rl._writeToOutput = () => {}
  })
}

async function token(body) {
  const res = await fetch(AUTH, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ client_id: CLIENT_ID, ...body }),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(`Tonal sign-in returned ${res.status}: ${data.error ?? 'unknown'}`)
  return data
}

async function save(refreshToken, firstLogin) {
  await writeFile(FILE, JSON.stringify({ refreshToken, firstLogin }), { mode: 0o600 })
  await chmod(FILE, 0o600)
}

async function get(path, idToken) {
  const res = await fetch(API + path, { headers: { Authorization: `Bearer ${idToken}` } })
  console.log(`${res.status}  ${path.replace(/[0-9a-f-]{36}/g, '{id}')}`)
  return res.ok ? res.json() : null
}

const mode = process.argv[2]
if (mode === 'login') {
  const username = await ask('Tonal email: ')
  const password = await ask('Tonal password (hidden): ', true)
  const t = await token({ grant_type: 'password', username, password, scope: 'offline_access' })
  if (!t.refresh_token) throw new Error('Tonal returned no refresh token. Stop and report this.')
  await save(t.refresh_token, new Date().toISOString())
  console.log('Signed in. The refresh token is saved and the password is not.')
} else if (mode === 'check') {
  const saved = JSON.parse(await readFile(FILE, 'utf8'))
  const t = await token({ grant_type: 'refresh_token', refresh_token: saved.refreshToken })
  const next = t.refresh_token ?? saved.refreshToken
  await save(next, saved.firstLogin)
  console.log(`First login: ${saved.firstLogin}. Token rotated: ${next !== saved.refreshToken}`)

  const me = await get('/users/userinfo', t.id_token)
  if (!me) throw new Error('Could not read the profile, so the test stops here.')
  const list = (await get(`/users/${me.id}/activity-summaries`, t.id_token)) ?? []
  const recent = [...list].sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp))
  console.table(recent.slice(0, 10).map(a => ({
    when: a.localTimestamp, name: a.name ?? a.externalWorkoutType, type: a.activityType,
    source: a.source, minutes: Math.round((a.duration ?? 0) / 60), volume: a.totalVolume,
    done: a.completed, inProgram: a.isInProgram,
  })))

  const inProgram = recent.find(a => a.isInProgram && a.activityType === 'Internal')
  if (inProgram) {
    const s = (await get(`/users/${me.id}/workout-summaries/${inProgram.id}`, t.id_token))
      ?? (await get(`/formatted/users/${me.id}/workout-summaries/${inProgram.id}`, t.id_token))
    if (s) console.log({ program: s.programName, week: s.programWeek, ofWeeks: s.programWeeks,
      day: s.programDay, perWeek: s.programWorkoutsPerWeek, repGoal: s.repGoalPercentage })
  } else console.log('No program workout found.')

  const outside = recent.find(a => a.activityType !== 'Internal')
  console.log(outside ? { importedFields: Object.keys(outside) } : 'No imported activity found.')
} else console.log('Usage: node scripts/tonal-probe.mjs login | check')
```
