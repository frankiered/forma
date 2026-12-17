import { z } from 'zod';
import { CATEGORY_IDS } from '@/domain/categories';
import {
  availabilitySchema, bodyInputSchema, categorySchema, cutSchema, garmentInputSchema, hemSchema, isoDate, landmarkSchema, measurementRowsSchema, methodSchema, outcomeSchema, preferencesSchema,
  productInputSchema, ratingsSchema, reliabilitySchema, settingsSchema, stretchSchema, unitSchema, washSchema, wearSchema,
} from '@/domain/schemas';

/**
 * Version 1 of the API that the website and the iPhone app share. Base path /api/v1.
 * Lengths are centimeters, moments are UTC ISO strings, plain dates are yyyy-mm-dd. Unknown is null or 'unknown', never zero.
 * Changes inside v1 only add optional fields.
 */
const text = (max: number) => z.string().trim().max(max);
const moment = z.string();
const id = z.string().uuid();
const row = { id, version: z.number().int().positive(), createdAt: moment, updatedAt: moment };
/** Every change to an existing record says which version it saw. A newer one on the server answers 409 with `current`. */
const seen = { version: z.number().int().positive() };

export const errorBody = z.object({
  error: z.object({
    code: z.enum(['signed_out', 'forbidden', 'not_found', 'invalid', 'conflict', 'too_large', 'rate_limited', 'offline', 'unavailable', 'failed']),
    message: z.string(), retryAfter: z.number().optional(), current: z.unknown().optional(),
  }),
});

// Account ----------------------------------------------------------------------
export const me = z.object({ id, email: z.string(), role: z.enum(['owner', 'member']), empty: z.boolean() });
export const tokens = z.object({ accessToken: z.string(), refreshToken: z.string(), /** Seconds since 1970. */ expiresAt: z.number(), me });
export const preferences = preferencesSchema.extend({ version: z.number().int().nonnegative() });

// Wardrobe ---------------------------------------------------------------------
export const bodySnapshot = bodyInputSchema.extend(row);
export const photo = z.object({ id, caption: z.string(), url: z.string(), expiresAt: moment });
export const garmentMeasurement = z.object({
  field: z.string(), label: z.string(), cm: z.number(), originalValue: z.number(), originalUnit: unitSchema, method: methodSchema, landmark: landmarkSchema, reliability: reliabilitySchema, washState: z.string(), source: z.string(),
});
export const wear = wearSchema.extend({ id, createdAt: moment });
export const wash = washSchema.extend({ id, createdAt: moment });
export const garment = z.object({
  ...row, name: z.string(), brand: z.string(), reference: z.string(), labelSize: z.string(), category: categorySchema, colour: z.string(), composition: z.string(), stretch: stretchSchema, cut: cutSchema, hemType: hemSchema,
  washState: z.string(), isReference: z.boolean(), isSeed: z.boolean(), overall: z.number().nullable(), feedback: ratingsSchema, currentFeedback: ratingsSchema, notes: z.string(),
  measurements: z.array(garmentMeasurement), photos: z.array(photo), wears: z.array(wear), washes: z.array(wash),
});

