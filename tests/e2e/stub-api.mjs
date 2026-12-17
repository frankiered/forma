// A stand-in for the Forma API, for design work and screen tests. Invented data, held in memory, one world per email address.
// Run: node tests/e2e/stub-api.mjs   then   FORMA_API_STUB=http://127.0.0.1:4610 npx next dev -p 3210
// Any address signs in with 123456. One that starts with "empty" gets an empty account, and "untidy" gets pieces as messy as real shops publish them.
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import { GOOD_ANSWER } from './stub/answer.mjs';
import { analyse, compare, fieldsOf, fitOf, labelOf, VERDICT } from './stub/analysis.mjs';
import { LONG_NOTE, UNTIDY } from './stub/untidy.mjs';
import { CATALOG, PROVIDERS, SHOPS, STORES, SUGGESTION, ago, garmentMeasure, makeBody, makeFit, makeGarments, makePhoto, makePreferences, makeProduct, measurement, ref, row } from './stub/data.mjs';

const LIVE = ['queued', 'running', 'waiting'];
const now = () => new Date().toISOString();

class Refusal extends Error {
  constructor(status, code, message, extra = {}) {
    super(message);
    Object.assign(this, { status, body: { error: { code, message, ...extra } } });
  }
}
const missing = () => new Refusal(404, 'not_found', 'That is not here any more.');
const invalid = (message) => new Refusal(400, 'invalid', message);

function makeWorld(email) {
  const empty = email.startsWith('empty');
  const untidy = email.startsWith('untidy');
  const keys = empty ? [] : [...(untidy ? Object.keys(UNTIDY) : []), ...Object.keys(CATALOG).filter((k) => !['pima-tee', 'boxy-tee'].includes(k))];
  const w = {
    me: { id: randomUUID(), email, role: 'owner', empty }, preferences: makePreferences(), body: empty ? [] : makeBody(), garments: empty ? [] : makeGarments(), products: keys.map((k, i) => makeProduct(k, 3 + i * 5)),
    saved: [], outcomes: [], fit: makeFit(empty), fits: [], suggestions: empty ? [] : [SUGGESTION()], jobs: new Map(), searches: new Map(), history: [], handoffs: new Map(), answers: new Map(),
  };
  const save = (key, size, colour, note = '') => {
    const p = w.products.find((x) => x.key === key);
    if (p) w.saved.push({ ...row(w.saved.length * 20), productId: p.id, size, colour, note });
  };
  if (untidy) {
    save('everything', 'M Regular', w.products[0].colours[2], LONG_NOTE);
    save('everything', 'XXXL', w.products[0].colours[5]);
    save('broken', '2', 'White');
    Object.assign(w.garments[0], { name: 'Heavyweight organic cotton crew with a contrast neck tape, bought on the trip', brand: UNTIDY.broken.brand, labelSize: '4XL Big and Tall', notes: LONG_NOTE, colour: UNTIDY.everything.colours[4] });
    w.garments[0].wears = Array.from({ length: 40 }, (_, i) => ({ ...w.garments[0].wears[0], id: randomUUID(), notes: i % 3 ? '' : LONG_NOTE }));
    w.garments[1].photos = [];
  }
  save('heavy-jersey-tee', 'M', 'Navy', 'For the trip in May');
  save('slub-pocket-tee', 'M', 'Ecru');
  save('stretch-jersey-tee', 'M', 'Black', 'Wait for a better price');
  save('washed-overshirt', 'M', 'Pale blue');
  save('camel-rib-sweater', 'M', 'Camel');
  save('curved-hem-tee', 'M', 'Grey');
  const by = (key) => w.products.find((p) => p.key === key);
  if (!empty) {
    const entry = (key, decision, happenedOn, rest) => ({
      id: randomUUID(), createdAt: `${happenedOn}T12:00:00.000Z`, productId: by(key).id, productTitle: by(key).title, size: 'M', colour: by(key).colours[0], decision, happenedOn, ratings: {}, overall: null, movement: '', rideUp: null, notes: '', garmentId: null, predictedFirst: true, verdict: 'try_first', review: [], ...rest,
    });
    w.outcomes = [
      entry('slub-pocket-tee', 'ordered', '2026-05-28', { verdict: 'strong' }),
      entry('stretch-jersey-tee', 'kept', '2026-05-12', { overall: 8, ratings: { chest: -1, bodyLength: 0 }, rideUp: 0, movement: 'Reached for a shelf, nothing lifted', review: [{ region: 'chest', label: 'Chest', predicted: 'tight', felt: -1, agrees: true }, { region: 'bodyLength', label: 'Body length', predicted: 'fine', felt: 0, agrees: true }] }),
      entry('stretch-jersey-tee', 'ordered', '2026-05-03', {}),
      entry('garment-dyed-tee', 'returned', '2026-04-20', { size: 'S', overall: 4, verdict: 'skip', ratings: { waist: 3, hemWidth: 2, shoulders: 1 }, rideUp: 0, notes: 'Too much cloth at the sides.', review: [{ region: 'waist', label: 'Midsection', predicted: 'loose', felt: 3, agrees: true }, { region: 'shoulders', label: 'Shoulders', predicted: 'fine', felt: 1, agrees: false }] }),
      entry('garment-dyed-tee', 'ordered', '2026-04-11', { size: 'S', verdict: 'skip' }),
    ];
  }
  return w;
}

