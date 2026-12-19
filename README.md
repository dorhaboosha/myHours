# myHours

A personal work-hours tracker, in Hebrew and right-to-left: start and stop the workday
with one tap, several work periods a day, absences (sick, vacation, holidays, half days),
vacation and sick-day balances, and weekly and monthly summaries against the required
hours. It replaces [Work Hours Bot](https://github.com/dorhaboosha/Work-Hours-Bot), a
Telegram bot, and its first version behaves exactly like it.

> **Status:** Step 1 of 12, the project setup (Next.js, Chakra UI in RTL, Hebrew text,
> security headers, tests and CI), with a placeholder home page. See
> [`myHoursSpec.md`](myHoursSpec.md) for the full spec and the decision log, and
> [`docs/discovery.md`](docs/discovery.md) for the plan (both in Hebrew).

## Tech stack

| Area   | Choice                                                                                                                |
| ------ | --------------------------------------------------------------------------------------------------------------------- |
| App    | [Next.js 16](https://nextjs.org) (App Router, Cache Components), React 19, TypeScript (strict)                        |
| UI     | [Chakra UI 3](https://chakra-ui.com), Hebrew text via [next-intl](https://next-intl.dev)                              |
| Tests  | [Vitest](https://vitest.dev), [Playwright](https://playwright.dev), [axe-core](https://github.com/dequelabs/axe-core) |
| Coming | PostgreSQL 16 with Prisma 7, Better Auth with Google, Temporal, Vercel + Neon (Frankfurt)                             |

## Running locally

**Requirements:** Node.js 24, npm, and Google Chrome (for the end-to-end tests).

```bash
npm install
npm run dev                # http://localhost:3000
```

## Checks

The same ones CI runs on every push and Pull Request:

```bash
npm run format:check       # Prettier (npm run format to fix)
npm run lint               # ESLint
npm run typecheck          # TypeScript
npm test                   # unit tests (Vitest)
npm run test:e2e           # builds the app and runs the browser tests on port 3400,
                           # desktop and phone-sized, in the installed Chrome
```

## Project layout

```
messages/he.json           all UI text
src/app/                   routes
src/components/            UI components
src/config/app.config.ts   non-secret settings: locale, colors, the user, setup defaults, limits
src/modules/               business logic by area (from step 2)
tests/e2e/                 Playwright tests
```

## Working on it

Each step on its own branch, merged into `main` only through a Pull Request with green
CI. No secrets, emails or real work hours in the code or in git: the repository is
public.
