# Architecture

Forma is a private shopping and fit assistant for one owner, built so more accounts can be added later. Two clients, one API, one database. It costs nothing to run, and it works with the owner's computer switched off.

```
iPhone app ─┐                          ┌─ Postgres (row security per owner)
            ├─ /api/v1 on Vercel ──────┤
Website ────┘   rules, scoring, jobs   ├─ private photo storage
   │                                   ├─ live updates
   └─ page the person has open         └─ edge function "retrieve": one shop page per request
                                          optional worker on a computer: Python and Firefox
```

## Decisions

| Topic | Decision | Why |
|---|---|---|
| Hosting | Next.js on Vercel Hobby. It never requests a shop page. | Vercel's acceptable use policy forbids scraping and proxying on every plan |
| Shop pages | A Supabase Edge Function reads one page for each request the owner makes, after checking robots.txt | Works with the computer off, inside free limits |
| Shops that refuse servers | The page the person already has open is sent from the iPhone share sheet, the in-app browser, or a Safari bookmarklet. Nothing is fetched. | No block is worked around |
| Firefox | Only in the optional Python worker | Free hosting cannot run a browser |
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

## Rules that hold everywhere

- Every table has `owner_id`, row security, and tests that a second account cannot read, change, count or guess a row.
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
