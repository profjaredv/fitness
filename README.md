# Family Training Board

A private weekly training board for six family members. See `PLAN.md` for the build plan and `CLAUDE.md` for the project rules.

**Status:** Phase 1. The Board shows invented people in two designs so that one can be chosen.

## Run it locally

You need Node 26 and Postgres.

```bash
npm ci
cp .env.example .env
createdb family_board
node --env-file=.env scripts/migrate.ts
npm run dev
```

## Checks

| Command | What it checks |
|---|---|
| `npm run typecheck` | Types |
| `npm run lint` | Lint rules |
| `npm test` | Unit tests |
| `npm run test:e2e` | Both Board designs at five widths, in light and dark mode |

Run `npx playwright install chromium` once before the browser tests.

## Railway

Create one project with three services.

1. **postgres:** Add a Postgres database. Turn on backups. Do not give it a public address.
2. **web:** Deploy this repo. It reads `railway.json`, runs migrations before each deploy, and uses `/api/health` as its health check. Generate a public domain for it.
3. **jobs:** Deploy this repo a second time. In its settings, set the config file path to `/railway.jobs.json`. It runs at the start of every hour and exits. Do not give it a public address. Deploy it after `web`, because `web` creates the tables.

Set `DATABASE_URL` to `${{Postgres.DATABASE_URL}}` on both `web` and `jobs`. Match the name to your database service. The other variables in `.env.example` are not needed until Phases 2 and 3.

## Changing the database

Edit `src/db/schema.ts`, run `npm run db:generate`, and commit the new files in `drizzle/`. Never change the database by hand.
