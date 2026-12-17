# Running Forma

| I want to | Read |
|---|---|
| Put a new version online, or go back | [deploy.md](deploy.md) |
| Make a backup, or restore one | [backup.md](backup.md) |
| Know the free limits, or wake a paused project | [limits.md](limits.md) |
| Change a password or key | [secrets.md](secrets.md) |
| Add a size chart, or build the size data again | [../SIZING.md](../SIZING.md) |
| Keep Zara and Massimo Dutti up to date | [home-reader.md](home-reader.md) |
| Run the optional browser worker, or use proxies | [worker.md](worker.md) |
| Move an old FrankieFit database over | [move-from-frankiefit.md](move-from-frankiefit.md) |
| Fix something that is wrong now | [incidents.md](incidents.md) |

`<ref>` is the Supabase project's id and `<site>` the website's address. Commands run from the `forma` folder, in a shell that understands `$NAME`.

## Is it healthy

| Check | Good answer |
|---|---|
| `curl https://<site>/api/v1/health` | `"ok":true` and `"database":true` |
| `curl -X POST https://<ref>.supabase.co/functions/v1/retrieve -H "x-forma-secret: $FORMA_RETRIEVE_SECRET" -d '{"check":true}'` | `{"ok":true,"names":true,"database":true}`. It reads no store |
| The same without the header | 401 |
| `npx tsx scripts/check-live-retrieve.mts <secrets file> <store id>` | Reads one real store page in the cloud, for an invented account that it removes. Node 22 or newer |
| `npx tsx scripts/check-live-search.mts <secrets file> https://<site> "black pants"` | A page of pieces from several stores within three seconds, for an invented account that it removes |
| `npx tsx scripts/check-live-lists.mts <secrets file> all` | Has the stores' lists read again and says how many pieces each one gave. Add a garment or store ids to read fewer |
| `npx tsx scripts/check-live-prices.mts <secrets file> 2 <store id>` | `No price differs`. Compares listed prices with the product pages. Run it after a store's reader changed |
| `npx tsx scripts/check-live-site.mts <secrets file> https://<site>` | Signs an invented person in with a phone-sized browser, imports a link, saves it and searches. Pictures go to `test-results/live` |
| `npx tsx scripts/check-live-isolation.mts <secrets file>` | Two invented accounts cannot reach each other's data. Run it after every change to the database. Node 22 or newer |
| `python -m forma_worker healthy`, in `worker` | Ends with 0 while `serve` runs. Only for the optional worker |

The secrets file is JSON, kept outside this folder. It must never be copied into it.
