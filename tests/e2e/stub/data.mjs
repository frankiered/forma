// Invented people, shops, pieces and numbers. Nothing here describes anyone or anything real.
import { randomUUID } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { labelOf } from './analysis.mjs';
import { UNTIDY } from './untidy.mjs';

const root = new URL('../../../', import.meta.url);
const json = (path) => JSON.parse(readFileSync(new URL(path, root), 'utf8'));
const seed = json('seed/example-seed.json');

export const SHOPS = {
  prova: { id: 'prova', name: 'Bottega Prova', host: 'bottega-prova.example' }, finta: { id: 'finta', name: 'Sartoria Finta', host: 'sartoria-finta.example' },
  chiusa: { id: 'chiusa', name: 'Officina Chiusa', host: 'officina-chiusa.example' }, secondo: { id: 'secondo', name: 'Mercato Secondo', host: 'mercato-secondo.example' },
};
export const ref = (key) => SHOPS[key] && { id: SHOPS[key].id, name: SHOPS[key].name };
const picture = (name) => `/api/v1/pictures/${name}.webp`;
export const ago = (hours) => new Date(Date.now() - hours * 3600_000).toISOString();
export const row = (hours = 0) => ({ id: randomUUID(), version: 1, createdAt: ago(hours + 1), updatedAt: ago(hours) });

/** The real store list with its real, honest statuses. */
export const STORES = readdirSync(new URL('src/retailers/stores', root)).filter((d) => !d.includes('.')).map((d) => json(`src/retailers/stores/${d}/manifest.json`))
  .map(({ id, name, group, home, condition, searchUrl, capabilities }) => ({ id, name, group, home, condition, searchUrl, capabilities })).sort((a, b) => a.name.localeCompare(b.name));

const grid = (sizes, rows) => Object.entries(rows).flatMap(([field, values]) => values.map((cm, i) => cm !== null && { size: sizes[i], field, cm }).filter(Boolean));
const ALPHA = ['S', 'M', 'L', 'XL'];

