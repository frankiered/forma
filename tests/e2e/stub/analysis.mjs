// A small copy of how the real API grades a piece, for invented data only. The real scoring lives in src/engine.

const TOP = {
  shoulder: ['Shoulder', 'Across the back, shoulder seam to shoulder seam.'], chest: ['Chest', 'Pit to pit, flat.', true], waist: ['Midsection', 'Across the body, 20 cm below the pits.', true], hem: ['Hem', 'Across the bottom edge.', true],
  frontLength: ['Front length', 'High shoulder beside the collar, down to the bottom.'], sleeveLength: ['Sleeve length', 'Outer seam, shoulder to sleeve edge.'], sleeveOpening: ['Sleeve opening', 'Across the sleeve edge, flat.', true], collar: ['Collar', 'Inside width of the collar.'],
  backLength: ['Back length', 'Center back collar base to the bottom.'], upperSleeve: ['Upper sleeve', 'Across the sleeve, 2.5 cm below the underarm.', true], armhole: ['Armhole depth', 'Straight down from shoulder to underarm.'],
};
const LEGS = {
  trouserWaistband: ['Waistband', 'Across the waistband, flat.', true], hip: ['Hip', 'Across the widest part of the seat.', true], thigh: ['Thigh', 'Across the leg at the crotch.', true],
  frontRise: ['Front rise', 'Crotch seam to the top of the waistband.'], inseam: ['Inseam', 'Crotch seam to the hem.'], legOpening: ['Leg opening', 'Across the hem, flat.', true],
};
export const SCORED = ['shoulder', 'chest', 'waist', 'hem', 'frontLength', 'sleeveLength', 'sleeveOpening', 'collar'];
export const labelOf = (field) => (TOP[field] ?? LEGS[field] ?? [field])[0];
export const fieldsOf = (category) => Object.entries(['trousers', 'jeans', 'shorts'].includes(category) ? LEGS : TOP).map(([key, [label, how, loop]]) => ({ key, label, how, loop: !!loop }));
export const SIZE_WORD = { XS: 'extra small', S: 'small', M: 'medium', L: 'large', XL: 'extra large' };
const LONG = ['frontLength', 'sleeveLength'];
export const VERDICT = { strong: 'Strong match', try_first: 'Try it first', skip: 'Skip', insufficient: 'Not enough data' };
const round = (n) => Math.round(n * 10) / 10;

const positionOf = (cm, bands) => {
  if (!bands.length) return 'not_scored';
  if (cm === null) return 'unknown';
  const inside = bands.map((b) => cm >= b.min && cm <= b.max);
  if (inside.every(Boolean)) return 'within';
  if (inside.some(Boolean)) return 'depends';
  return cm > bands[0].max ? 'above' : 'below';
};

const NO_RANGES = 'Forma has no widths and lengths to hold this against yet. Add them under Profile, Trial ranges.';
const scores = (product, settings) => product.category === 'tshirt' && !!settings.bands.low;

