# Family Training Board

A private weekly training board for six family members. See `PLAN.md` for the build plan and `CLAUDE.md` for the project rules.

**Status:** Phase 2. Sign-in, plans, logging, check-ins, and scoring work. Tonal comes in Phase 3.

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

The last two empty the database they use. Set `DATABASE_URL` to `${{Postgres.DATABASE_URL}}` on both `web` and `jobs`. Match the name to your database service. The `web` service also needs `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `RESEND_API_KEY`, `EMAIL_FROM`, and `ADMIN_EMAIL`. The health check fails until they are all set, so Railway keeps the previous version running, and the log names what is missing.

Each deploy creates the admin from `ADMIN_EMAIL` if there is none. The admin adds everyone else under **Me > Manage the family**.

## Changing the database

Edit `src/db/schema.ts`, run `npm run db:generate`, and commit the new files in `drizzle/`. Never change the database by hand.