/** The catalog every invented shop sells from. `key` is the last part of the page address. */
export const CATALOG = {
  'heavy-jersey-tee': {
    title: 'Heavy jersey crew tee', brand: 'Fixture Mill', shop: 'prova', composition: '100% cotton, 220 g', stretch: 'low', hemType: 'straight', colours: ['Navy', 'Ecru', 'Charcoal'], price: 68, pictures: ['navy-tee', 'navy-tee-neck', 'navy-tee-cloth'], fitText: 'Regular through the body, with a firm rib collar.', country: 'Portugal',
    words: { headline: 'Take the medium', sentence: 'Take the medium. The chest is yours; the length runs two centimeters long.' }, sizes: ALPHA, sold: ['XL'],
    cm: { shoulder: [41.5, 43, 45, 47], chest: [48.5, 51, 54, 57], waist: [44.5, 46.5, 50, 53.5], hem: [45, 46.5, 50.5, 54], frontLength: [66, 68, 70, 72], sleeveLength: [20, 21, 22, 23], sleeveOpening: [17, 18, 19, 20], collar: [20.5, 21, 21.5, 22], backLength: [66.5, 68.5, 70.5, 72.5], armhole: [22.5, 23.5, 24.5, 25.5] },
  },
  'slub-pocket-tee': {
    title: 'Pocket tee in slub cotton', brand: 'Sample House', shop: 'finta', composition: '100% organic cotton', stretch: 'low', hemType: 'straight', colours: ['Ecru'], price: 54, pictures: ['ecru-tee', 'ecru-tee-cloth'], fitText: 'Soft and slightly irregular, washed before cutting.', country: 'Italy',
    words: { headline: 'Take the medium', sentence: 'Take the medium. Every width we can check sits where you like it.' }, sizes: ALPHA, sold: [],
    cm: { shoulder: [41, 42.5, 44.5, 46.5], chest: [48.5, 50.5, 53.5, 56.5], waist: [44, 46, 49.5, 53], hem: [44.5, 46.5, 50, 53.5], frontLength: [62.5, 64.5, 66.5, 68.5], sleeveLength: [19.5, 20.5, 21.5, 22.5], sleeveOpening: [17, 18, 19, 20], collar: [20.5, 21, 21.5, 22] },
  },
  'stretch-jersey-tee': {
    title: 'Fine stretch jersey tee', brand: 'Sample House', shop: 'finta', composition: '94% cotton, 6% elastane', stretch: 'medium', hemType: 'straight', colours: ['Black', 'White'], price: 45, pictures: ['black-tee'], fitText: 'Close to the body.', country: 'Portugal', staleHours: 260,
    words: { headline: 'Try the medium first', sentence: 'Try the medium first. It is trim where you are broad, and it was cut for someone shorter.' }, sizes: ['S', 'M', 'L'], sold: ['S'],
    cm: { shoulder: [41.5, 43.5, 45.5], chest: [44, 45.5, 49], waist: [41, 43.5, 47], hem: [42, 44.5, 48], frontLength: [60, 62, 64], sleeveLength: [18.5, 20, 21], sleeveOpening: [15.5, 16.5, 17.5], collar: [20, 20.5, 21] },
  },
  'garment-dyed-tee': {
    title: 'Garment-dyed relaxed tee', brand: 'Demo Goods', shop: 'prova', composition: '100% cotton', stretch: 'low', hemType: 'curved', colours: ['Olive', 'Stone'], price: 39, pictures: ['olive-tee'], fitText: 'Relaxed, dropped slightly at the shoulder.', country: 'Turkey',
    words: { headline: 'Leave it', sentence: 'Leave it. Even the small is wide through the middle, and the hem opens out.' }, sizes: ALPHA, sold: [],
    cm: { shoulder: [46, 48, 50, 52], chest: [53.5, 56, 58.5, 61], waist: [54, 56.5, 59, 61.5], hem: [55.5, 58, 60.5, 63], frontLength: [69, 71, 73, 75], sleeveLength: [21.5, 22.5, 23.5, 24.5], sleeveOpening: [19, 20, 21, 22], collar: [21.5, 22, 22.5, 23], armhole: [24.5, 25.5, 26.5, 27.5] },
  },
  'curved-hem-tee': {
    title: 'Curved hem tee, worn once', brand: 'Demo Goods', shop: 'secondo', composition: 'Cotton', stretch: 'unknown', hemType: 'curved', colours: ['Grey'], price: 24, pictures: ['grey-tee'], fitText: '', country: '', condition: 'used', seller: 'An invented seller',
    words: { headline: 'Not enough is published', sentence: 'Not enough is published. Ask the seller for the midsection and the hem before you decide.' }, sizes: ['M'], sold: [],
    cm: { chest: [52], frontLength: [67] },
  },
  'camel-rib-sweater': {
    title: 'Ribbed wool sweater', brand: 'Fixture Mill', shop: 'finta', category: 'knitwear', composition: '100% merino wool', stretch: 'medium', hemType: 'straight', colours: ['Camel'], price: 145, pictures: ['camel-knit'], fitText: 'Fitted rib, ends at the hip.', country: 'Italy', sizes: ['S', 'M', 'L'], sold: [],
    words: { headline: 'No size advice for this one', sentence: 'No size advice for this one. Sweaters are not scored yet, but the chest matches the one you wear.' },
    cm: { shoulder: [42, 44, 46], chest: [49, 52, 55], waist: [46, 49, 52], frontLength: [64, 66, 68], sleeveLength: [62, 64, 66] },
  },
  'striped-knit-polo': {
    title: 'Striped knit polo', brand: 'Demo Goods', shop: 'prova', category: 'polo', composition: '70% cotton, 30% linen', stretch: 'low', hemType: 'split', colours: ['Ecru and navy'], price: 89, pictures: ['stripe-polo'], fitText: 'Open knit for warm days.', country: 'Italy', sizes: ALPHA, sold: ['S'],
    words: { headline: 'No size advice for this one', sentence: 'No size advice for this one. Polos are not scored yet, so read the numbers against a tee you own.' },
    cm: { shoulder: [42, 44, 46, 48], chest: [50, 53, 56, 59], frontLength: [65, 67, 69, 71] },
  },
  'pleated-trousers': {
    title: 'Pleated cotton trousers', brand: 'Fixture Mill', shop: 'finta', category: 'trousers', composition: '98% cotton, 2% elastane', stretch: 'low', hemType: 'unknown', colours: ['Stone'], price: 120, pictures: ['stone-trousers'], fitText: 'Two pleats, tapered leg.', country: 'Italy', sizes: ['46', '48', '50'], sold: [],
    words: { headline: 'Start with 48', sentence: 'Start with 48. Your trouser waist is 83 cm, which is about 48.7 on a European label. Brands differ, so check before you order.' },
    cm: { trouserWaistband: [40, 42, 44], thigh: [31, 32, 33], frontRise: [28, 28.5, 29], inseam: [76, 77, 78], legOpening: [17, 17.5, 18] },
  },
  'washed-overshirt': {
    title: 'Washed twill overshirt', brand: 'Sample House', shop: 'prova', category: 'shirt', composition: '100% cotton', stretch: 'none', hemType: 'curved', colours: ['Pale blue'], price: 110, pictures: ['blue-shirt'], fitText: 'Wear it open over a tee.', country: 'Portugal', sizes: ['S', 'M', 'L'], sold: ['L'],
    words: { headline: 'No size advice for this one', sentence: 'No size advice for this one. Shirts are not scored yet, so treat the size as a guess.' },
    cm: { shoulder: [44, 46, 48], chest: [54, 57, 60], backLength: [72, 74, 76], sleeveLength: [63, 64.5, 66] },
  },
  'pima-tee': {
    title: 'Washed pima tee', brand: 'Fixture Mill', shop: 'prova', composition: '100% pima cotton', stretch: 'low', hemType: 'straight', colours: ['Charcoal', 'White'], price: 58, pictures: ['charcoal-tee'], fitText: 'Light and dry to the touch.', country: 'Peru', sizes: ALPHA, sold: [],
    words: { headline: 'Take the medium', sentence: 'Take the medium. It is close to your favorite through the body, with a slightly longer sleeve.' },
    cm: { shoulder: [41, 43, 45, 47], chest: [48, 50.5, 53.5, 56.5], waist: [44, 46.5, 50, 53], hem: [44.5, 47, 50.5, 54], frontLength: [63, 65, 67, 69], sleeveLength: [20.5, 22, 23, 24], sleeveOpening: [17, 18, 19, 20], collar: [20.5, 21, 21.5, 22] },
  },
  'boxy-tee': {
    title: 'Boxy cotton tee', brand: 'Officina Chiusa', shop: 'chiusa', composition: '100% cotton', stretch: 'low', hemType: 'straight', colours: ['Black'], price: 49, pictures: ['black-tee'], fitText: '', country: 'Italy', sizes: ['S', 'M', 'L'], sold: [],
    words: { headline: 'Try the small first', sentence: 'Try the small first. The shoulder is right, and the body is cut shorter than you usually wear.' },
    cm: { shoulder: [43, 45, 47], chest: [51.5, 54, 57], waist: [48, 51, 54], hem: [47.5, 51, 54], frontLength: [61.5, 63, 65], sleeveLength: [20, 21, 22] },
  },
};

