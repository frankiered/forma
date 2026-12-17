# Deploy and roll back

Order: database, then edge function, then website. A new version must always work with the database as it was before, so each step can be undone alone.

Before: `npm run check:privacy`, `npm run typecheck`, `npm test`. The same checks run on GitHub for every push to `main`.

## Database

```
supabase db push --dry-run --remote=<ref>
supabase db push --remote=<ref>
npx tsx scripts/check-live-isolation.mts <secrets file>
```

Never edit a migration that was applied. There is no automatic way back: write a new migration that undoes the change, and [make a backup](backup.md) first. The real project runs Postgres 17.

The website signs in to the database as `api_login`. `npx tsx scripts/set-database-login.mts <secrets file>` gives that role its password. See [secrets.md](secrets.md).

## Edge functions `retrieve` and `read-part`

```
node scripts/edge/build.mjs
supabase functions deploy retrieve read-part --remote=<ref> --use-api --no-verify-jwt --workdir supabase/functions/retrieve/dist
```

- The build puts all store readers into one file of about 1 MB, so Docker is not needed.
- Both are the same code. `retrieve` takes jobs from the queue and runs the daily round. `read-part` reads one store's list, or a few pages, so that heavy answers can never stop the search itself. Deploy them together, and the website right after when a search changed.
- `--no-verify-jwt` is right: the function checks `x-forma-secret` itself.
- Its secrets are set once, from a file with only these lines: `FORMA_RETRIEVE_SECRET` (the same value as on Vercel) and, for web search, `TAVILY_API_KEY`. Every line of that file is given to the function, so never use the full secrets file.
  `supabase secrets set --remote=<ref> --env-file <file>`
- Then run the health check, and read one store page with `scripts/check-live-retrieve.mts`.

Back: check out the earlier commit in a second folder (`git worktree add ../forma-before <commit>`), run `npm ci`, and build and deploy from there.

## Website

```
vercel link --project forma
npx tsx scripts/set-site-settings.mts <settings file> <path to the Vercel program>
vercel deploy --prod --env FORMA_VERSION=$(git rev-parse --short HEAD)
npx tsx scripts/check-live-api.mts <secrets file> https://<site>
npx tsx scripts/check-live-site.mts <secrets file> https://<site> phone
```

A push to GitHub does not deploy: the project is not connected to the repository. `.vercelignore` names the few folders that are uploaded. Settings are listed in `.env.example`, and a changed one only counts after the next deployment. Delete the `.env.local` file that `vercel link` leaves behind.

## The daily round

Searches are answered from a shared list of what the stores sell, so that nobody waits for the stores. `vercel.json` has Vercel call `/api/cron/lists` twice a day, at some time between 8 and 9 and between 10 and 11 in the morning UTC. It sends `CRON_SECRET` by itself. The page reader then reads every list that is older than 20 hours, one garment a minute, in about nine minutes. The second call picks up what the first one missed and otherwise does nothing. This also keeps the free database project awake.

A search still works without it: it shows what is known and has lists older than 30 hours read again while the person looks at the results.

After the lists comes the page round, for the stores in `PAGES_SAY_MORE` (`src/server/search/catalog.ts`). It opens four pages of each store a minute for an hour, those never read first. A store that refuses is left alone until the next day.

```
npx tsx scripts/check-live-round.mts <secrets file> <app.env file> https://<site>
npx tsx scripts/check-live-lists.mts <secrets file> all
npx tsx scripts/check-live-search.mts <secrets file> https://<site> "black pants" "leather jacket"
```

The first one reads all lists now, for example after a store's reader changed, and shows what each store gave. The second one searches as an invented account and measures how long it takes.

Back: in Vercel, Deployments, choose the one before, Instant Rollback. The Hobby plan goes back one production deployment. After a rollback, new pushes do not go live until you promote one.
