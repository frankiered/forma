# Forma

A self-hosted lookbook for men's clothes that fit. Paste a link, share a page or say what you want. Forma reads the shops, compares the garment's own measurements with clothes that already fit you, and says which size to take and why. It opens the shop for you and never orders.

It runs as a website that can be put on a phone's Home Screen, and as a native iPhone app that is built and tested in a simulator. Each deployment is invite-only — you run your own instance for yourself — and it costs nothing to run on free tiers.

## Status

Forma is new: it was first built in December 2026 and is maintained by one person. There is no hosted public service, no package to install from a registry, and no user community yet — the way to use it is to clone this repository and run your own instance. Issues and pull requests are welcome, especially retailer adapters, sizing data with a stated source, and fit-engine tests.

## Where things are

| | |
|---|---|
| `src/app`, `src/components` | The website |
| `src/app/api/v1`, `src/server` | The API that the website and the iPhone app share. Every call is listed in [docs/API.md](docs/API.md) |
| `src/engine`, `src/domain` | Fit scoring, garments and units. No network, no database |
| `src/sizing` | What brands' sizes measure, for pieces that nobody measured. See [docs/SIZING.md](docs/SIZING.md) |
| `src/retailers` | One folder for each of the 62 stores, used markets included. What works at each one is in [RETAILER-COVERAGE.md](RETAILER-COVERAGE.md) |
| `supabase` | Database, access rules, and the function that reads pages |
| `ios` | The iPhone app and its share extension. See [ios/README.md](ios/README.md) |
| `home` | The reader at home: Zara and Massimo Dutti in a Chrome window on your own computer. See [docs/operations/home-reader.md](docs/operations/home-reader.md) |
| `worker` | Another optional reader, in Python and Firefox, and the tool for trying a store's pages |

How it fits together: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). How it looks and speaks: [docs/DESIGN.md](docs/DESIGN.md). What is done and what is not: [docs/PROGRESS.md](docs/PROGRESS.md).

## On your own computer

Node 20.8 or newer. The tests need no account, no key and no network.

```
npm ci
npm run typecheck
npm run lint
npm test
npx playwright install chromium
npx playwright test
```

To look around with invented data, start the stand-in API and the website:

```
STUB_PORT=4700 node tests/e2e/stub-api.mjs
FORMA_API_STUB=http://127.0.0.1:4700 SUPABASE_URL=https://127.0.0.1:4700 npx next dev -p 3300
```

Copy `.env.example` to `.env.local` and fill in your own values to run against your own Supabase project. Never commit a filled-in env file, a personal seed, measurements, photos or notes — `npm run check:privacy` checks tracked files for exactly that.

## Online

[docs/operations/README.md](docs/operations/README.md) has deployment, going back a version, backups, limits, keys and what to do when something breaks.

## Rules

- Body measurements, photos and notes never go to a shop, a search service or an assistant, and never into this repository. `npm run check:privacy` looks for them.
- A number that no page states stays empty. A shop that refuses automated reading is not worked around.
- Nothing here can spend money. Features that could are switched off until the owner decides otherwise.

## Contributing

Run `npm run check:privacy`, `npm run typecheck`, `npm run lint` and `npm test` before opening a pull request. New retailer adapters should state what the shop's pages actually publish and must not work around a shop that refuses automated reading. Sizing data needs a source a reader can check.

## License

MIT — see [LICENSE](LICENSE).