function analyseSize(product, size, settings, tee) {
  const cmOf = (field) => product.measurements.find((m) => m.size === size && m.field === field && m.inUse) ?? null;
  const calibrated = scores(product, settings);
  const groups = !calibrated ? [] : product.stretch === 'unknown' ? ['low', 'medium'] : product.stretch === 'medium' ? ['medium'] : ['low'];
  const fields = fieldsOf(product.category).map(({ key, label }) => {
    const m = cmOf(key);
    const bands = SCORED.includes(key) ? groups.map((fabric) => ({ fabric, ...settings.bands[fabric][key] })) : [];
    const own = tee?.measurements.find((x) => x.field === key) ?? null;
    const comparable = m?.landmark !== 'different';
    return {
      field: key, label, cm: m?.cm ?? null, bands, position: positionOf(m?.cm ?? null, bands), ownedCm: own?.cm ?? null,
      differenceCm: m && own && comparable ? round(m.cm - own.cm) : null, comparable, landmark: m?.landmark ?? null,
    };
  });
  const scored = fields.filter((f) => f.bands.length);
  const known = scored.filter((f) => f.cm !== null);
  const weight = (list) => list.reduce((sum, f) => sum + settings.weights[f.field], 0);
  const coverage = scored.length ? Math.round((weight(known) / weight(scored)) * 100) : 0;
  const gap = (f, b = f.bands[0]) => round(Math.max(b.min - f.cm, f.cm - b.max, 0));
  const points = known.reduce((sum, f) => sum + settings.weights[f.field] * Math.max(0, 100 - (25 * gap(f)) / settings.scales[f.field]), 0);
  const enough = calibrated && coverage >= settings.minCoverage;
  const score = enough ? Math.round(points / weight(known)) : null;
  const out = known.filter((f) => gap(f) > 0).sort((a, b) => gap(b) * settings.weights[b.field] - gap(a) * settings.weights[a.field]);
  const word = (f) => (f.cm > f.bands[0].max ? (LONG.includes(f.field) ? 'longer' : 'wider') : LONG.includes(f.field) ? 'shorter' : 'narrower');
  const tight = out.find((f) => f.field === 'chest' && word(f) === 'narrower');
  const risks = [
    ...(tight ? [{ code: 'chest_tight', severity: gap(tight) >= 2 ? 'serious' : 'caution', text: `Chest is ${gap(tight)} cm under your trial range. Expect pull across the chest when you reach.` }] : []),
    ...(out.some((f) => f.field === 'waist' && word(f) === 'narrower') ? [{ code: 'waist_untested', severity: 'caution', text: 'Midsection is narrower than any tee you have worn comfortably. Low confidence until you sit and reach in it.' }] : []),
    ...(fields.find((f) => f.field === 'armhole')?.cm > 24 ? [{ code: 'armhole_deep', severity: 'note', text: 'Armhole is deeper than any you have worn, so raising your arms may lift the hem.' }] : []),
  ];
  const verdict = score === null ? 'insufficient' : tight && gap(tight) >= 2 ? 'skip' : score >= settings.strongScore && product.stretch !== 'unknown' && !risks.length ? 'strong' : score >= settings.tryFirstScore ? 'try_first' : 'skip';
  const missing = scored.filter((f) => f.cm === null).map((f) => `${f.label} is not published.`);
  if (product.stretch === 'unknown') missing.push('Stretch is not confirmed. Composition alone does not settle it.');
  if (product.hemType === 'unknown') missing.push('Hem shape is not stated.');
  const of = (k) => fields.find((f) => f.field === k)?.cm ?? null;
  const [chest, waist, hem] = [of('chest'), of('waist'), of('hem')];
  const shape = [];
  if (chest && waist) shape.push(`The middle is ${round(Math.abs(chest - waist))} cm ${chest >= waist ? 'narrower' : 'wider'} than the chest.`);
  if (waist && hem) shape.push(hem > waist ? `It opens ${round(hem - waist)} cm from the middle to the hem.` : 'It hangs straight from the middle to the hem.');
  if (product.hemType === 'straight') shape.push('Straight hem, which is your starting preference.');
  if (product.hemType === 'curved') shape.push('Curved hem. How deep the curve drops is not published.');
  const level = missing.length > 3 ? 'low' : missing.length ? 'medium' : 'high';
  return {
    size, verdict, verdictText: VERDICT[verdict], score, scoreRange: null, coverage, silhouette: waist && hem ? 'resolved' : 'unresolved',
    withheldBecause: score === null ? (calibrated ? 'Too few measurements are published to give a score.' : 'Only tees are scored. This piece is kept for reference.') : null,
    summary: { strong: 'Strong match on paper. Keep the tags on until you have moved in it.', try_first: 'Worth trying, not worth assuming.', skip: 'Leave it.', insufficient: 'Not enough is published to call it.' }[verdict],
    compromise: out.length ? `${out[0].label} is ${gap(out[0])} cm ${word(out[0])} than your trial range.` : known.length >= 4 ? 'Nothing measured falls outside your trial ranges.' : 'Not enough is published to name one.',
    reasons: known.filter((f) => f.position === 'within').slice(0, 3).map((f) => `${f.label} is inside your trial range.`),
    evidence: { level, reasons: missing.length ? ['Some numbers are missing.'] : ['Numbers for this exact piece, measured flat.'] },
    confidence: { level: level === 'high' ? 'medium' : 'low', reasons: ['You have rated only a few tees in a comparable fabric.'] },
    nearest: tee && calibrated && enough ? { garmentId: tee.id, label: `${tee.brand} ${tee.name}, ${tee.labelSize}`, claim: out.length ? 'closest' : 'similar', sameFabric: tee.stretch === product.stretch } : null,
    fields, risks, shape, missing,
    alterations: out.some((f) => f.field === 'frontLength' && word(f) === 'longer') ? ['A tailor can shorten the hem. That is a small job on jersey.'] : [],
  };
}