export const measurement = (m, rest = {}) => ({
  id: randomUUID(), size: m.size, field: m.field, label: labelOf(m.field), cm: m.cm, originalValue: m.originalValue ?? m.cm, originalUnit: m.originalUnit ?? 'cm', method: 'flat_retailer', landmark: 'similar', reliability: 'retailer_product', origin: 'import', chosen: false, inUse: true,
  excerpt: `${labelOf(m.field)} ${m.cm} cm`, sourceUrl: '', fetchedAt: ago(3), ...rest,
});

export function makeProduct(key, hours = 3) {
  const c = CATALOG[key] ?? UNTIDY[key];
  const shop = SHOPS[c.shop];
  const url = shop ? `https://${shop.host}/${key}` : null;
  const currency = c.currency ?? 'USD';
  const checkedAt = ago(c.staleHours ?? hours);
  const measurements = grid(c.sizes, c.cm).map((m) => measurement(m, { sourceUrl: url, fetchedAt: checkedAt }));
  const disagreements = [];
  if (key === 'heavy-jersey-tee') {
    // The page and the brand chart disagree about one number, as they do in life.
    const first = measurements.find((m) => m.size === 'L' && m.field === 'hem');
    const other = measurement({ size: 'L', field: 'hem', cm: 52 }, { sourceUrl: `https://${shop.host}/size-guide`, fetchedAt: checkedAt, reliability: 'retailer_generic', inUse: false, excerpt: 'Bottom width, L: 52' });
    measurements.push(other);
    disagreements.push({ size: 'L', field: 'hem', label: 'Hem', settled: false, optionIds: [first.id, other.id] });
  }
  const fact = (field, value, excerpt) => ({ field, value, excerpt, sourceUrl: url, reliability: 'retailer_product', fetchedAt: checkedAt, editedByYou: false });
  return {
    ...row(hours), key, title: c.title, brand: c.brand, store: ref(c.shop) ?? null, url, category: c.category ?? 'tshirt', condition: c.condition ?? 'new', seller: c.seller ?? null, imageUrl: c.pictures[0] ? picture(c.pictures[0]) : null,
    priceFrom: c.price, priceTo: c.price, currency, availability: c.sizes.length && c.sizes.every((s) => c.sold.includes(s)) ? 'out_of_stock' : 'in_stock', checkedAt, stale: !!c.staleHours, reference: '', styleCode: `${(c.shop ?? 'typed').toUpperCase()}-${c.price}${c.sizes.length}`, composition: c.composition, stretch: c.stretch, cut: 'standard', hemType: c.hemType, fitText: c.fitText, notes: '', country: c.country,
    images: c.pictures.map(picture), colours: c.colours, sizes: c.sizes, measurements, disagreements, bodyRanges: [],
    variants: c.colours.flatMap((colour) => c.sizes.map((size) => ({ colour, size, price: c.price, currency, availability: c.sold.includes(size) ? 'out_of_stock' : 'in_stock', note: '', url, checkedAt }))),
    evidence: !url ? [] : [fact('composition', c.composition, `Composition: ${c.composition}`), ...(c.fitText ? [fact('fit', c.fitText, c.fitText)] : []), ...(c.country ? [fact('country', c.country, `Made in ${c.country}`)] : []), ...(c.stretch !== 'unknown' ? [fact('stretch', c.stretch, 'Fabric notes on the product page')] : [])],
    importNotes: c.notes ?? (c.shop === 'prova' ? ['The size table was read from the size guide on the same page.'] : []), leftOut: key === 'heavy-jersey-tee' ? [{ what: 'Neck drop 9 cm', why: 'Forma does not use this measurement.' }] : [],
    chosen: key === 'pima-tee' ? { colour: 'Charcoal', size: 'M' } : null,
  };
}

