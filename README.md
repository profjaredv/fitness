# Family Training Board

A private weekly training board for six family members. See `PLAN.md` for the build plan and `CLAUDE.md` for the project rules.

**Status:** Phase 3. Tonal workouts sync every night. Reminders and other family features come in Phase 4.

## Run it locally

You need Node 26 and Postgres.

```bash
npm ci
cp .env.example .env
createdb family_board
node --env-file=.env scripts/migrate.ts
node --env-file=.env scripts/seed-admin.ts
npm run dev
```

Fill in `BETTER_AUTH_SECRET` and `ADMIN_EMAIL` in `.env` before the seed step. Sign-in emails are written to `.outbox.jsonl` instead of being sent.

## Checks

| Command | What it checks |
|---|---|
| `npm run typecheck` | Types |
| `npm run lint` | Lint rules |
| `npm test` | Scoring, dates, and matching |
| `npm run test:db` | Rules and permissions against Postgres |
| `npm run test:e2e` | The whole app in a browser, on every screen at five widths, in light and dark mode |

The last two empty the database they use. Set `DATABASE_URL` to one whose name ends in `_test`, and run `npm run db:migrate` on it first. Run `npx playwright install chromium` once before the browser tests.

## Railway

Create one project with three services.

1. **postgres:** Add a Postgres database. Turn on backups. Do not give it a public address.
2. **web:** Deploy this repo. `npm run start` applies migrations and creates the admin before the app opens. `railway.json` sets `/api/health` as the health check. If Railway ignores that file, set the path in the service settings. Generate a public domain for it.
3. **jobs:** Deploy this repo a second time. In its settings, set the config file path to `/railway.jobs.json`. If Railway ignores that file, set the start command to `npm run jobs` and the cron schedule to `0 * * * *`. It runs at the start of every hour. It syncs Tonal nightly at 2 a.m. Pacific and on Monday at 11 a.m., saves any weekly scores that are due, and exits. The app also saves due scores when someone opens the Board, but only this service syncs Tonal on its own. Do not give it a public address. Deploy it after `web`, because `web` creates the tables.

Set `DATABASE_URL` to `${{Postgres.DATABASE_URL}}` on both `web` and `jobs`. Match the name to your database service. The `web` service also needs `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `RESEND_KEY`, `EMAIL_FROM`, and `ADMIN_EMAIL`. The health check fails until they are all set, so Railway keeps the previous version running, and the log names what is missing.

Google Health needs `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` on both services. To get them, create a Google Cloud project, turn on the Google Health API, set up the consent screen for external users with the `googlehealth.activity_and_fitness.readonly` scope, and create a web client with the redirect address `<BETTER_AUTH_URL>/api/google/callback`. Publish the app to production, because Google ends test sign-ins after 7 days.

Tonal and Google Health need the same `TOKEN_ENCRYPTION_KEY` on both `web` and `jobs`, made with `openssl rand -base64 32`. Save a copy in a password manager, because losing it means everyone has to reconnect Tonal. Everything else works without it.

Each start creates the admin from `ADMIN_EMAIL` if there is none. The admin adds everyone else under **Me > Manage the family**.

## Changing the database

Edit `src/db/schema.ts`, run `npm run db:generate`, and commit the new files in `drizzle/`. Never change the database by hand.