// Products ---------------------------------------------------------------------
export const storeRef = z.object({ id: z.string(), name: z.string() });
export const variant = z.object({
  colour: z.string(), size: z.string(), length: z.string().optional(), price: z.number().nullable(), currency: z.string(), availability: availabilitySchema, note: z.string(), url: z.string(), checkedAt: moment,
});
export const verdict = z.enum(['strong', 'try_first', 'skip', 'insufficient']);
/** What an answer rests on, best first: enough numbers from the piece itself, some of them, a size chart, or no more than the label. */
export const basis = z.enum(['measured', 'partly_measured', 'size_chart', 'label']);
/** From 0 to 1, how likely it is that a size fits. Null where there is no answer. */
const likelihood = z.number().min(0).max(1).nullable();
const graded = z.object({ level: z.enum(['high', 'medium', 'low']), reasons: z.array(z.string()) });
export const fieldView = z.object({
  field: z.string(), label: z.string(), cm: z.number().nullable(),
  /** The owner's trial range. Two entries when stretch is unknown. */
  bands: z.array(z.object({ fabric: z.enum(['low', 'medium']), min: z.number(), max: z.number() })),
  position: z.enum(['within', 'above', 'below', 'depends', 'unknown', 'not_scored']),
  ownedCm: z.number().nullable(), differenceCm: z.number().nullable(),
  /** False when the two numbers were taken between different points, so no difference is given. */
  comparable: z.boolean(), landmark: landmarkSchema.nullable(),
  /** Worked out where `cm` is null because nobody measured it. Two thirds of such numbers are nearer than `sd`. */
  estimate: z.object({ cm: z.number(), sd: z.number(), why: z.string() }).nullable(),
  /** What should fit, where the person has no trial range for it. */
  aim: z.object({ min: z.number(), max: z.number(), from: z.enum(['trial_ranges', 'wardrobe', 'tees', 'body', 'usual_size']) }).nullable(),
});
export const sizeAnalysis = z.object({
  size: z.string(), verdict, verdictText: z.string(), likelihood, basis: basis.nullable(), summary: z.string(), compromise: z.string(), reasons: z.array(z.string()),
  score: z.number().nullable(), scoreRange: z.tuple([z.number(), z.number()]).nullable(), withheldBecause: z.string().nullable(), coverage: z.number(),
  evidence: graded, confidence: graded, silhouette: z.enum(['resolved', 'unresolved']),
  nearest: z.object({ garmentId: z.string(), label: z.string(), claim: z.enum(['similar', 'closest', 'not_enough_data']), sameFabric: z.boolean().nullable() }).nullable(),
  fields: z.array(fieldView), risks: z.array(z.object({ code: z.string(), severity: z.enum(['serious', 'caution', 'note']), text: z.string() })),
  shape: z.array(z.string()), missing: z.array(z.string()), alterations: z.array(z.string()),
});
export const analysis = z.object({
  calibrated: z.boolean(), engineVersion: z.string(), closestSize: z.string().nullable(), provisional: z.boolean(), goodBuy: z.boolean(),
  headline: z.string(), sentence: z.string(), verdict, sizes: z.array(sizeAnalysis), notes: z.array(z.string()), unranked: z.array(z.string()),
  /** Sizes that the numbers cannot tell apart, the trimmer first. */
  between: z.object({ sizes: z.array(z.string()), text: z.string() }).nullable(),
  bodyGuidance: z.string().nullable(), settle: z.array(z.string()), questionForShop: z.string(), owned: z.object({ garmentId: z.string(), label: z.string() }).nullable(),
});
const productBase = {
  ...row, title: z.string(), brand: z.string(), store: storeRef.nullable(), url: z.string().nullable(), category: categorySchema, condition: z.enum(['new', 'used', 'unknown']), seller: z.string().nullable(),
  imageUrl: z.string().nullable(), priceFrom: z.number().nullable(), priceTo: z.number().nullable(), currency: z.string(), availability: availabilitySchema,
  checkedAt: moment.nullable(), stale: z.boolean(),
};
export const productSummary = z.object({ ...productBase, verdict, likelihood, basis: basis.nullable(), closestSize: z.string().nullable(), headline: z.string() });
export const productMeasurement = z.object({
  id: z.string(), size: z.string(), field: z.string(), label: z.string(), cm: z.number(), originalValue: z.number(), originalUnit: unitSchema, method: methodSchema, landmark: landmarkSchema, reliability: reliabilitySchema,
  origin: z.enum(['import', 'paste', 'manual', 'ai']), chosen: z.boolean(), inUse: z.boolean(), excerpt: z.string(), sourceUrl: z.string(), fetchedAt: moment,
});
export const product = z.object({
  ...productBase, reference: z.string(), styleCode: z.string(), composition: z.string(), stretch: stretchSchema, cut: cutSchema, hemType: hemSchema, fitText: z.string(), notes: z.string(), country: z.string(),
  images: z.array(z.string()), colours: z.array(z.string()), sizes: z.array(z.string()), variants: z.array(variant), measurements: z.array(productMeasurement),
  disagreements: z.array(z.object({ size: z.string(), field: z.string(), label: z.string(), settled: z.boolean(), optionIds: z.array(z.string()) })),
  evidence: z.array(z.object({ field: z.string(), value: z.string(), excerpt: z.string(), sourceUrl: z.string(), reliability: reliabilitySchema, fetchedAt: moment, editedByYou: z.boolean() })),
  importNotes: z.array(z.string()), leftOut: z.array(z.object({ what: z.string(), why: z.string() })), measurable: z.array(z.object({ key: z.string(), label: z.string(), how: z.string(), loop: z.boolean() })),
  /** The color and size the shared link pointed at. */
  chosen: z.object({ colour: z.string(), size: z.string() }).nullable(), analysis,
});