const CM = (value) => ({ originalValue: value, originalUnit: 'cm', method: 'flat_rested', landmark: 'same', reliability: 'owner_measured', source: 'Own tape measure' });
export const garmentMeasure = (field, m, washState = '') => ({ field, label: labelOf(field), cm: Math.round((m.originalUnit === 'in' ? m.originalValue * 2.54 : m.originalValue) * 100) / 100, washState, ...CM(m.originalValue), ...m });
export const makePhoto = (name, caption) => ({ id: randomUUID(), caption, url: picture(name), expiresAt: ago(-1) });

const garmentFrom = (g, photos, extra = {}) => ({
  ...row(900), name: g.name, brand: g.brand, reference: g.reference ?? '', labelSize: g.labelSize, category: g.category, colour: g.colour, composition: g.composition, stretch: g.stretch, cut: 'standard', hemType: g.hemType, washState: g.washState, isReference: true, isSeed: true,
  overall: g.overall, feedback: g.feedback, currentFeedback: g.feedback, notes: g.notes.replace('Synthetic. ', ''), measurements: Object.entries(g.measurements).map(([field, cm]) => garmentMeasure(field, { originalValue: cm }, g.washState)), photos, wears: [], washes: [], ...extra,
});

export function makeGarments() {
  const [a, b, c] = seed.garments;
  return [
    garmentFrom(b, [makePhoto('black-tee', 'After two washes')], {
      wears: [
        { id: randomUUID(), createdAt: ago(200), wornOn: '2026-04-18', ratings: { chest: -1, bodyLength: 1 }, overall: 8.5, movement: 'Long drive, nothing pulled', rideUp: 0, notes: '' },
        { id: randomUUID(), createdAt: ago(700), wornOn: '2026-03-29', ratings: { chest: -1 }, overall: 8, movement: '', rideUp: 1, notes: 'Warm day, held its shape.' },
      ],
      washes: [{ id: randomUUID(), createdAt: ago(400), washedOn: '2026-04-05', method: 'Cold, dried flat', notes: 'No change' }],
    }),
    garmentFrom(a, [makePhoto('navy-tee', 'Front'), makePhoto('navy-tee-neck', 'Collar, second summer')]),
    garmentFrom(c, []),
    garmentFrom({ name: 'Winter rib sweater', brand: 'Fixture Mill', labelSize: 'M', category: 'knitwear', colour: 'Camel', composition: '100% merino wool', stretch: 'medium', hemType: 'straight', washState: 'Hand washed', overall: 9, feedback: { chest: 0, sleeveLength: 0 }, notes: 'The one to compare sweaters with.', measurements: { shoulder: 44, chest: 52, frontLength: 66, sleeveLength: 64 } }, [makePhoto('camel-knit', 'Front')]),
    garmentFrom({ name: 'Delta pleated trousers', brand: 'Demo Goods', labelSize: '48', category: 'trousers', colour: 'Stone', composition: '98% cotton, 2% elastane', stretch: 'low', hemType: 'unknown', washState: '', overall: 7, feedback: {}, notes: '', measurements: { trouserWaistband: 42, thigh: 32.5, inseam: 76 } }, [makePhoto('stone-trousers', 'On the hanger')]),
  ];
}

