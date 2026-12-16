# Search

Pure functions with injected network. No `node:` imports, so discovery can run in the edge function.

```ts
// entry.ts
readEntry(text: string, stores?): { kind: 'url', url: string } | { kind: 'request', query: ShoppingQuery }
understood(query): searchFilters & { category, fitWords }     // `understood` in the contract

// query.ts
parseRequest(text, names?): ShoppingQuery
withFilters(query, filters, saved?): ShoppingQuery
providerText(query): string                                    // the only words a search service gets
forStores(query): ShoppingQuery                                // what a store adapter gets
requestMessages(query): string[]                               // what was left out or not understood

// filters.ts
matchFilters(product: ProductFacts, query): { status, unknown, failed }

// plan.ts
planSearch(query, stores, { adapterOf?, likedBrands? }?): { ask: string[], openAtStore: { store, url }[], domains: string[], messages: string[] }

// discover.ts
discover(query, plan, { net, adapterOf?, providers?, signal? }): Promise<{ candidates, messages, partial, cancelled }>
readCandidates(query, candidates, { net, signal?, limit? }): Promise<{ products: ParsedProduct[], unverified: { url, title, reason }[], messages: string[] }>

// rank.ts, in the API only
searchHits(scored: { product, verdict, closestSize, productId? }[], query, { likedBrands? }?): { hits: SearchHit[], messages: string[] }
rankHits(hits, { likedBrands? }?): SearchHit[]
hitFrom(product: ParsedProduct, match): SearchHit

// providers.ts
webSearch({ tavilyKey? }, request: fetch): Promise<{ providers: SearchProvider[], message: string | null }>
```

## Wiring `POST /search`

The edge function finds and reads pages. It never learns anything about the wardrobe. The API scores the pages and puts them in order.

In the API:

1. `readEntry(text)`. A `url` goes to the import path, with `via: 'search'`.
2. `const query = withFilters(entry.query, filters, savedCap)`. Keep the full query with the search.
3. Saved products: keep those where `matchFilters` is not `excluded`. Pass `category` in the facts, and another kind of garment is excluded too.
4. `const plan = planSearch(query, STORE_MANIFESTS, { likedBrands })`. Return `openAtStore`, and `requestMessages(query)` with `plan.messages`, at once.
5. Queue a job with `{ query: forStores(query), plan }`. `forStores` takes the size out, because the job does not need it.

In the edge function, for that job:

6. `const found = await discover(query, plan, { net, providers, signal })`.
7. `const read = await readCandidates(query, found.candidates, { net, signal })`.
8. Finish the job with `{ ...read, messages: [...found.messages, ...read.messages] }`. This is `SearchJobResult` in `services/ports.ts`. Both functions return what they have when the signal fires, and never throw for a store that fails.

Back in the API:

9. Score each product against the owner's garments, then `searchHits(scored, query, { likedBrands })` with the full query from step 2. It checks the size, makes the hits and orders them. Use `hitFrom` and `rankHits` yourself if saved products and new pages are ranked together.

## Rules the code keeps

- A request has no place for body data. Numbers with units, body words with numbers, email addresses and phone numbers are taken out before anything else is read, and reported. Sizes are used for local filtering only and are not sent.
- Liked brands only change the order of `plan.ask` and `plan.openAtStore`. They are never in a request.
- At most 4 stores are asked and 8 linked for one request. A store is asked only when its discovery status is `verified` or `partial` and `adapterFor(home)` has `discover`, which it lacks when the manifest does not list `http`.
- A link found by a search is a candidate. Price and stock words are removed from its title. It becomes a hit only after its own page was read.
- Order: confirmed matches, then fewer unconfirmed filters, then the local fit verdict, then liked brands.
- `M Short` does not match a request for `M`.

## Search services

| Service | State |
|---|---|
| Tavily | Off without `tavilyKey`. 1,000 free credits a month, no card, one credit for each basic search. `webSearch` reads the account's usage first and stays off when no included credits are left, so pay-as-you-go is never reached. The usage call allows 10 requests in 10 minutes: cache the result of `webSearch` for a few minutes. |
| Brave | The adapter is kept, but Brave requires a credit card, so `webSearch` never returns it. |