// Imports and jobs -------------------------------------------------------------
export const job = z.object({
  id, kind: z.enum(['import', 'refresh', 'search']), status: z.enum(['queued', 'running', 'waiting', 'done', 'failed', 'cancelled']),
  /** Plain words for the person, such as "Reading the page at zara.com". */
  message: z.string(),
  /** needs_page: open the page yourself and share it. A waiting job continues at `retryAt`. */
  code: z.enum(['ok', 'needs_page', 'blocked', 'robots', 'not_a_product', 'not_found', 'rate_limited', 'network', 'paused', 'cancelled', 'failed']),
  /** The page waits for the reader on the owner's computer, which may still open it. Then this same job ends with a product. */
  atHome: z.boolean(),
  url: z.string().nullable(), store: storeRef.nullable(), productId: id.nullable(), attempts: z.number().int(), retryAt: moment.nullable(), createdAt: moment, updatedAt: moment,
});
export const importInput = z.object({ url: text(2000).min(8), via: z.enum(['paste', 'share', 'bookmarklet', 'search', 'ai']).default('paste'), fresh: z.boolean().default(false) });
/** A page the person has open, sent from the share sheet, the in-app browser or the bookmarklet. */
export const pageInput = z.object({ url: text(2000).min(8), html: z.string().min(50).max(3_500_000), panels: z.array(z.string().max(400_000)).max(14).default([]), via: z.enum(['share', 'bookmarklet', 'in_app']) });

export const chartInput = z.object({
  text: z.string().max(20_000),
  options: z.object({ unit: unitSchema.optional(), kind: z.enum(['garment_flat', 'garment_loop', 'body']).optional(), size: text(20).optional(), knownSizes: z.array(text(20)).max(60).optional(), context: text(600).optional(), category: categorySchema.optional() }).default({}),
});
export const chartResult = z.object({
  questions: z.array(z.enum(['unit', 'kind', 'size'])),
  measurements: z.array(z.object({ size: z.string(), field: z.string(), label: z.string(), cm: z.number(), originalValue: z.number(), originalUnit: unitSchema, method: methodSchema, landmark: landmarkSchema, excerpt: z.string() })),
  bodyRanges: z.array(z.object({ size: z.string(), measure: z.string(), minCm: z.number(), maxCm: z.number(), original: z.string() })), leftOut: z.array(z.object({ what: z.string(), why: z.string() })),
});

// Search -----------------------------------------------------------------------
export const searchFilters = z.object({
  brand: text(60).default(''), colour: text(40).default(''), composition: text(60).default(''), hem: z.enum(['', 'straight', 'curved', 'split']).default(''), size: text(20).default(''), maxPrice: text(12).default(''), currency: text(3).default('USD'),
  inStockOnly: z.boolean().default(false), condition: z.enum(['new', 'used', 'any']).default('any'), stores: z.array(text(40)).max(100).default([]),
});
export const searchInput = z.object({ text: text(2000).min(2), filters: searchFilters.prefault({}) });
export const searchHit = z.object({
  productId: id.nullable(), url: z.string(), title: z.string(), brand: z.string(), store: storeRef.nullable(), imageUrl: z.string().nullable(), composition: z.string(), hemType: hemSchema, condition: z.enum(['new', 'used', 'unknown']),
  priceFrom: z.number().nullable(), currency: z.string(), colours: z.array(z.string()), sizesInStock: z.array(z.string()), availability: availabilitySchema, checkedAt: moment.nullable(),
  match: z.enum(['confirmed', 'possible']), notConfirmed: z.array(z.string()), verdict: verdict.nullable(), closestSize: z.string().nullable(),
  /**
   * The size to try, how likely it fits and why. `size` is for reading: it may be a waist without its length, or two sizes, `33 or 34`.
   * `text` is the answer in a sentence and `rests` what it stands on, so that no screen shows an estimate as a measurement.
   */
  fit: z.object({ size: z.string(), likelihood: z.number().min(0).max(1), basis, text: z.string(), rests: z.string(), why: z.string(), soldOut: z.boolean() }).nullable(),
});
const flag = z.enum(['true', 'false']).default('false');
/**
 * How the pieces that were found are put in order and narrowed. Nothing is searched again. Several values are joined with `|`, as they stand in `facets`.
 * `sizes` and `mySize` leave out what is sold out in those sizes. With `min` or `max`, only pieces with a price in the currency of the search are left.
 */
