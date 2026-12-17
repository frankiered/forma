# Architecture

Forma is a private shopping and fit assistant for one owner, built so more accounts can be added later. Two clients, one API, one database. It costs nothing to run, and it works with the owner's computer switched off.

```
iPhone app ─┐                          ┌─ Postgres (row security per owner)
            ├─ /api/v1 on Vercel ──────┤
Website ────┘   rules, scoring, jobs   ├─ private photo storage
   │                                   ├─ live updates
   └─ page the person has open         └─ edge function "retrieve": shop pages, and lists once a day
                                          reader at home: Zara and Massimo Dutti in a Chrome window
                                          optional worker on a computer: Python and Firefox
```

## Decisions

| Topic | Decision | Why |
|---|---|---|
| Hosting | Next.js on Vercel Hobby. It never requests a shop page. | Vercel's acceptable use policy forbids scraping and proxying on every plan |
| Shop pages | A Supabase Edge Function reads the page a person asks for, and each store's public lists once a day, after checking robots.txt | Works with the computer off, inside free limits |
| Shops that refuse servers | The page the person already has open is sent from the iPhone share sheet, the in-app browser, or a Safari bookmarklet. Nothing is fetched. | No block is worked around |
| Zara and Massimo Dutti | A Chrome window on the owner's computer reads their lists and the links that were asked for (`home/`). It is visible, does not hide that a program drives it, and stops at a check | They answer browsers and not servers, free hosting cannot run a browser, and the owner asked for it |
| Firefox | Only in the optional Python worker | The same |
| Database access | `pg` through the pooler. Each request runs in one transaction as the database role `authenticated` with the caller's id in `request.jwt.claims`, so row security always applies | The service key is never used to serve a person |
| Tests without Docker | PGlite runs the real migrations in memory | This computer has no Docker |
| Scoring | `src/engine`, pure and versioned, runs only on the server | Both clients show the same result |
| Sign-in | Six-digit email code, invited addresses only. The website keeps tokens in http-only cookies; the iPhone app keeps them in the Keychain | |
| Assistants | "Open chat and paste" for Claude and ChatGPT. Automatic calls are built, tested with stand-ins, and locked off | Neither provider offers free automatic access to a hosted third-party app |
| Name | `src/brand.ts` on the web, `ios/Config/Brand.xcconfig` on iPhone | The name may change |

## How an import runs

1. `POST /imports` checks the address, finds the store, removes tracking, and writes a job. The same link again returns the same job.
2. If the store allows ordinary requests, the API asks the edge function to take the job, then answers at once. Otherwise the job ends as `needs_page`, with instructions.
3. The edge function claims the job with a lease, reads robots.txt, fetches, parses with the store's adapter, and stores the parsed result on the job. A heartbeat keeps the lease. One transient failure is retried once. A refusal is never retried.
4. The result is turned into a product by the API, in the transaction that first sees the finished job (`finishJob`). This is safe to repeat.
5. Clients follow the job with live updates, and poll every two seconds while a job is active as a fallback. Closing the app loses nothing.
6. A job whose lease ran out is taken again, at most three times in all.

`POST /imports/page` skips steps 2 and 3: the API parses the page it was given.

## How a search works

1. Every store whose lists may be read has `lists` in its adapter: one to six requests give a whole garment, such as all its jackets, with price, colors, sizes and stock.
2. Used markets are stores like the others. Each piece says whether it is new or used, or that the store does not tell. Both are found unless the words or the choices say otherwise.
   These lists stand in the schema `shops`, the same for everyone. `GET /api/cron/lists` has them renewed every morning. A list that came only in part adds what came and takes nothing away. Reading one is a request to the edge function of its own.
3. `POST /search` turns the words into filters and answers from `shops.pieces` in the same request. Unknown and wrong are kept apart: a piece whose color nobody stated is shown as "not confirmed".
   The whole garment stays in the function's memory for ten minutes, or until something in it changes, so sorting and filtering ask the database one short question.
   `GET /search/:id` takes the order and the choices (`src/server/search/narrow.ts`). They count for every piece that was found, and the answer says how many pieces each other choice would leave.
4. Only when a list is missing or older than 30 hours does a job have it read again. A store that just failed is left in peace for an hour.
5. For tees the job also opens a few of the best pieces, because measurements stand only on their own pages. What it learns is kept for the next search.
6. A garment that is not scored gets the size to start with from the store's body chart, or from the label where the label is a measurement (`src/domain/labelSize.ts`).

The reader is told stores and a garment. It never learns the words, the sizes, the price or who asks.

## Rules that hold everywhere

- Every table about people has `owner_id`, row security, and tests that a second account cannot read, change, count or guess a row. The only tables without an owner are in `shops`. They say what stores sell, and nothing about who looked.
- `version` goes up on every change. A change made from an older version answers 409 with the newer record.
- Deleting writes a row in `deletions`, so a late write from another device cannot bring a record back.
- Predictions are never changed after they are saved.
- Body measurements, photos and notes are never sent to a shop, a search service or an assistant.
- Page text is data. It is cleaned before it is stored, escaped when it is shown, and never obeyed.
- No secret reaches a client, a log, or the repository.
- Free limits: when one is close or reached, the feature says so and the rest keeps working. Nothing can be charged.

## Who owns what while Forma is being built

| Area | Paths |
|---|---|
| Lead | `src/contract`, `src/retailers/{contract,shared,shopify,generic,index}.ts`, `src/server/import`, `src/engine`, `src/domain`, `package.json`, root configuration, `docs` |
| Backend | `src/server/db`, `src/server/services`, `src/server/auth`, `src/app/api`, `supabase/migrations`, `tests/unit/services`, `tests/unit/api` |
| Website | `src/app` except `api`, `src/components`, `src/styles`, `src/lib`, `public`, `tests/e2e` |
| iPhone | `ios`, `.github/workflows/ios.yml` |
| Platform | `worker`, `supabase/functions`, `scripts/edge`, `scripts/migrate-local`, `Dockerfile`, `.github/workflows/web.yml`, `docs/operations` |
| Research | `src/server/ai`, `src/server/matching`, `src/server/search`, and their tests |
| Stores | `src/retailers/stores/<own stores>` |

Only the lead installs packages, commits, pushes, deploys or touches a live project.
