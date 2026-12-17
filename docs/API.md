# API, version 1

Generated from `src/contract/v1.ts` by `npm run contract`. Base path `/api/v1`.

- The website signs in with an http-only cookie. The iPhone app sends `Authorization: Bearer`.
- Changes carry the `version` they saw. 409 means someone changed it first, and `error.current` holds the newer record.
- A POST may carry `Idempotency-Key`. Sending it again returns the first answer.
- Errors look like `{ "error": { "code", "message" } }`, and the message can be shown to a person.

| Call | Needs sign-in | What it does |
|---|---|---|
| `GET /health` | No | Is the service up |
| `POST /auth/code` | No | Emails a sign-in code to an invited address. Answers the same for every address. |
| `POST /auth/verify` | No | Web gets an http-only cookie and null tokens. Native gets tokens for the Keychain. |
| `POST /auth/refresh` | No | Native only |
| `POST /auth/signout` | Yes | Ends this session, or all of them |
| `GET /me` | Yes | Who is signed in |
| `GET /realtime` | Yes | A short-lived pass for live updates. Keep it in memory only. |
| `GET /preferences` | Yes |   |
| `PATCH /preferences` | Yes |   |
| `GET /body` | Yes | Newest first. The first one is in use. |
| `POST /body` | Yes | Adds a dated snapshot and keeps the older ones |
| `PATCH /body/:id` | Yes |   |
| `DELETE /body/:id` | Yes |   |
| `GET /garments` | Yes |   |
| `POST /garments` | Yes |   |
| `GET /garments/:id` | Yes |   |
| `PATCH /garments/:id` | Yes |   |
| `DELETE /garments/:id` | Yes |   |
| `POST /garments/:id/wears` | Yes |   |
| `POST /garments/:id/washes` | Yes |   |
| `POST /garments/:id/photos` | Yes | multipart/form-data with `file` (JPEG, PNG or WebP, up to 4 MB) and `caption`. Location data is removed. |
| `DELETE /photos/:id` | Yes |   |
| `POST /imports` | Yes | Queues one page. Sharing the same link twice returns the same job. |
| `POST /imports/page` | Yes | Reads a page the person already has open. Nothing is fetched. |
| `GET /jobs` | Yes |   |
| `GET /jobs/:id` | Yes |   |
| `POST /jobs/:id/cancel` | Yes |   |
| `POST /jobs/:id/retry` | Yes |   |
| `GET /products` | Yes |   |
| `POST /products` | Yes | A product typed in by hand |
| `GET /products/:id` | Yes | `tee` picks the owned garment to compare with |
| `PATCH /products/:id` | Yes | A correction stays yours when the page is read again |
| `DELETE /products/:id` | Yes |   |
| `PUT /products/:id/measurements` | Yes | A null value removes your own number |
| `PUT /products/:id/body-ranges` | Yes |   |
| `POST /products/:id/refresh` | Yes | Reads the page again for price and stock |
| `POST /products/:id/checkout` | Yes | The checked shop address to open in the system browser. Forma never orders. |
| `POST /charts/read` | Yes | Reads a pasted size chart. Saves nothing. |
| `POST /search` | Yes | Answers at once with what is known: saved pieces and the stores’ lists. While the job runs, GET /search/:id may have more. |
| `GET /search/:id` | Yes | Sorts and narrows all that was found, not only the pieces that were sent before |
| `GET /searches` | Yes |   |
| `DELETE /searches` | Yes | Forgets the search history |
| `GET /stores` | Yes | What each store allows, with dates |
| `GET /saved` | Yes |   |
| `POST /saved` | Yes | Saving the same color and size twice returns the first one |
| `PATCH /saved/:id` | Yes |   |
| `DELETE /saved/:id` | Yes |   |
| `GET /compare` | Yes |   |
| `GET /outcomes` | Yes |   |
| `POST /outcomes` | Yes |   |
| `DELETE /outcomes/:id` | Yes |   |
| `POST /outcomes/:id/wardrobe` | Yes | Adds a tee you kept to the wardrobe |
| `GET /fit` | Yes | Trial ranges, weights, history and suggested changes |
| `PUT /fit` | Yes |   |
| `POST /fit/undo` | Yes |   |
| `POST /fit/suggestions/:id` | Yes |   |
| `GET /ai` | Yes |   |
| `POST /ai/handoffs` | Yes | Writes a request to paste into the chat. No measurements, photos or account details. |
| `POST /ai/handoffs/:id/answer` | Yes | Checks a pasted answer. Saves nothing. |
| `POST /ai/handoffs/:id/accept` | Yes | Adds the chosen items, marked as unverified |
| `GET /export` | Yes | Everything, as one file |
| `POST /import` | Yes | Restores a Forma or FrankieFit export |
| `DELETE /account` | Yes | Removes every row, photo and session |