export const searchView = z.object({
  sort: z.enum(['best', 'fit', 'price_up', 'price_down', 'brand']).default('best'), condition: z.enum(['any', 'new', 'used']).default('any'),
  stores: text(3000).default(''), brands: text(3000).default(''), colours: text(300).default(''), sizes: text(600).default(''),
  min: z.string().regex(/^\d{0,6}$/).default(''), max: z.string().regex(/^\d{0,6}$/).default(''), inStock: flag, mySize: flag,
  /** Only pieces that likely fit. */
  likely: flag,
  /** So many pieces in `live`. */
  limit: z.string().regex(/^\d{1,3}$/).default('60'),
});
const choices = z.array(z.object({ value: z.string(), label: z.string(), /** Pieces it would show, with the other filters as they are. */ count: z.number().int() }));
export const searchFacets = z.object({
  stores: choices, brands: choices, colours: choices, sizes: choices, conditions: choices, inStock: z.number().int(), mySize: z.number().int(), likely: z.number().int(),
  price: z.object({ min: z.number().nullable(), max: z.number().nullable() }),
});
export const searchState = z.object({
  job, understood: searchFilters.extend({ category: categorySchema, fitWords: z.array(z.string()) }), saved: z.array(searchHit), live: z.array(searchHit),
  /** Links nobody could check. Never shown as results. */
  unverified: z.array(z.object({ url: z.string(), title: z.string(), reason: z.string(), store: storeRef.nullable() })),
  /** The stores' own search pages, for the person to open. */
  openAtStore: z.array(z.object({ store: storeRef, url: z.string() })), messages: z.array(z.string()),
  /** Pieces before and after narrowing. `live` holds the first of them. In any other order than `best`, saved pieces stand in `live` too, in their place. */
  found: z.number().int(), total: z.number().int(), facets: searchFacets,
});
export const capability = z.object({ status: z.enum(['verified', 'partial', 'blocked', 'unavailable', 'untested']), note: z.string(), checkedAt: z.string().nullable() });
export const store = z.object({
  id: z.string(), name: z.string(), group: z.enum(['core', 'premium', 'multibrand', 'everyday', 'resale']), home: z.string(), condition: z.enum(['new', 'used', 'mixed']), searchUrl: z.string().nullable(),
  capabilities: z.object({ discovery: capability, import: capability, sizes: capability, availability: capability, measurements: capability }),
});

// Saved, comparisons, checkout --------------------------------------------------
export const savedInput = z.object({ productId: id, size: text(20).min(1), colour: text(80).default(''), note: text(300).default('') });
export const savedItem = z.object({
  ...row, product: productSummary, size: z.string(), colour: z.string(), note: z.string(), verdict, sentence: z.string(), predictedAt: moment,
  offer: z.object({ price: z.number().nullable(), currency: z.string(), availability: availabilitySchema, checkedAt: moment.nullable(), stale: z.boolean(), url: z.string() }).nullable(),
});
export const comparisonSide = z.object({ product: productSummary, size: z.string(), analysis: sizeAnalysis });
export const comparison = z.object({
  a: comparisonSide, b: comparisonSide, owned: z.object({ garmentId: z.string(), label: z.string() }).nullable(), better: z.enum(['a', 'b', 'neither', 'unclear']), why: z.string(),
  rows: z.array(z.object({ field: z.string(), label: z.string(), aCm: z.number().nullable(), bCm: z.number().nullable(), ownedCm: z.number().nullable(), differenceCm: z.number().nullable(), comparable: z.boolean() })),
});
export const checkout = z.object({
  url: z.string(), selects: z.enum(['color_and_size', 'color', 'nothing']), colour: z.string(), size: z.string(), price: z.number().nullable(), currency: z.string(), availability: availabilitySchema, checkedAt: moment.nullable(), stale: z.boolean(), message: z.string(),
});

