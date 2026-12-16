# Chat handoff

Pure functions. No database, no routes, no key. The backend stores the handoff and calls these.

```ts
// handoff.ts
writeHandoff(products: HandoffProduct[], question: string, provider: 'anthropic' | 'openai'):
  { provider, prompt: string, openUrl: string, leftOut: string[] }

// answer.ts
readAnswer(text: string, products: AnswerProduct[]):
  { preview: Omit<handoffPreview, 'handoffId'>, claims: AcceptableClaim[] }
acceptClaims(text: string, products: AnswerProduct[], keys: string[]): AcceptableClaim[]
interface AcceptableClaim { key, productId: string, field, size: string | null, value: string, cm: number | null,
  originalValue: number | null, originalUnit: 'cm' | 'in' | null, sourceUrl: string, quote: string }
const AI_MEASUREMENT = { origin: 'ai', landmark: 'unknown', method: 'unstated', reliability: 'manual', inUse: false }

// gate.ts
listProviders(): aiProvider[]                                  // the answer to GET /ai
automaticAllowed(provider, records?): { allowed: boolean; reason: string }

// assistants.ts (locked today)
askAssistant(provider, prompt, { key: () => string, request: fetch, signal?, timeoutMs?, records? }): Promise<string>
class AssistantProblem extends Error { code; retryAfter? }
```

`HandoffProduct` is `{ url, title, brand, category, styleCode, composition, hemType, colours, sizes }`. `AnswerProduct` adds `id` and, if you have them, `measurements` (`{ size, field, cm }[]`) so that a number you already hold is not offered again. `AcceptableClaim` has the shape in `services/ports.ts`. With `cm` set it is a measurement. With `cm` null it is a fact in words, and `field` is `composition`, `hemType`, `price`, `availability` or `styleCode`.

## Wiring

- `POST /ai/handoffs`: load the products, call `writeHandoff`, store `prompt`, `leftOut`, `provider` and the product ids **in the same order**. A product without an address is named by its place in the list.
- `POST /ai/handoffs/:id/answer`: call `readAnswer` with the same products in the same order. Return `preview` with the `handoffId`. Save nothing except, if you like, the pasted text.
- `POST /ai/handoffs/:id/accept`: call `acceptClaims` with the **stored text**, never with items sent back by the client. Keys are stable for the same text and products.

## Rules the code keeps

- `writeHandoff` copies named fields only. Passing a whole product row is safe: notes, analysis, measurements and ids are not read. Numbers, measurements and sentences about a person are taken out of the question, and `leftOut` says so in words without repeating them. A first name on its own cannot be recognized, so show the request before it is copied.
- Product text is stripped of markup, line breaks and fences, then written as JSON between two markers, and the request says that it is data.
- `readAnswer` never throws. Over 60,000 characters, or nested deeper than 12 levels, nothing is read. When an answer is too long, too deep or cut off, one `rejected` item with the key `answer` says why.
- Item status: `can_add` can be accepted. `unverified` (no public source address, the quote does not show the value, or two sources disagree) and `rejected` cannot, so `claims` holds only `can_add` items.
- An accepted measurement is stored with `...AI_MEASUREMENT`. **Store it with `inUse` false and leave it out of scoring** until the owner types the number in or picks it with `chooseMeasurementId`.
- An accepted price or stock claim is evidence with a source. It never becomes a variant's price or stock.

## The gate

`ENTITLEMENTS` in `gate.ts` is empty. Automatic calls need a record with an official document for a free entitlement **and** one for a hard spending limit of zero. Without it `askAssistant` stops before it asks for the key and before any request. Do not add a setting for a key while the list is empty.