export function makeBody() {
  const { label: _l, measuredOn: _m, notes: _n, seedKey: _s, ...data } = seed.body;
  return [
    { ...row(500), label: 'Spring', measuredOn: '2026-04-02', notes: 'Morning, before breakfast.', data },
    { ...row(3000), label: 'First measurements', measuredOn: '2026-01-01', notes: seed.body.notes, data: { ...data, values: { ...data.values, fullChest: 97, naturalWaist: 81 } } },
  ];
}

const pairs = (b) => Object.fromEntries(Object.entries(b).map(([k, [min, max]]) => [k, { min, max }]));
/** A new account has the weights and limits, but no ranges of its own yet. */
export const makeFit = (empty) => ({
  version: empty ? 1 : 3, parent: empty ? null : 2,
  settings: {
    calibratedCategories: ['tshirt'], weights: { shoulder: 18, chest: 17, waist: 20, hem: 15, frontLength: 12, sleeveLength: 8, sleeveOpening: 6, collar: 4 }, scales: { shoulder: 1, chest: 1, waist: 1, hem: 1, frontLength: 1.5, sleeveLength: 1, sleeveOpening: 0.5, collar: 1 },
    bands: empty ? { low: null, medium: null } : { low: pairs(seed.calibration.bands.low), medium: pairs(seed.calibration.bands.medium) }, minCoverage: 60, goodCoverage: 70, strongScore: 85, tryFirstScore: 65, chestSeriousBelowCm: 2, shoulderSeriousBelowCm: 1.5, similarDistance: 1,
    silhouetteWarning: empty ? null : seed.calibration.silhouetteWarning, feedback: { minItems: 3, stepCm: 0.5 },
  },
  history: empty ? [{ version: 1, reason: 'Starting settings', createdAt: ago(1) }] : [{ version: 3, reason: 'Widened the sleeve opening after three wears', createdAt: ago(300) }, { version: 2, reason: 'Edited by hand', createdAt: ago(900) }, { version: 1, reason: 'Starting ranges', createdAt: ago(3000) }],
});
export const makePreferences = () => ({ version: 1, unit: 'cm', country: 'US', currency: 'USD', priceCap: 150, hem: 'straight', brands: ['Fixture Mill'], usualSize: 'M', minimalBranding: true, styleGoal: 'Clean waist, easy movement.', offline: false });
export const SUGGESTION = () => ({ id: 'low-frontLength', field: 'frontLength', label: 'Front length', fabric: 'low', before: { min: 63, max: 66 }, after: { min: 63, max: 66.5 }, reason: 'Three tees that were longer than your range felt just right.' });

export const PROVIDERS = [
  { id: 'anthropic', name: 'Claude', manual: { label: 'Open chat and paste', openUrl: 'https://claude.ai/new' }, automatic: { available: false, reason: 'Claude does not offer free automatic access to an app like this one. A subscription to the chat does not cover it.', readMore: 'https://support.claude.com' } },
  { id: 'openai', name: 'ChatGPT', manual: { label: 'Open chat and paste', openUrl: 'https://chatgpt.com/' }, automatic: { available: false, reason: 'ChatGPT does not offer free automatic access to an app like this one. A subscription to the chat does not cover it.', readMore: 'https://help.openai.com' } },
];
