# myHours

A personal work-hours tracker, in Hebrew and right-to-left: start and stop the workday
with one tap, several work periods a day, absences (sick, vacation, holidays, half days),
vacation and sick-day balances, and weekly and monthly summaries against the required
hours. It replaces [Work Hours Bot](https://github.com/dorhaboosha/Work-Hours-Bot), a
Telegram bot, and its first version behaves exactly like it.

> **Status:** Step 7 of 12: the project setup, the database (PostgreSQL with Prisma, the
> tables, their constraints and the seed), sign-in with Google (one allowed account), the
> bot's business rules (absences, required hours, Chol HaMoed, leave accrual, week and
> month summaries) with their tests, the app's frame (the header, three tabs, the
> first-time setup and the settings), the "today" screen (start, stop, several periods a
> day, and the live status), and the days tab: a month's calendar, each day's card, and
> every change the bot's `/edit` allows. The summaries tab comes next. See
> [`myHoursSpec.md`](myHoursSpec.md) for the full spec and the decision log, and
> [`docs/discovery.md`](docs/discovery.md) for the plan (both in Hebrew).

## Tech stack

| Area   | Choice                                                                                                                |
| ------ | --------------------------------------------------------------------------------------------------------------------- |
| App    | [Next.js 16](https://nextjs.org) (App Router, Cache Components), React 19, TypeScript (strict)                        |
| UI     | [Chakra UI 3](https://chakra-ui.com), Hebrew text via [next-intl](https://next-intl.dev)                              |
| Data   | PostgreSQL 16 with [Prisma 7](https://www.prisma.io) (pg driver adapter)                                              |
| Auth   | [Better Auth](https://www.better-auth.com) with Google, one allowed email, rate limits counted in the database        |
| Dates  | [Temporal](https://tc39.es/proposal-temporal/docs/) (temporal-polyfill); the Hebrew calendar through `Intl`           |
| Tests  | [Vitest](https://vitest.dev), [Playwright](https://playwright.dev), [axe-core](https://github.com/dequelabs/axe-core) |
| Coming | Vercel + Neon (Frankfurt)                                                                                             |

## Running locally

**Requirements:** Node.js 24, npm, Docker, and Google Chrome (for the end-to-end tests).

```bash
cp .env.example .env       # then fill in the values below
npm install                # also generates the Prisma client
npm run db:up              # Postgres 16 in Docker on port 5439 (myhours and myhours_test)
npm run db:migrate         # applies the migrations to myhours
npm run db:seed            # creates the member; safe to rerun
npm run dev                # http://localhost:3000
```

In `.env`, set `BETTER_AUTH_SECRET` (the command is in `.env.example`), `USER_EMAIL_DOR`
(the Google account allowed to sign in) and the development OAuth client from the Google
Cloud project "myHours" (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`), whose redirect URI
is `http://localhost:3000/api/auth/callback/google`. The tests use their own test email
and never reach Google, but Better Auth still needs `GOOGLE_CLIENT_ID` and
`GOOGLE_CLIENT_SECRET` set to something: the `replace-me` values from `.env.example` are
enough.

`npm run db:studio` opens Prisma Studio; `npm run db:down` stops the database (its data
stays in a Docker volume).

## Checks

The same ones CI runs on every push and Pull Request:

```bash
npm run format:check       # Prettier (npm run format to fix)
npm run lint               # ESLint
npm run typecheck          # TypeScript
npm test                   # unit and integration tests (Vitest); the integration tests
                           # migrate and use myhours_test, so run npm run db:up first
npm run test:e2e           # builds the app and runs the browser tests on port 3400,
                           # desktop and phone-sized, in the installed Chrome
```

## Project layout

```
messages/he.json           all UI text
src/app/                   routes
src/components/            UI components
src/config/app.config.ts   non-secret settings: locale, colors, the user, setup defaults, limits
src/lib/prisma.ts          the database client
src/lib/auth.ts            Better Auth (Google sign-in); src/modules/auth/ holds the checks
src/proxy.ts               sends signed-out visitors to /login
src/lib/dates.ts           dates and times with Temporal; src/lib/format.ts shows them
src/lib/clock.ts           times and minutes with Intl, for the live screen in the browser
src/modules/workday/       start and stop, today's status, viewing and editing a day,
                           absences, required hours, Chol HaMoed, time arithmetic
src/modules/leave/         the monthly leave accrual, and catching the balances up
src/modules/summary/       week and month windows and totals
src/modules/settings/      the settings: reading what the user types, checks, saving
src/modules/               business logic by area
prisma/                    schema, migrations (with the CHECK constraints) and seed
tests/integration/         tests against the myhours_test database
tests/e2e/                 Playwright tests
```

## Working on it

Each step on its own branch, merged into `main` only through a Pull Request with green
CI. No secrets, emails or real work hours in the code or in git: the repository is
public.