const ORDER = ['strong', 'try_first', 'skip', 'insufficient'];

/** Grades every size and picks the closest one. `words` holds a hand-written sentence for a known piece. */
export function analyse(product, settings, garments, teeId, words) {
  const tees = garments.filter((g) => g.category === product.category && g.isReference);
  const tee = garments.find((g) => g.id === teeId) ?? tees.find((g) => g.stretch === product.stretch) ?? tees[0] ?? null;
  const sizes = product.sizes.map((s) => analyseSize(product, s, settings, tee));
  const best = [...sizes].sort((a, b) => ORDER.indexOf(a.verdict) - ORDER.indexOf(b.verdict) || (b.score ?? 0) - (a.score ?? 0))[0];
  const calibrated = scores(product, settings);
  const fresh = product.category === 'tshirt' && !calibrated;
  const verdict = best?.verdict ?? 'insufficient';
  const named = best && (SIZE_WORD[best.size] ?? best.size);
  const headline = fresh ? 'Set your trial ranges first.' : words?.headline ?? { strong: `Take the ${named}`, try_first: `Try the ${named} first`, skip: 'Leave it', insufficient: calibrated ? 'Not enough is published' : 'No size advice for this one' }[verdict];
  const sentence = fresh ? NO_RANGES : words?.sentence ?? (verdict === 'insufficient' ? `${headline}. ${calibrated ? 'Ask the shop for flat widths, or paste a size chart.' : 'Only tees are scored so far.'}` : `${headline}. ${best.compromise}`);
  const missing = best?.missing ?? [];
  return {
    calibrated, engineVersion: 'stub', closestSize: verdict === 'insufficient' ? null : best.size, provisional: verdict !== 'strong', goodBuy: verdict === 'strong' && product.availability === 'in_stock',
    headline, sentence, verdict, sizes, notes: best && missing.length ? ['The closest size is provisional until the missing numbers are known.'] : [], unranked: sizes.filter((s) => s.score === null).map((s) => s.size),
    bodyGuidance: product.bodyRanges?.length ? 'The shop suggests a medium for your chest. That is a label, not a fit.' : null,
    settle: missing.slice(0, 2).map((m) => m.replace(' is not published.', '')), owned: tee && { garmentId: tee.id, label: `${tee.brand} ${tee.name}` },
    questionForShop: `Hello, could you measure the ${product.title}${best ? ` in size ${best.size}` : ''} for me? I need flat widths, seam to seam: the body 20 cm below the underarm, the hem, and the front length from the high shoulder. Does the fabric stretch? Thank you.`,
  };
}

export function compare(a, b, owned) {
  const rows = a.analysis.fields.map((f) => {
    const g = b.analysis.fields.find((x) => x.field === f.field) ?? { cm: null, comparable: false };
    const both = f.cm !== null && g.cm !== null;
    return { field: f.field, label: f.label, aCm: f.cm, bCm: g.cm, ownedCm: f.ownedCm, differenceCm: both ? round(g.cm - f.cm) : null, comparable: both && f.comparable && g.comparable };
  }).sort((x, y) => Math.abs(y.differenceCm ?? -1) - Math.abs(x.differenceCm ?? -1));
  const [x, y] = [a.analysis, b.analysis];
  const better = x.score === null || y.score === null ? 'unclear' : Math.abs(x.score - y.score) < 3 ? 'neither' : x.score > y.score ? 'a' : 'b';
  const most = rows.find((r) => r.differenceCm);
  const win = better === 'a' ? a : b;
  const why = better === 'unclear' ? 'One of these has too few numbers to compare honestly.' : better === 'neither' ? 'Nothing measured separates these two. Choose the cloth you like.'
    : `${win.product.title} sits closer to what you wear. ${most ? `The ${most.label.toLowerCase()} is where they part, by ${Math.abs(most.differenceCm)} cm.` : ''}`;
  return { a, b, owned, better, why: why.trim(), rows };
}
