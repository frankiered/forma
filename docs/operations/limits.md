# Free limits

Read on 2026-12-16 from the pages linked below. Nothing can be charged: both plans stop instead of sending a bill.

## Supabase Free

| Limit | When it is reached |
|---|---|
| 500 MB database | The organization can be restricted, and requests answer 402. The disk is 2 GB: from 95% full the database can only be read |
| 1 GB of files | Restricted in the same way |
| 5 GB of traffic a month | An email and a time to lower it, then requests answer 402 until the next month. Data is kept |
| 500,000 function calls a month | Forma uses one for each page, about 250 for a round over the stores' lists, and up to 600 for the pages after it. With two rounds a day that is about 50,000 a month. Reading pages stops. Everything else works |
| A week without use | The project is paused |
| 30 calls from function to function in 60 seconds, counted over a whole chain | The calls above it fail. So the daily round takes one garment a minute, or two minutes where more than 27 stores list it, and a search has at most 28 parts |
| A function: 2 s of processor time, 256 MB, 150 s | The job gets one more try in a fresh worker. Then Forma asks you to share the page yourself |

**Waking a paused project.** An email comes about a week before. In the Supabase dashboard choose the project, Resume project, confirm, and wait some minutes. This works for up to a year after the pause. Data and settings come back. Supabase does not say whether functions and their secrets do, so run the two health checks in [README.md](README.md) and deploy `retrieve` again if the second one fails. The daily round keeps it awake.

Sources: [plans](https://supabase.com/docs/guides/platform/billing-on-supabase), [pausing](https://supabase.com/docs/guides/platform/free-project-pausing), [database size](https://supabase.com/docs/guides/platform/database-size), [traffic](https://supabase.com/kb/faqs/platform/exceed-egress-quota), [functions](https://supabase.com/docs/guides/functions/limits).

## Vercel Hobby

100 GB of traffic, 1,000,000 function calls and 4 hours of processor time a month. Past a limit, that feature pauses, in most cases until 30 days have gone by. Only for personal use that is not commercial. Logs are kept for one hour. Source: [Hobby plan](https://vercel.com/docs/plans/hobby).

## How heavy a page may be

Measured on 2026-12-16 with saved pages from real stores, in Node on one computer, each page in a fresh process. Supabase's machines can be slower.

| Page | Time | Extra memory |
|---|---|---|
| under 1 MB | 0.2 s, at most 0.4 s | at most 75 MB |
| 1 to 2 MB | 0.3 s, at most 0.6 s | at most 115 MB |
| 3 MB (Nordstrom) | 0.4 s | 130 MB |
| 6 MB (Zegna) | 1.2 s | 310 MB, more than a function has |

So one import reads at most 4 MB, and one search at most 4 MB in all its pages together. The numbers are in `supabase/functions/retrieve/run.ts`.
