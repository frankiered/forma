# Progress

Updated by the lead. A line is done only when its test ran. Times are UTC.

## Setup

| Item | State |
|---|---|
| GitHub private repository, push | Works, 2026-12-16 |
| GitHub Mac runner | Works, Xcode 16.4, 2026-12-16 |
| Vercel project, deployment | Works, 2026-12-16 |
| Supabase project, US East, public sign-up closed | Works, 2026-12-16 |
| Sign-in code by email | Arrived, 2026-12-16 |

## Build

| Track | State |
|---|---|
| Engine, chart reader, safe fetcher, search wording | Carried over with their tests |
| API contract, version 1 | Written, 63 calls |
| Store contract, 55 records, Shopify reader, live checker | Written |
| Python worker with one shared queue | Runs; its tests are part of Platform |
| Coverage report with proof check | Works, 5 tests |
| Database: tables, access rules, job queue, photo rules | Applied to the real project, 2026-12-16. Two invented accounts could not reach each other's rows, photos or live updates (`scripts/check-live-isolation.mts`). The same test through the API is still to come |
| Backend services and API | In progress |
| Website | In progress, against a stand-in API |
| iPhone app | In progress, on branch `ios-build` |
| Platform | In progress |
| Search, matching and chat handoff | Done, 397 tests. Not connected to the API yet |
| All 55 stores | Reviewed, 2026-12-16. 28 read live, 2 read in a real browser, 25 refuse or limit tools. `RETAILER-COVERAGE.md` has each one |
| Page reading in the cloud (`retrieve`) | Online. Read 27 of 28 stores by itself, 2026-12-16 |

## To resume

1. Read `docs/ARCHITECTURE.md`, this file and `git log`.
2. `npm ci`, `npx tsc --noEmit`, `npx vitest run`.
3. Continue with the first track above that is not done.

Secrets are on the owner's computer, outside this folder, and in the settings of Vercel and Supabase. None are needed to build or test.

## Needs the owner

Nothing here stops the work. All of it is asked once, at the end.

- **Claude inside Forma, optional.** Claude's Max, Ultra and Team plans include monthly API credits. They need no payment method, and requests stop when the credits run out (read on 2026-12-16 at platform.claude.com/docs/en/about-claude/api-credits-for-subscribers). Using them means linking a Console organization and accepting terms, which only the owner can do. Until then "Open chat and paste" is the way, and the automatic call stays off.