// Outcomes and learning ----------------------------------------------------------
export const outcome = z.object({
  id, createdAt: moment, productId: z.string(), productTitle: z.string(), size: z.string(), colour: z.string(), decision: z.enum(['ordered', 'kept', 'returned', 'tried_in_store']), happenedOn: isoDate,
  ratings: ratingsSchema, overall: z.number().nullable(), movement: z.string(), rideUp: z.number().nullable(), notes: z.string(), garmentId: id.nullable(), predictedFirst: z.boolean(), verdict: verdict.nullable(),
  review: z.array(z.object({ region: z.string(), label: z.string(), predicted: z.enum(['tight', 'fine', 'loose']), felt: z.number(), agrees: z.boolean() })),
});
export const outcomeReport = z.object({ unseen: z.number(), regionsChecked: z.number(), regionsAgreed: z.number(), byVerdict: z.array(z.object({ verdict, tees: z.number(), kept: z.number(), returned: z.number() })) });
const band = z.object({ min: z.number(), max: z.number() });
export const suggestion = z.object({ id: z.string(), field: z.string(), label: z.string(), fabric: z.enum(['low', 'medium']), before: band, after: band, reason: z.string() });
export const fitSettings = z.object({ version: z.number().int(), parent: z.number().int().nullable(), settings: settingsSchema, history: z.array(z.object({ version: z.number().int(), reason: z.string(), createdAt: moment })) });

// Chat assistants ------------------------------------------------------------------
export const aiProvider = z.object({
  id: z.enum(['anthropic', 'openai']), name: z.enum(['Claude', 'ChatGPT']),
  manual: z.object({ label: z.literal('Open chat and paste'), openUrl: z.string() }),
  automatic: z.object({ available: z.boolean(), reason: z.string(), readMore: z.string() }),
});
export const handoffInput = z.object({ provider: z.enum(['anthropic', 'openai']), productIds: z.array(id).min(1).max(6), question: text(1000).default('') });
export const handoff = z.object({ id, provider: z.enum(['anthropic', 'openai']), prompt: z.string(), openUrl: z.string(), leftOut: z.array(z.string()), createdAt: moment });
/** What a chat is asked to return. Version 1. Anything else is read as plain text and only offered as a note. */
export const aiAnswer = z.object({
  format: z.literal('forma-research'), version: z.literal(1),
  claims: z.array(z.object({
    productUrl: text(2000), field: text(40), size: text(20).nullable().default(null), value: z.union([z.number(), text(300)]), unit: z.enum(['cm', 'in']).nullable().default(null), currency: text(3).nullable().default(null), sourceUrl: text(2000), quote: text(400),
  })).max(200).default([]),
  suggestions: z.array(z.object({ url: text(2000), title: text(200), why: text(400) })).max(20).default([]), summary: text(4000).default(''),
});
export const handoffPreview = z.object({
  handoffId: id, kind: z.enum(['json', 'text']),
  items: z.array(z.object({ key: z.string(), productId: id.nullable(), label: z.string(), value: z.string(), sourceUrl: z.string(), quote: z.string(), status: z.enum(['can_add', 'unverified', 'rejected']), why: z.string() })),
  suggestions: z.array(z.object({ url: z.string(), title: z.string(), why: z.string() })), note: z.string(),
});

// The list --------------------------------------------------------------------------
const none = z.object({});
const ok = z.object({ ok: z.literal(true) });
const list = <T extends z.ZodType>(item: T) => z.object({ items: z.array(item) });
interface Endpoint { input: z.ZodType; output: z.ZodType; about: string; public?: boolean }
const e = <I extends z.ZodType, O extends z.ZodType>(input: I, output: O, about = '') => ({ input, output, about });
const open = <I extends z.ZodType, O extends z.ZodType>(input: I, output: O, about = '') => ({ input, output, about, public: true as const });

/**
 * GET and DELETE send `input` as the query string. The others send JSON. `:id` comes from the path.
 * Every POST may carry an `Idempotency-Key` header (a UUID). The same key and body again returns the first answer.
 */
