# When something is wrong

Start with the health checks in [README.md](README.md). They say which part it is.

| What you see | Likely reason | What to do |
|---|---|---|
| Health says `"database":false` | Project paused, wrong `DATABASE_URL`, or 402 from a limit | Open the Supabase dashboard. Resume the project, or see [limits.md](limits.md). If the password was just changed, put the new `DATABASE_URL` on Vercel |
| The whole website is down | A bad deployment, or a Vercel limit | Roll back ([deploy.md](deploy.md)). Look at Usage on Vercel |
| No page can be read | The function is missing, or the two secrets differ | Run its health check. 401 with the right header: set `FORMA_RETRIEVE_SECRET` in both places again. 404: deploy it |
| One store stopped working | The shop changed its page, or refuses now | `npm run check:store`, then that store's folder. A refusal is an answer: change the store's record, never look for a way around it |
| A search finds little, or prices are days old | The daily round did not run, or a store changed its lists | Vercel, Settings, Cron Jobs: run it by hand. `npx tsx scripts/check-live-lists.mts <secrets file> <garment>` shows which store gave nothing |
| "Too heavy to read" | The page is over the limits of a free function | Share the page from the browser. See [limits.md](limits.md) |
| No sign-in code arrives | The address was not invited, or the hourly email limit of Supabase | Check the spam folder and the Auth log, and wait an hour |

The function's log is in the Supabase dashboard, Edge Functions, `retrieve`, Logs. Each line has the first 8 characters of the job and how it ended. When a page had no product, it also has the shop's host, the size and the page's title.

## If data or a secret may have leaked

1. Stop it: change the secret ([secrets.md](secrets.md)). If one person could see another's data, pause the project in the Supabase dashboard. Nothing is lost.
2. Find out how far it went: the logs of Vercel (one hour only, so look first) and Supabase, and `git log -p` for a committed secret.
3. Fix it, and add a test that fails without the fix.
4. Run `scripts/check-live-isolation.mts` before opening it again.
5. Tell the people whose data it was what happened, and when.
