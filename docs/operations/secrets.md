# Changing secrets

Change one when it may have been seen, or when someone with access leaves. Values are in the owner's secrets file, outside this folder, and in the settings of Vercel and Supabase. After every change on Vercel, deploy again, because running versions keep the old value.

| Secret | Where it is used | How to change it |
|---|---|---|
| `FORMA_RETRIEVE_SECRET` | Vercel and the edge function | Make one with `openssl rand -hex 32`. Set it in Supabase (`supabase secrets set`, see [deploy.md](deploy.md)) and then on Vercel, and deploy. In between, imports wait or fail. Try those again |
| `CRON_SECRET` | Vercel only | Make one with `openssl rand -hex 32`, put it in the settings file, send it to Vercel, deploy. Vercel sends it along with the daily call by itself |
| `DATABASE_URL` | Vercel | `npx tsx scripts/set-database-login.mts <secrets file>` gives the role `api_login` a new random password and writes the new address into the file. Postgres only receives the scrambled form, because such statements end up in its logs. Copy the address to Vercel at once and deploy: until then the website cannot reach its data |
| Database password of `postgres` | The secrets file, for migrations and backups | Supabase dashboard, Database, Settings. The website does not use it |
| `SUPABASE_SECRET_KEY` | Vercel, only to delete accounts and photos | Make a second secret key in the dashboard, put it on Vercel, deploy, try it, then delete the old one |
| `keys.service_role` in the secrets file | The reader at home, and the live checks | Make a second secret key in the dashboard, put it in the file, then delete the old one |
| `FORMA_WORKER_KEY` | The optional worker | Its own secret key, named after the worker, so it can be deleted alone |
| `TAVILY_API_KEY` | The edge function | Make a new one at Tavily, set it in Supabase, delete the old one |
| `DATABASE_CA` | Vercel | Not secret. Supabase's public certificate "Supabase Root 2021 CA", valid until 26 April 2031. Replace it before then, or the website will refuse to connect |

The edge function gets its own database key from Supabase. The job queue's functions refuse signed-in people and answer only the service role. That was checked on the real project.

If a secret was ever committed, change it. Deleting the commit is not enough.
