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
- Both are the same code. `retrieve` takes jobs from the queue. `read-part` reads one store of a search, so that heavy pages can never stop the search itself. Deploy them together.
- `--no-verify-jwt` is right: the function checks `x-forma-secret` itself.
- Its secrets are set once, from a file with only these lines: `FORMA_RETRIEVE_SECRET` (the same value as on Vercel) and, for web search, `TAVILY_API_KEY`. Every line of that file is given to the function, so never use the full secrets file.
  `supabase secrets set --remote=<ref> --env-file <file>`
- Then run the health check, and read one store page with `scripts/check-live-retrieve.mts`.

Back: check out the earlier commit in a second folder (`git worktree add ../forma-before <commit>`), run `npm ci`, and build and deploy from there.

## Website

```
vercel link --project forma
npx tsx scripts/set-site-settings.mts <settings file> <path to the Vercel program>
vercel deploy --prod
npx tsx scripts/check-live-api.mts <secrets file> https://<site>
npx tsx scripts/check-live-site.mts <secrets file> https://<site> phone
```

A push to GitHub does not deploy: the project is not connected to the repository. `.vercelignore` names the few folders that are uploaded. Settings are listed in `.env.example`, and a changed one only counts after the next deployment. Delete the `.env.local` file that `vercel link` leaves behind.

Back: in Vercel, Deployments, choose the one before, Instant Rollback. The Hobby plan goes back one production deployment. After a rollback, new pushes do not go live until you promote one.
