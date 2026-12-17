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
| Website | Live at the project's free Vercel address. 199 browser tests on a real build, desktop and phone, with checks for accessibility |
| API, version 1 | Live, 63 calls, used by both clients |
| Database and access rules | Live, 10 migrations. Two invented accounts could not reach each other's rows, photos or live updates, directly and through the API (`check-live-isolation.mts`, `check-live-api.mts`) |
| Fit scoring | All eight garments. Each answer says whether it rests on measurements, a size chart or the label. 20,363 of 20,394 pieces get one, the others have no readable size. See `SIZING.md` |
| Search | Answers for all eight garments from a shared catalog of the stores' lists. Understands color, fabric, cut, price, store, brand, and sizes such as M, 32x30, 40R and 15.5 |
| Daily round | `/api/cron/lists`, one garment a minute, and after it single pages of the stores that give measurements only there. See the notes below |
| Sorting and filtering | On the website and in the iPhone app: by price or brand, and by store, brand, color, size, condition, price and stock, over everything that was found |
| The 55 stores of the plan | Reviewed. 29 are read automatically, 25 of them with whole lists. Two more, Zara and Massimo Dutti, are read by the reader at home. The others refuse tools or limit them, and their pages are shared by hand. `RETAILER-COVERAGE.md` has each one |
| Used markets | Poshmark of the plan, and seven more: Marrkt, Geartrade, Justin Reed, INA, Levi's Secondhand, Carhartt Reworked and Arc'teryx ReGear. About 4,700 pieces. Grailed, eBay, Depop, Vestiaire, The RealReal, thredUP, Mercari and Etsy refuse tools |
| Page reading in the cloud | Live, two functions |
| Moving an old FrankieFit database | Done once for the owner, compared record by record, and it can be undone |
| iPhone app | Built and tested in a simulator on GitHub's Macs: 45 unit and 12 screen tests |
| Optional worker for one's own computer | Its tests pass |

### Found by testing it live

- Two stores answered their plain address with British prices. Both are fixed, and `check-live-prices.mts` compares every store's list with its own pages.
- The round first stopped after 29 lists, because the platform allows 30 calls between functions in a minute.
- The first page round, on 2026-12-17, opened 1,319 pages at nine stores in an hour, and 726 pieces of those stores now have real measurements. They showed that the ranges for shirts, polos, tees, jackets and coats began too wide. See `SIZING.md`.
- The first search on a server that has just started takes three to five seconds for trousers with jeans, because 4,600 pieces are loaded and worked out once. After that it takes one to two.
- In that round, Luca Faloni, rag & bone and Shopbop said no after three or four pages. They are left alone until the next round, and the function's log names the reason from now on. If it is `blocked` or `robots`, take the store out of `PAGES_SAY_MORE`.

- An independent review of the sizing found ten mistakes on 2026-12-17, all fixed the same day. The worst: coats were turned down for being long, blazers and sweaters leaned a size up, and European and French waists were read as inches. `sizes-in-the-wild.test.ts` has each of them.

### Not proven

- The iPhone app has never run on a real iPhone. That needs an Apple account for signing, and a Mac or a paid build. The share extension and the live service were not tried from it.
- The Docker image was never built, and the worker's `serve` ran only against a stand-in queue.
- Backup and restore were written down and not tried on the live project.
- Zara and Massimo Dutti stay current only while the reader at home runs every day on the owner's computer. Both showed a silent check for robots on 2026-12-17, after which the reader stops. Whether to go on is the owner's decision.
- Nobody has yet compared the estimates with clothes that were bought and tried on. The check in `SIZING.md` is against stores' own numbers.

## To resume

1. Read `docs/ARCHITECTURE.md`, this file and `git log`.
2. `npm ci`, `npx tsc --noEmit`, `npx vitest run`.
3. `docs/operations/README.md` has the live checks.

Secrets are on the owner's computer, outside this folder, and in the settings of Vercel and Supabase. None are needed to build or test.

## Needs the owner

Nothing here stops the work. All of it is asked once, at the end.

- **Claude inside Forma, optional.** Claude's Max, Ultra and Team plans include monthly API credits. They need no payment method, and requests stop when the credits run out (read on 2026-12-16 at platform.claude.com/docs/en/about-claude/api-credits-for-subscribers). Using them means linking a Console organization and accepting terms, which only the owner can do. Until then "Open chat and paste" is the way, and the automatic call stays off.
