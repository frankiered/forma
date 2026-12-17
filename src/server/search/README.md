# Search

How a search works from start to end is in `docs/ARCHITECTURE.md`. This is the map of the folder. Only `catalog.ts` touches a database, and only through the connection it is given. Nothing here imports `node:`, so the edge function can use all of it.

| File | What it does |
|---|---|
| `entry.ts` | Tells a link from a request, and gives back what was understood |
| `personal.ts` | Takes body data, email addresses and phone numbers out of the words before anything else reads them |
| `query.ts`, `names.ts`, `size.ts` | Words to a `ShoppingQuery`: garment, color, fabric, cut, hem, size, price, store, brand. `forStores` takes the size out, `providerText` is all that a search service ever gets |
| `filters.ts` | Compares one piece with the request. "Wrong" and "not stated" are two answers |
| `plan.ts` | Which stores have lists for the garment, and which ones the person has to open |
| `catalog.ts` | The shared shelf `shops.pieces`: what to write, what to read, which lists are old, and which words of the request say something about a piece |
| `promising.ts` | Which pieces are worth opening for their measurements |
| `rank.ts` | One card for each piece, in order |
| `discover.ts`, `providers.ts` | Web search services, and reading the pages they name |

`src/server/services/search.ts` puts these together for `POST /search`. `supabase/functions/retrieve/search.ts` reads lists and pages.

## Rules the code keeps

- A store is asked for a whole garment. It never learns the words, the size, the price or who is looking.
- Sizes are used here only. Liked brands change the order and are never in a request.
- A link found by a search service is a candidate. Price and stock words are taken out of its title, and it becomes a result only after its own page was read.
- Order: every filter confirmed, then fewer words missing from the piece, then the fit verdict, then in stock, then liked brands.
- A word that no piece has is said aloud. It does not empty the page.
- `M Short` does not match a request for `M`.

## Search services

| Service | State |
|---|---|
| Tavily | Off without `tavilyKey`. 1,000 free credits a month, no card, one credit for each basic search. `webSearch` reads the account's usage first and stays off when no included credits are left, so pay-as-you-go is never reached. The usage call allows 10 requests in 10 minutes, so cache the result for a few minutes. |
| Brave | The adapter is kept, but Brave requires a credit card, so `webSearch` never returns it. |