export const ENDPOINTS = {
  'GET /health': open(none, z.object({ ok: z.boolean(), version: z.string(), database: z.boolean() }), 'Is the service up'),
  'POST /auth/code': open(z.object({ email: z.email() }), ok, 'Emails a sign-in code to an invited address. Answers the same for every address.'),
  'POST /auth/verify': open(z.object({ email: z.email(), code: z.string().regex(/^\d{6}$/), client: z.enum(['web', 'native']) }), z.object({ me, tokens: tokens.nullable() }), 'Web gets an http-only cookie and null tokens. Native gets tokens for the Keychain.'),
  'POST /auth/refresh': open(z.object({ refreshToken: z.string().max(4000) }), tokens, 'Native only'),
  'POST /auth/signout': e(z.object({ everywhere: z.boolean().default(false) }), ok, 'Ends this session, or all of them'),
  'GET /me': e(none, me, 'Who is signed in'),
  'GET /realtime': e(none, z.object({ url: z.string(), key: z.string(), token: z.string(), expiresAt: z.number(), topic: z.string() }), 'A short-lived pass for live updates. Keep it in memory only.'),
  'GET /preferences': e(none, preferences),
  'PATCH /preferences': e(preferencesSchema.partial().extend({ version: z.number().int().nonnegative() }), preferences),

  'GET /body': e(none, list(bodySnapshot), 'Newest first. The first one is in use.'),
  'POST /body': e(bodyInputSchema, bodySnapshot, 'Adds a dated snapshot and keeps the older ones'),
  'PATCH /body/:id': e(bodyInputSchema.partial().extend(seen), bodySnapshot),
  'DELETE /body/:id': e(none, ok),
  'GET /garments': e(none, list(garment)),
  'POST /garments': e(garmentInputSchema, garment),
  'GET /garments/:id': e(none, garment),
  'PATCH /garments/:id': e(garmentInputSchema.partial().extend(seen), garment),
  'DELETE /garments/:id': e(none, ok),
  'POST /garments/:id/wears': e(wearSchema, garment),
  'POST /garments/:id/washes': e(washSchema, garment),
  'POST /garments/:id/photos': e(z.object({ caption: text(200).default('') }), garment, 'multipart/form-data with `file` (JPEG, PNG or WebP, up to 4 MB) and `caption`. Location data is removed.'),
  'DELETE /photos/:id': e(none, ok),

  'POST /imports': e(importInput, job, 'Queues one page. Sharing the same link twice returns the same job.'),
  'POST /imports/page': e(pageInput, job, 'Reads a page the person already has open. Nothing is fetched.'),
  'GET /jobs': e(z.object({ active: z.enum(['true', 'false']).optional() }), list(job)),
  'GET /jobs/:id': e(none, job),
  'POST /jobs/:id/cancel': e(none, job),
  'POST /jobs/:id/retry': e(none, job),

  'GET /products': e(none, list(productSummary)),
  'POST /products': e(productInputSchema, product, 'A product typed in by hand'),
  'GET /products/:id': e(z.object({ tee: z.string().optional() }), product, '`tee` picks the owned garment to compare with'),
  'PATCH /products/:id': e(productInputSchema.omit({ url: true, price: true, colour: true }).partial().extend({ chooseMeasurementId: z.string().optional(), ...seen }), product, 'A correction stays yours when the page is read again'),
  'DELETE /products/:id': e(none, ok),
  'PUT /products/:id/measurements': e(z.object({ rows: measurementRowsSchema }), product, 'A null value removes your own number'),
  'PUT /products/:id/body-ranges': e(z.object({ rows: chartResult.shape.bodyRanges }), product),
  'POST /products/:id/refresh': e(none, job, 'Reads the page again for price and stock'),
  'POST /products/:id/checkout': e(z.object({ colour: text(80).default(''), size: text(20).default('') }), checkout, 'The checked shop address to open in the system browser. Forma never orders.'),
  'POST /charts/read': e(chartInput, chartResult, 'Reads a pasted size chart. Saves nothing.'),

  'POST /search': e(searchInput, searchState, 'Answers at once with what is known: saved pieces and the stores’ lists. While the job runs, GET /search/:id may have more.'),
  'GET /search/:id': e(searchView, searchState, 'Sorts and narrows all that was found, not only the pieces that were sent before'),
  'GET /searches': e(none, list(z.object({ id, text: z.string(), createdAt: moment }))),
  'DELETE /searches': e(none, ok, 'Forgets the search history'),
  'GET /stores': e(none, z.object({ items: z.array(store), totals: z.record(z.string(), z.number()) }), 'What each store allows, with dates'),

  'GET /saved': e(none, list(savedItem)),
  'POST /saved': e(savedInput, savedItem, 'Saving the same color and size twice returns the first one'),
  'PATCH /saved/:id': e(z.object({ note: text(300).optional(), size: text(20).optional(), colour: text(80).optional(), ...seen }), savedItem),
  'DELETE /saved/:id': e(none, ok),
  'GET /compare': e(z.object({ a: id, sizeA: z.string(), b: id, sizeB: z.string(), tee: z.string().optional() }), comparison),

  'GET /outcomes': e(none, z.object({ items: z.array(outcome), report: outcomeReport })),
  'POST /outcomes': e(outcomeSchema, outcome),
  'DELETE /outcomes/:id': e(none, ok),
  'POST /outcomes/:id/wardrobe': e(none, garment, 'Adds a tee you kept to the wardrobe'),
  'GET /fit': e(none, z.object({ current: fitSettings, suggestions: z.array(suggestion) }), 'Trial ranges, weights, history and suggested changes'),
  'PUT /fit': e(z.object({ settings: settingsSchema, reason: text(200).default(''), ...seen }), fitSettings),
  'POST /fit/undo': e(none, fitSettings),
  'POST /fit/suggestions/:id': e(z.object({ decision: z.enum(['accepted', 'dismissed']) }), z.object({ current: fitSettings, suggestions: z.array(suggestion) })),

  'GET /ai': e(none, list(aiProvider)),
  'POST /ai/handoffs': e(handoffInput, handoff, 'Writes a request to paste into the chat. No measurements, photos or account details.'),
  'POST /ai/handoffs/:id/answer': e(z.object({ text: z.string().min(1).max(60_000) }), handoffPreview, 'Checks a pasted answer. Saves nothing.'),
  'POST /ai/handoffs/:id/accept': e(z.object({ keys: z.array(text(80)).max(200) }), z.object({ added: z.number() }), 'Adds the chosen items, marked as unverified'),

  'GET /export': e(none, z.object({ format: z.literal('forma-export'), version: z.literal(1) }).loose(), 'Everything, as one file'),
  'POST /import': e(z.object({ mode: z.enum(['merge', 'replace']), dryRun: z.boolean(), file: z.unknown() }), z.object({ dryRun: z.boolean(), counts: z.record(z.string(), z.object({ found: z.number(), added: z.number(), skipped: z.number() })), problems: z.array(z.string()) }), 'Restores a Forma or FrankieFit export'),
  'DELETE /account': e(z.object({ confirm: z.literal('delete everything') }), ok, 'Removes every row, photo and session'),
} as const satisfies Record<string, Endpoint>;

export type EndpointName = keyof typeof ENDPOINTS;
export type Input<N extends EndpointName> = z.input<(typeof ENDPOINTS)[N]['input']>;
export type Output<N extends EndpointName> = z.output<(typeof ENDPOINTS)[N]['output']>;
export type ErrorBody = z.infer<typeof errorBody>;
export type Product = z.infer<typeof product>;
export type ProductSummary = z.infer<typeof productSummary>;
export type Analysis = z.infer<typeof analysis>;
export type SizeAnalysis = z.infer<typeof sizeAnalysis>;
export type FieldView = z.infer<typeof fieldView>;
export type Garment = z.infer<typeof garment>;
export type Job = z.infer<typeof job>;
export type SavedItem = z.infer<typeof savedItem>;
export type SearchState = z.infer<typeof searchState>;
export type SearchHit = z.infer<typeof searchHit>;
export type Store = z.infer<typeof store>;
export type Comparison = z.infer<typeof comparison>;
export type Outcome = z.infer<typeof outcome>;
export const CATEGORIES_IN_V1 = CATEGORY_IDS;