// What the API shows ------------------------------------------------------------------
const wordsFor = (p) => (p.corrected ? undefined : (CATALOG[p.key] ?? UNTIDY[p.key])?.words);
function viewProduct(w, p, tee) {
  const { key: _k, bodyRanges: _b, corrected: _c, ...shown } = p;
  return { ...shown, measurable: fieldsOf(p.category), analysis: analyse(p, w.fit.settings, w.garments, tee, wordsFor(p)) };
}
const SUMMARY = ['id', 'version', 'createdAt', 'updatedAt', 'title', 'brand', 'store', 'url', 'category', 'condition', 'seller', 'imageUrl', 'priceFrom', 'priceTo', 'currency', 'availability', 'checkedAt', 'stale'];
/** The answer for the size it is about. */
const about = (a) => { const size = a.sizes.find((x) => x.size === a.closestSize); return { likelihood: size?.likelihood ?? null, basis: size?.basis ?? null }; };
function summary(w, p) {
  const a = analyse(p, w.fit.settings, w.garments, undefined, wordsFor(p));
  return { ...Object.fromEntries(SUMMARY.map((k) => [k, p[k]])), verdict: a.verdict, ...about(a), closestSize: a.closestSize, headline: a.headline };
}
function viewSaved(w, s) {
  const p = find(w.products, s.productId);
  const a = analyse(p, w.fit.settings, w.garments, undefined, wordsFor(p));
  const size = a.sizes.find((x) => x.size === s.size);
  const offer = p.variants.find((v) => v.size === s.size && (!s.colour || v.colour === s.colour));
  return {
    id: s.id, version: s.version, createdAt: s.createdAt, updatedAt: s.updatedAt, product: summary(w, p), size: s.size, colour: s.colour, note: s.note, verdict: size?.verdict ?? 'insufficient', predictedAt: s.createdAt,
    sentence: s.size === a.closestSize || !a.closestSize ? a.sentence : `${size?.summary ?? ''} ${size?.compromise ?? ''}`.trim(),
    offer: offer ? { price: offer.price, currency: offer.currency, availability: offer.availability, checkedAt: p.checkedAt, stale: p.stale, url: offer.url } : null,
  };
}
function find(list, id) {
  const item = list.find((x) => x.id === id);
  if (!item) throw missing();
  return item;
}
function sameVersion(item, version, current) {
  if (item.version !== version) throw new Refusal(409, 'conflict', 'This changed somewhere else while you were editing.', { current });
}
const touch = (item, change = {}) => Object.assign(item, change, { version: item.version + 1, updatedAt: now() });
const settleVersion = (list, rows) => { for (const p of list) p.inUse = rows.includes(p); };

// Jobs ------------------------------------------------------------------------------------
const cleanUrl = (text) => {
  try {
    const u = new URL(/^https?:/i.test(text) ? text : `https://${text}`);
    return `${u.origin}${u.pathname.replace(/\/$/, '')}`;
  } catch {
    throw invalid('That is not a web address. Copy the whole link from the shop.');
  }
};
const shopOf = (url) => Object.keys(SHOPS).find((k) => new URL(url).hostname.endsWith(SHOPS[k].host) || SHOPS[k].host.startsWith(new URL(url).searchParams.get('shop') ?? '-')) ?? null;

function makeJob(w, kind, url, plan) {
  const job = { id: randomUUID(), kind, url, store: url ? ref(shopOf(url)) : null, attempts: 1, createdAt: now(), updatedAt: now(), started: Date.now(), plan, productId: null, ended: null, retryAt: null };
  w.jobs.set(job.id, job);
  return job;
}
const name = (job) => job.store?.name ?? (job.url ? new URL(job.url).hostname : 'the shops');
/** A job is a clock: asking for it moves it along. */
function viewJob(w, job, speed) {
  const age = (Date.now() - job.started) * speed;
  const { running = 500, ends = 2200, code = 'ok', message, finish } = job.plan;
  if (!job.ended && age >= ends) {
    job.ended = { status: code === 'ok' ? 'done' : 'failed', code, message: message ?? (job.kind === 'search' ? 'Finished reading the shops.' : 'Read and saved.') };
    if (code === 'ok') job.productId = finish?.() ?? null;
    job.updatedAt = now();
  }
  const live = age < running ? { status: 'queued', message: 'Waiting to start' } : { status: 'running', message: job.kind === 'search' ? 'Reading pages at the shops' : `Reading the page at ${name(job)}` };
  if (job.plan.waits && !job.ended) Object.assign(live, { status: 'waiting', code: 'rate_limited', message: `${name(job)} asked for a pause. Forma will try again by itself.`, retryAt: new Date(job.started + ends / speed).toISOString() });
  const { id, kind, url, store, attempts, createdAt, updatedAt, productId } = job;
  return { id, kind, url, store, attempts, createdAt, updatedAt, productId, code: 'ok', atHome: false, retryAt: null, ...live, ...job.ended };
}
const keepProduct = (w, key) => {
  const there = w.products.find((p) => p.key === key);
  if (there) return there.id;
  w.products.unshift(makeProduct(key, 0));
  return w.products[0].id;
};
function planImport(w, url) {
  const slug = new URL(url).pathname.split('/').at(-1);
  if (shopOf(url) === 'chiusa') return { ends: 900, code: 'needs_page', message: 'Officina Chiusa only opens for real browsers.' };
  if (slug.includes('journal')) return { ends: 1200, code: 'not_a_product', message: 'That page is not a single product.' };
  if (slug.includes('gone')) return { ends: 1200, code: 'not_found', message: 'The shop says this page no longer exists.' };
  if (slug.includes('robots')) return { ends: 900, code: 'robots', message: 'The shop asks software not to read this page, so Forma did not.' };
  if (slug.includes('broken')) return { ends: 1200, code: 'network', message: 'The shop did not answer.' };
  const key = CATALOG[slug] ? slug : 'pima-tee';
  return { ends: slug.includes('slow') ? 60_000 : 2200, waits: slug.includes('busy'), finish: () => keepProduct(w, key) };
}

// Search ------------------------------------------------------------------------------------
const hit = (w, key, match, notConfirmed = []) => {
  const c = CATALOG[key] ?? UNTIDY[key];
  const p = w.products.find((x) => x.key === key);
  const url = `https://${SHOPS[c.shop].host}/${key}`;
  const a = p && summary(w, p);
  return {
    productId: p?.id ?? null, url, title: c.title, brand: c.brand, store: ref(c.shop), imageUrl: `/api/v1/pictures/${c.pictures[0]}.webp`, composition: c.composition, hemType: c.hemType, condition: c.condition ?? 'new', priceFrom: c.price, currency: c.currency ?? 'USD', colours: c.colours,
    sizesInStock: c.sizes.filter((s) => !c.sold.includes(s)), availability: 'in_stock', checkedAt: p?.checkedAt ?? now(), match, notConfirmed, verdict: a?.verdict ?? null, closestSize: a?.closestSize ?? null, fit: a ? fitOf(a.verdict, a.likelihood, a.basis, a.closestSize, c.sold.includes(a.closestSize)) : fitOf('try_first', 0.55, 'size_chart', c.sizes.includes('M') ? 'M' : c.sizes[0]),
  };
};
const tally = (hits, of) => {
  const seen = new Map();
  for (const h of hits) for (const [value, label] of of(h)) seen.set(value, { value, label, count: (seen.get(value)?.count ?? 0) + 1 });
  return [...seen.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
};
/** A short form of what the server does with the wanted order and the choices. Its own tests hold it to more than this. */
function narrowed({ saved, live, ...rest }, view) {
  const v = { sort: 'best', condition: 'any', stores: '', brands: '', colours: '', sizes: '', min: '', max: '', inStock: 'false', mySize: 'false', likely: 'false', limit: '60', ...view };
  const all = [...saved, ...live.filter((h) => !saved.some((m) => m.url === h.url))];
  const on = (text, values) => !text || values.some((x) => text.toLowerCase().split('|').includes(x.toLowerCase()));
  const mine = (h) => h.sizesInStock.includes(h.fit?.size ?? h.closestSize);
  const likely = (h) => h.verdict === 'strong' || (h.verdict !== 'skip' && (h.fit?.likelihood ?? 0) >= 0.6);
  const left = all.filter((h) => (v.condition === 'any' || h.condition === v.condition) && on(v.stores, [h.store?.id ?? '']) && on(v.brands, [h.brand]) && on(v.colours, h.colours) && on(v.sizes, h.sizesInStock)
    && (!v.min || h.priceFrom >= Number(v.min)) && (!v.max || (h.priceFrom !== null && h.priceFrom <= Number(v.max))) && (v.inStock === 'false' || h.availability === 'in_stock') && (v.mySize === 'false' || mine(h)) && (v.likely === 'false' || likely(h)));
  const way = { fit: (a, b) => (b.fit?.likelihood ?? 0) - (a.fit?.likelihood ?? 0), price_up: (a, b) => (a.priceFrom ?? 1e9) - (b.priceFrom ?? 1e9), price_down: (a, b) => (b.priceFrom ?? -1) - (a.priceFrom ?? -1), brand: (a, b) => a.brand.localeCompare(b.brand) }[v.sort];
  if (way) left.sort(way);
  const shown = left.slice(0, Number(v.limit));
  const prices = all.flatMap((h) => (h.priceFrom === null ? [] : [h.priceFrom]));
  return {
    ...rest, saved: shown.filter((h) => saved.includes(h)), live: way ? shown : shown.filter((h) => !saved.includes(h)), found: all.length, total: left.length,
    facets: {
      stores: tally(all, (h) => (h.store ? [[h.store.id, h.store.name]] : [])), brands: tally(all, (h) => [[h.brand.toLowerCase(), h.brand]]), colours: tally(all, (h) => h.colours.map((c) => [c.toLowerCase(), c])), sizes: tally(all, (h) => h.sizesInStock.map((x) => [x, x])),
      conditions: tally(all, (h) => [[h.condition, h.condition === 'used' ? 'Used' : 'New']]), inStock: all.filter((h) => h.availability === 'in_stock').length, mySize: all.filter(mine).length, likely: all.filter(likely).length, price: { min: prices.length ? Math.min(...prices) : null, max: prices.length ? Math.max(...prices) : null },
    },
  };
}
function viewSearch(w, s, speed, view) { return narrowed(wholeSearch(w, s, speed), view); }
function wholeSearch(w, s, speed) {
  const age = ((Date.now() - s.job.started) * speed) / s.pace;
  const job = viewJob(w, s.job, speed);
  const nothing = /nothing/i.test(s.text);
  const wanted = s.filters.condition;
  const fits = (h) => wanted === 'any' || h.condition === wanted;
  const tees = !/trouser|jean|sweater|polo/i.test(s.text);
  const RANK = ['slub-pocket-tee', 'pima-tee', 'stretch-jersey-tee', 'garment-dyed-tee', 'curved-hem-tee'];
  const live = nothing || !tees ? [] : [[900, 'pima-tee', 'confirmed'], [1700, 'slub-pocket-tee', 'confirmed'], [2300, 'garment-dyed-tee', 'possible', ['hem']], [2900, 'curved-hem-tee', 'possible', ['fabric', 'size']], [3300, 'stretch-jersey-tee', 'possible', ['fabric']]]
    .filter(([at]) => age >= at && (!s.job.ended || s.job.ended.status !== 'cancelled' || at < s.stopped)).sort((a, b) => RANK.indexOf(a[1]) - RANK.indexOf(b[1])).map(([, key, match, not]) => hit(w, key, match, not)).filter(fits);
  const untidy = w.me.email.startsWith('untidy') ? [hit(w, 'everything', 'confirmed'), hit(w, 'broken', 'possible', ['fabric', 'size', 'hem', 'color', 'price'])] : [];
  const mine = tees ? 'heavy-jersey-tee' : 'pleated-trousers';
  const saved = nothing || w.me.empty ? [] : [hit(w, mine, 'confirmed'), ...(tees ? untidy : [])].filter(fits);
  const settled = !LIVE.includes(job.status);
  if (job.status === 'running') job.message = `Looked at ${Math.min(11, Math.floor(age / 300))} of 12 stores`;
  // The stores' lists of everything else are known already, so the whole answer is there at once.
  if (!tees) {
    const pair = (title, over) => ({ ...hit(w, 'pleated-trousers', 'confirmed'), productId: null, url: `https://${SHOPS.finta.host}/${title.toLowerCase().replaceAll(' ', '-')}`, title, verdict: null, closestSize: null, fit: null, checkedAt: new Date(Date.now() - 5 * 3_600_000).toISOString(), ...over });
    const found = nothing ? [] : [pair('Cotton drill trousers', { closestSize: '48', verdict: 'try_first', fit: fitOf('try_first', 0.72, 'size_chart', '48') }), pair('Linen drawstring trousers', { verdict: 'try_first', fit: fitOf('try_first', 0.48, 'size_chart', '50', true), sizesInStock: ['46', '48'] }), pair('Wool flannel trousers', { verdict: 'try_first', fit: fitOf('try_first', 0.3, 'label', 'M'), sizesInStock: ['S', 'M', 'L'] }), pair('Corduroy trousers', { verdict: 'try_first', fit: fitOf('try_first', 0.64, 'size_chart', '48'), sizesInStock: [], availability: 'in_stock' }), pair('Pleated evening trousers', { sizesInStock: [], availability: 'out_of_stock' }), ...(/every/i.test(s.text) ? Array.from({ length: 140 }, (_, i) => pair(`Trousers number ${i + 1}`, { priceFrom: 40 + i, condition: i % 4 ? 'new' : 'used', store: ref(i % 3 ? 'finta' : 'secondo') })) : [])];
    const ended = { ...job, status: 'done', message: 'Search finished', code: 'ok' };
    return { job: ended, understood: { ...s.filters, category: 'trousers', fitWords: [] }, saved, live: found.filter(fits), unverified: [], openAtStore: Object.keys(SHOPS).map((k) => ({ store: ref(k), url: `https://${SHOPS[k].host}/search?q=${encodeURIComponent(s.text)}` })), messages: ['No piece mentions pleated, so these are the nearest there are.'] };
  }
  return {
    job, understood: { ...s.filters, colour: s.filters.colour || (/navy/i.test(s.text) ? 'navy' : ''), category: 'tshirt', fitWords: [] }, saved, live,
    unverified: settled && !nothing ? [{ url: 'https://officina-chiusa.example/boxy-tee', title: 'Boxy cotton tee', reason: 'Officina Chiusa only opens for real browsers.', store: ref('chiusa') }, { url: 'https://mercato-secondo.example/lot-214', title: 'Navy tee, size M', reason: 'The page did not answer in time.', store: ref('secondo') }] : [],
    openAtStore: Object.keys(SHOPS).map((k) => ({ store: ref(k), url: `https://${SHOPS[k].host}/search?q=${encodeURIComponent(s.text)}` })), messages: settled && !nothing ? ['Two shops were not searched, because they do not allow it.'] : [],
  };
}

// Charts and pasted answers ----------------------------------------------------------------
function readChart({ text, options = {} }) {
  const none = { questions: [], measurements: [], bodyRanges: [], leftOut: [] };
  const rows = text.split(/\r?\n/).map((l) => l.split(/\t|\s{2,}|,|\|/).map((c) => c.trim())).filter((r) => r.length > 1);
  const head = rows.find((r) => /size/i.test(r[0]));
  if (!head) return { ...none, leftOut: rows.length ? [{ what: rows[0].join(' '), why: 'No row with size names was found.' }] : [] };
  const unit = options.unit ?? (/\bcm\b/i.test(text) ? 'cm' : /\bin(ch(es)?)?\b|"/i.test(text) ? 'in' : null);
  const loop = options.kind === 'garment_loop';
  const big = rows.some((r) => /chest/i.test(r[0]) && Number(r[1]) > (unit === 'in' ? 30 : 75));
  const questions = [...(unit ? [] : ['unit']), ...(unit && big && !options.kind ? ['kind'] : [])];
  if (questions.length) return { ...none, questions };
  const FIELD = [[/chest|pit/i, 'chest'], [/midsection|waist/i, 'waist'], [/hem|bottom/i, 'hem'], [/shoulder/i, 'shoulder'], [/sleeve/i, 'sleeveLength'], [/length/i, 'frontLength']];
  const out = { ...none, measurements: [], leftOut: [], bodyRanges: [] };
  for (const r of rows.filter((x) => x !== head)) {
    const field = FIELD.find(([re]) => re.test(r[0]))?.[1];
    if (!field) { out.leftOut.push({ what: r[0], why: 'Forma does not use this measurement.' }); continue; }
    head.slice(1).forEach((size, i) => {
      const value = Number(r[i + 1]?.replace(',', '.'));
      if (!value) return;
      if (options.kind === 'body') return out.bodyRanges.push({ size, measure: field === 'waist' ? 'waist' : 'chest', minCm: unit === 'in' ? value * 2.54 : value, maxCm: (unit === 'in' ? value * 2.54 : value) + 3, original: `${value} ${unit}` });
      const cm = (unit === 'in' ? value * 2.54 : value) / (loop ? 2 : 1);
      return out.measurements.push({ size, field, label: labelOf(field), cm: Math.round(cm * 100) / 100, originalValue: value, originalUnit: unit, method: loop ? 'circumference_halved' : 'unstated', landmark: 'unknown', excerpt: `${r[0]}, ${size}: ${value}` });
    });
  }
  return out;
}

function readAnswer(w, handoff, text) {
  const body = /```(?:json)?\s*([\s\S]*?)```/.exec(text)?.[1] ?? text;
  let data = null;
  try { data = JSON.parse(body); } catch { /* read as plain text below */ }
  if (data?.format !== 'forma-research' || !Array.isArray(data.claims)) {
    return { handoffId: handoff.id, kind: 'text', items: [{ key: 'note', productId: handoff.productIds[0], label: 'Keep the answer as a note', value: text.trim().slice(0, 240), sourceUrl: '', quote: '', status: 'unverified', why: 'It has no sources that Forma can check.' }], suggestions: [], note: 'This answer is not in the format Forma asked for, so no facts could be taken from it. You can ask the chat to send the JSON block again.' };
  }
  const items = data.claims.map((c, i) => {
    const p = w.products.find((x) => x.url === c.productUrl);
    const impossible = typeof c.value === 'number' && (c.value > 200 || c.value < 3);
    const own = c.sourceUrl.startsWith(p?.url ?? '-');
    return { key: `claim-${i}`, productId: p?.id ?? null, label: `${labelOf(c.field) === c.field ? c.field[0].toUpperCase() + c.field.slice(1) : labelOf(c.field)}${c.size ? `, size ${c.size}` : ''}`, value: `${c.value}${c.unit ? ` ${c.unit}` : ''}`, sourceUrl: c.sourceUrl, quote: c.quote, status: !p || impossible ? 'rejected' : own ? 'can_add' : 'unverified', why: impossible ? 'No tee is that wide. This looks like millimeters.' : own ? 'Quoted from the shop’s own page.' : 'Comes from a forum, not from the shop.' };
  });
  return { handoffId: handoff.id, kind: 'json', items, suggestions: data.suggestions ?? [], note: data.summary ?? '' };
}

// The calls ------------------------------------------------------------------------------------
function handle({ w, name: call, id, body, query, speed, base, host }) {
  const job = (j) => viewJob(w, j, speed);
  const product = (p, tee) => viewProduct(w, p, tee);
  const list = (items) => ({ items });
  const ok = { ok: true };
  const remove = (key) => { find(w[key], id); w[key] = w[key].filter((x) => x.id !== id); return ok; };
  const search = (s, view) => viewSearch(w, s, speed, view);
  const fit = () => ({ current: w.fit, suggestions: w.suggestions });
  const calls = {
    'GET /me': () => w.me,
    'GET /realtime': () => ({ url: base.replace('http:', 'https:'), key: 'stub', token: 'stub', expiresAt: Math.floor(Date.now() / 1000) + 600, topic: `owner:${w.me.id}` }),
    'GET /preferences': () => w.preferences,
    'PATCH /preferences': () => { const { version, ...change } = body; sameVersion(w.preferences, version, w.preferences); return Object.assign(w.preferences, change, { version: version + 1 }); },

    'GET /body': () => list(w.body),
    'POST /body': () => { const b = { ...row(), ...body }; w.body.unshift(b); return b; },
    'PATCH /body/:id': () => { const b = find(w.body, id); const { version, ...change } = body; sameVersion(b, version, b); return touch(b, change); },
    'DELETE /body/:id': () => remove('body'),
    'GET /garments': () => list(w.garments),
    'GET /garments/:id': () => find(w.garments, id),
    'POST /garments': () => { const g = garment(body); w.garments.unshift(g); return g; },
    'PATCH /garments/:id': () => {
      const g = find(w.garments, id);
      const { version, measurements, ...change } = body;
      sameVersion(g, version, g);
      if (measurements) change.measurements = Object.entries(measurements).map(([field, m]) => garmentMeasure(field, m, m.washState));
      if (change.feedback) change.currentFeedback = { ...change.feedback };
      return touch(g, change);
    },
    'DELETE /garments/:id': () => remove('garments'),
    'POST /garments/:id/wears': () => { const g = find(w.garments, id); g.wears.unshift({ id: randomUUID(), createdAt: now(), ...body }); return touch(g, { currentFeedback: { ...g.currentFeedback, ...body.ratings } }); },
    'POST /garments/:id/washes': () => { const g = find(w.garments, id); g.washes.unshift({ id: randomUUID(), createdAt: now(), ...body }); return touch(g); },
    'POST /garments/:id/photos': () => { const g = find(w.garments, id); g.photos.push(makePhoto('grey-tee', /name="caption"\r\n\r\n([^\r]*)/.exec(body)?.[1] ?? '')); return touch(g); },
    'DELETE /photos/:id': () => { for (const g of w.garments) g.photos = g.photos.filter((p) => p.id !== id); return ok; },

    'POST /imports': () => {
      const url = cleanUrl(body.url);
      const before = [...w.jobs.values()].find((j) => j.kind === 'import' && j.url === url && !body.fresh && (!j.ended || j.ended.code === 'ok'));
      return job(before ?? makeJob(w, 'import', url, planImport(w, url)));
    },
    'POST /imports/page': () => { const url = cleanUrl(body.url); const key = CATALOG[new URL(url).pathname.split('/').at(-1)] ? new URL(url).pathname.split('/').at(-1) : 'boxy-tee'; return job(makeJob(w, 'import', url, { ends: 1500, finish: () => keepProduct(w, key) })); },
    'GET /jobs': () => list([...w.jobs.values()].map(job).filter((j) => query.active !== 'true' || LIVE.includes(j.status)).reverse()),
    'GET /jobs/:id': () => { if (!w.jobs.has(id)) throw missing(); return job(w.jobs.get(id)); },
    'POST /jobs/:id/cancel': () => {
      const j = w.jobs.get(id);
      if (!j) throw missing();
      job(j);
      const s = w.searches.get(id);
      if (s && !j.ended) s.stopped = (Date.now() - j.started) * speed;
      j.ended ??= { status: 'cancelled', code: 'cancelled', message: 'Stopped. Nothing was saved.' };
      return job(j);
    },
    'POST /jobs/:id/retry': () => { const j = w.jobs.get(id); if (!j) throw missing(); Object.assign(j, { started: Date.now(), ended: null, attempts: j.attempts + 1 }); return job(j); },

    'GET /products': () => list(w.products.map((p) => summary(w, p))),
    'GET /products/:id': () => product(find(w.products, id), query.tee),
    'POST /products': () => {
      const p = { ...makeProduct('curved-hem-tee', 0), ...Object.fromEntries(Object.entries({ brand: '', composition: '', stretch: 'unknown', hemType: 'unknown', cut: 'standard', category: 'tshirt', notes: '', currency: 'USD', ...body }).filter(([k]) => !['colour', 'price'].includes(k))) };
      Object.assign(p, { key: 'typed', url: body.url ?? null, store: null, condition: 'unknown', seller: null, imageUrl: null, images: [], colours: body.colour ? [body.colour] : [], sizes: [], variants: [], measurements: [], evidence: [], priceFrom: body.price ?? null, priceTo: body.price ?? null, availability: 'unknown', checkedAt: null, stale: false, fitText: '' });
      w.products.unshift(p);
      return product(p);
    },
    'PATCH /products/:id': () => {
      const p = find(w.products, id);
      const { version, chooseMeasurementId, ...change } = body;
      sameVersion(p, version, product(p));
      const chosen = p.measurements.find((m) => m.id === chooseMeasurementId);
      if (chosen) {
        for (const m of p.measurements.filter((x) => x.size === chosen.size && x.field === chosen.field)) Object.assign(m, { chosen: m === chosen, inUse: m === chosen });
        for (const d of p.disagreements) if (d.optionIds.includes(chosen.id)) d.settled = true;
      }
      return product(touch(p, { ...change, corrected: true }));
    },
    'DELETE /products/:id': () => { const done = remove('products'); w.saved = w.saved.filter((s) => s.productId !== id); return done; },
    'PUT /products/:id/measurements': () => {
      const p = find(w.products, id);
      for (const r of body.rows) {
        p.measurements = p.measurements.filter((m) => !(m.size === r.size && m.field === r.field && m.origin !== 'import'));
        const same = p.measurements.filter((m) => m.size === r.size && m.field === r.field);
        if (r.value === null) { settleVersion(same, same.slice(0, 1)); continue; }
        settleVersion(same, []);
        const cm = (r.unit === 'in' ? r.value * 2.54 : r.value) / (r.loop ? 2 : 1);
        p.measurements.push(measurement({ size: r.size, field: r.field, cm: Math.round(cm * 100) / 100, originalValue: r.value, originalUnit: r.unit }, { origin: r.origin ?? 'manual', reliability: r.reliability ?? 'manual', method: r.method ?? 'unstated', landmark: r.landmark ?? 'unknown', excerpt: r.excerpt ?? '', fetchedAt: now() }));
        if (!p.sizes.includes(r.size)) p.sizes.push(r.size);
      }
      return product(touch(p, { corrected: true }));
    },
    'PUT /products/:id/body-ranges': () => product(touch(find(w.products, id), { bodyRanges: body.rows })),
    'POST /products/:id/refresh': () => { const p = find(w.products, id); return job(makeJob(w, 'refresh', p.url, { ends: 1600, finish: () => { touch(p, { checkedAt: now(), stale: false }); for (const v of p.variants) v.checkedAt = now(); return p.id; } })); },
    'POST /products/:id/checkout': () => {
      const p = find(w.products, id);
      const v = p.variants.find((x) => (!body.size || x.size === body.size) && (!body.colour || x.colour === body.colour));
      const selects = p.store?.id === 'prova' ? 'color_and_size' : p.store?.id === 'finta' ? 'color' : 'nothing';
      const price = v?.price ?? p.priceFrom;
      return { url: `${base}/shop/${p.key}?color=${encodeURIComponent(body.colour ?? '')}&size=${encodeURIComponent(body.size ?? '')}`, selects, colour: body.colour ?? '', size: body.size ?? '', price, currency: p.currency, availability: v?.availability ?? 'unknown', checkedAt: p.checkedAt, stale: p.stale,
        message: { color_and_size: 'The shop opens with this color and size already chosen.', color: 'The shop opens with this color. Choose the size there.', nothing: 'The shop opens on this piece. Choose the color and size there.' }[selects] };
    },
    'POST /charts/read': () => readChart(body),

    'POST /search': () => {
      // A request with the word "slow" takes as long as a real one, about 15 seconds at normal speed.
      const pace = /slow/i.test(body.text) ? 4 : 1;
      const j = makeJob(w, 'search', null, { ends: 3600 * pace });
      const s = { pace, text: body.text, job: j, filters: { brand: '', colour: '', composition: '', hem: '', size: '', maxPrice: '', currency: 'USD', inStockOnly: false, condition: 'any', stores: [], ...body.filters } };
      w.searches.set(j.id, s);
      w.history.unshift({ id: j.id, text: body.text, createdAt: now() });
      return search(s);
    },
    'GET /search/:id': () => { if (!w.searches.has(id)) throw missing(); return search(w.searches.get(id), query); },
    'GET /searches': () => list(w.history),
    'DELETE /searches': () => { w.history = []; return ok; },
    'GET /stores': () => ({ items: STORES, totals: STORES.reduce((t, s) => ({ ...t, [s.capabilities.import.status]: (t[s.capabilities.import.status] ?? 0) + 1 }), {}) }),

    'GET /saved': () => list(w.saved.map((s) => viewSaved(w, s))),
    'POST /saved': () => {
      find(w.products, body.productId);
      const before = w.saved.find((s) => s.productId === body.productId && s.size === body.size && s.colour === (body.colour ?? ''));
      if (before) return viewSaved(w, before);
      w.saved.unshift({ ...row(), colour: '', note: '', ...body });
      return viewSaved(w, w.saved[0]);
    },
    'PATCH /saved/:id': () => { const s = find(w.saved, id); const { version, ...change } = body; sameVersion(s, version, viewSaved(w, s)); return viewSaved(w, touch(s, change)); },
    'DELETE /saved/:id': () => remove('saved'),
    'GET /compare': () => {
      const side = (key, size) => {
        const p = find(w.products, query[key]);
        const a = analyse(p, w.fit.settings, w.garments, query.tee, wordsFor(p));
        const analysis = a.sizes.find((s) => s.size === size) ?? a.sizes[0];
        if (!analysis) throw invalid('That piece has no sizes yet.');
        return { product: summary(w, p), size: analysis.size, analysis, owned: a.owned };
      };
      const [{ owned, ...a }, { owned: _o, ...b }] = [side('a', query.sizeA), side('b', query.sizeB)];
      return compare(a, b, owned);
    },

    'GET /outcomes': () => {
      const checked = w.outcomes.flatMap((o) => o.review);
      const seen = w.outcomes.filter((o) => ['kept', 'returned'].includes(o.decision));
      const byVerdict = Object.keys(VERDICT).map((verdict) => { const of = seen.filter((o) => o.verdict === verdict); return { verdict, tees: of.length, kept: of.filter((o) => o.decision === 'kept').length, returned: of.filter((o) => o.decision === 'returned').length }; }).filter((r) => r.tees);
      return { items: w.outcomes, report: { unseen: seen.length, regionsChecked: checked.length, regionsAgreed: checked.filter((r) => r.agrees).length, byVerdict } };
    },
    'POST /outcomes': () => { const p = find(w.products, body.productId); const o = { id: randomUUID(), createdAt: now(), productTitle: p.title, garmentId: null, predictedFirst: true, verdict: summary(w, p).verdict, review: [], colour: '', ...body }; w.outcomes.unshift(o); return o; },
    'DELETE /outcomes/:id': () => remove('outcomes'),
    'POST /outcomes/:id/wardrobe': () => {
      const o = find(w.outcomes, id);
      const p = find(w.products, o.productId);
      const g = garment({ name: p.title, brand: p.brand, labelSize: o.size, category: p.category, colour: o.colour, composition: p.composition, stretch: p.stretch, hemType: p.hemType, feedback: o.ratings, overall: o.overall });
      g.measurements = p.measurements.filter((m) => m.size === o.size && m.inUse).map((m) => garmentMeasure(m.field, { originalValue: m.cm, reliability: 'retailer_product', source: 'Product page' }));
      w.garments.unshift(g);
      o.garmentId = g.id;
      return g;
    },
    'GET /fit': fit,
    'PUT /fit': () => { sameVersion(w.fit, body.version, w.fit); return nextFit(body.settings, body.reason || 'Edited by hand'); },
    'POST /fit/undo': () => { const before = w.fits.pop(); return before ? nextFit(before.settings, 'Went back one step', false) : w.fit; },
    'POST /fit/suggestions/:id': () => {
      const s = find(w.suggestions, id);
      w.suggestions = w.suggestions.filter((x) => x !== s);
      if (body.decision === 'accepted') nextFit({ ...w.fit.settings, bands: { ...w.fit.settings.bands, [s.fabric]: { ...w.fit.settings.bands[s.fabric], [s.field]: s.after } } }, `${s.label}: ${s.reason}`);
      return fit();
    },

    'GET /ai': () => list(PROVIDERS),
    'POST /ai/handoffs': () => {
      const picked = body.productIds.map((p) => find(w.products, p));
      const h = { id: randomUUID(), provider: body.provider, productIds: body.productIds, openUrl: PROVIDERS.find((p) => p.id === body.provider).manual.openUrl, createdAt: now(), leftOut: ['Your body measurements', 'Your wardrobe, photos and notes', 'Your name and email address'],
        prompt: `I am comparing menswear online. Please check the facts below against the shops’ own pages.\n\n${picked.map((p, i) => `${i + 1}. ${p.title}, ${p.brand}\n   ${p.url ?? 'No link'}\n   Known: ${p.composition || 'fabric unknown'}. Missing: ${analyse(p, w.fit.settings, [], undefined).settle.join(', ') || 'stretch, if the shop states it'}.`).join('\n')}\n\n${body.question ? `My question: ${body.question}\n\n` : ''}Answer with one JSON block in the format "forma-research", version 1. Give a source address and a short quote for every claim. Leave out anything you cannot source.` };
      w.handoffs.set(h.id, h);
      const { productIds: _p, ...shown } = h;
      return shown;
    },
    'POST /ai/handoffs/:id/answer': () => { const h = w.handoffs.get(id); if (!h) throw missing(); return readAnswer(w, h, body.text); },
    'POST /ai/handoffs/:id/accept': () => ({ added: body.keys.length }),

    'GET /export': () => ({ format: 'forma-export', version: 1, exportedAt: now(), body: w.body, garments: w.garments, saved: w.saved, outcomes: w.outcomes }),
    'POST /import': () => {
      const f = body.file;
      if (!f || !['forma-export', 'frankiefit-export', 'frankiefit-seed'].includes(f.format)) throw invalid('That file is not a Forma export.');
      const count = (found, skipped) => ({ found, added: found - skipped, skipped });
      const merge = body.mode === 'merge';
      return { dryRun: body.dryRun, counts: { garments: count(f.garments?.length ?? 0, merge ? f.garments?.length ?? 0 : 0), body: count([f.body].flat().filter(Boolean).length, 0), saved: count(f.saved?.length ?? 0, 0) }, problems: f.photos ? ['Photos in the file are larger than 4 MB and are skipped.'] : [] };
    },
  };
  const garment = (g) => ({
    ...row(), name: g.name, brand: '', reference: '', labelSize: '', category: 'tshirt', colour: '', composition: '', stretch: 'unknown', cut: 'standard', hemType: 'unknown', washState: '', isReference: true, isSeed: false, overall: null, feedback: {}, notes: '', photos: [], wears: [], washes: [], ...g,
    currentFeedback: { ...(g.feedback ?? {}) }, measurements: Object.entries(g.measurements ?? {}).map(([field, m]) => garmentMeasure(field, m, m.washState)),
  });
  const nextFit = (settings, reason, remember = true) => {
    if (remember) w.fits.push(w.fit);
    w.fit = { version: w.fit.version + 1, parent: w.fit.version, settings, history: [{ version: w.fit.version + 1, reason, createdAt: now() }, ...w.fit.history] };
    return w.fit;
  };
  if (!calls[call]) throw new Refusal(404, 'not_found', `${host} has no ${call}`);
  return calls[call]();
}

const shopPage = (key) => {
  const c = CATALOG[key] ?? CATALOG['boxy-tee'];
  return `<!doctype html><html lang="en"><title>${c.title}, ${SHOPS[c.shop].name}</title><body style="font:16px sans-serif;margin:40px"><h1>${c.title}</h1><p>An invented shop page for tests. ${c.composition}. $${c.price}.</p><table><tr><th>Size</th>${c.sizes.map((s) => `<td>${s}</td>`).join('')}</tr><tr><th>Chest (cm)</th>${(c.cm.chest ?? []).map((n) => `<td>${n}</td>`).join('')}</tr></table></body></html>`;
};

export async function startStub({ port = 4610, speed = 1 } = {}) {
  const worlds = new Map();
  const sessions = new Map();
  const read = async (req) => {
    const parts = [];
    for await (const p of req) parts.push(p);
    const text = Buffer.concat(parts).toString('utf8');
    return (req.headers['content-type'] ?? '').startsWith('multipart/') ? text : text ? JSON.parse(text) : {};
  };
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://stub');
    const send = (status, body, headers = {}) => { res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers }); res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body)); };
    try {
      if (url.pathname.startsWith('/shop/')) return send(200, shopPage(url.pathname.split('/')[2]), { 'content-type': 'text/html; charset=utf-8' });
      const path = url.pathname.replace('/api/v1', '');
      if (path.startsWith('/pictures/')) {
        const file = new URL(`pictures/${path.split('/')[2].replace(/[^a-z.-]/g, '')}`, import.meta.url);
        return existsSync(file) ? send(200, readFileSync(file), { 'content-type': 'image/webp', 'cache-control': 'private, max-age=600' }) : send(404, missing().body);
      }
      const body = ['GET', 'DELETE'].includes(req.method) ? {} : await read(req);
      const base = `http://127.0.0.1:${server.address().port}`;
      if (path === '/health') return send(200, { ok: true, version: 'stub', database: true });
      if (path === '/auth/code') return send(200, { ok: true });
      if (path === '/auth/refresh') return send(200, { accessToken: 'stub', refreshToken: 'stub', expiresAt: Math.floor(Date.now() / 1000) + 3600, me: { id: randomUUID(), email: 'one@example.com', role: 'owner', empty: false } });
      if (path === '/auth/verify') {
        if (body.code !== '123456') throw invalid('That code is wrong or too old. Check the newest email, or ask for another.');
        const email = body.email.toLowerCase();
        if (!worlds.has(email)) worlds.set(email, makeWorld(email));
        const { me } = worlds.get(email);
        if (body.client === 'native') return send(200, { me, tokens: { accessToken: 'stub', refreshToken: 'stub', expiresAt: Math.floor(Date.now() / 1000) + 3600, me } });
        const session = randomUUID();
        sessions.set(session, email);
        return send(200, { me, tokens: null }, { 'set-cookie': `__Host-refresh=${session}; HttpOnly; Secure; Path=/; SameSite=Lax` });
      }
      const session = /__Host-refresh=([\w-]+)/.exec(req.headers.cookie ?? '')?.[1];
      const email = sessions.get(session);
      const w = worlds.get(email);
      if (!w) throw new Refusal(401, 'signed_out', 'Sign in to continue.');
      const gone = { 'set-cookie': '__Host-refresh=; HttpOnly; Secure; Path=/; Max-Age=0' };
      if (path === '/auth/signout') {
        for (const [s, e] of sessions) if (s === session || (body.everywhere && e === email)) sessions.delete(s);
        return send(200, { ok: true }, gone);
      }
      if (path === '/account' && req.method === 'DELETE') {
        if (url.searchParams.get('confirm') !== 'delete everything') throw invalid('Type the words exactly as shown.');
        worlds.delete(email);
        sessions.delete(session);
        return send(200, { ok: true }, gone);
      }
      // Only for tests: changes a note as if another device had done it.
      if (path.startsWith('/test/note/')) { const s = w.saved.find((x) => x.id === path.split('/')[3]) ?? w.saved[0]; touch(s, { note: body.note }); return send(200, { ok: true }); }

      const id = /\/([0-9a-f-]{36}|[a-z]+-[a-zA-Z]+)(?=\/|$)/.exec(path)?.[1];
      const call = `${req.method} ${id ? path.replace(id, ':id') : path}`;
      const key = req.headers['idempotency-key'];
      const print = key && `${key}:${createHash('sha1').update(call + JSON.stringify(body)).digest('hex')}`;
      if (print && w.answers.has(print)) return send(200, w.answers.get(print));
      const text = JSON.stringify(handle({ w, name: call, id, body, query: Object.fromEntries(url.searchParams), speed, base, host: 'The stand-in' }));
      if (print) w.answers.set(print, text);
      return send(200, text);
    } catch (error) {
      if (error instanceof Refusal) return send(error.status, error.body);
      console.error(error);
      return send(500, { error: { code: 'failed', message: 'The stand-in failed. See its output.' } });
    }
  });
  await new Promise((r) => server.listen(port, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${server.address().port}`, goodAnswer: GOOD_ANSWER, close: () => new Promise((r) => { server.closeAllConnections(); server.close(r); }) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const stub = await startStub({ port: Number(process.env.STUB_PORT ?? 4610), speed: Number(process.env.STUB_SPEED ?? 1) });
  console.log(`Stand-in API at ${stub.url}, data from ${ago(0)}`);
}
