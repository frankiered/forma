import { defaultSettings } from '@/engine/settings';
import example from '../../../../seed/example-seed.json';

const at = '2026-02-01T10:00:00.000Z';
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const measurement = { original_unit: 'cm', landmark: 'same', reliability: 'manual' };
const result = {
  verdict: 'strong', score: 91, scoreRange: null, coverage: 80, summary: 'Close to your numbers.', compromise: 'A little long.', verdictReasons: ['Chest fits.'], scenarios: [], calibrated: true, risks: [], flags: [], missingEvidence: [],
  nearest: null, evidence: { level: 'medium', reasons: [] }, confidence: { level: 'medium', reasons: [] }, silhouette: 'resolved', regions: {},
};

/**
 * An export as the first version wrote it, with everything invented: JSON as text, 0 and 1 for no and yes, and a few ids that are not UUIDs.
 * `picture` is the one photo in it.
 */
export function frankieFitExport(picture: Uint8Array) {
  const { seedKey, label, measuredOn, notes, ...data } = example.body;
  return {
    format: 'frankiefit-export', version: 1, exportedAt: at,
    tables: {
      meta: [{ key: 'preferences', value: JSON.stringify({ unit: 'in', country: 'US', currency: 'USD', priceCap: 80, hem: 'curved', brands: ['Alder'], usualSize: 'M', minimalBranding: true, styleGoal: '', offline: false }) }],
      seed_items: [
        { seed_key: `synthetic-example/${seedKey}`, kind: 'body', entity_id: id(1), imported_at: at },
        { seed_key: 'synthetic-example/EX-A', kind: 'garment', entity_id: id(2), imported_at: at },
        { seed_key: 'synthetic-example/calibration', kind: 'settings', entity_id: '2', imported_at: at },
      ],
      body_snapshots: [{ id: id(1), label, measured_on: measuredOn, data: JSON.stringify(data), notes, created_at: at, updated_at: at }],
      garments: [
        { id: id(2), name: 'Alpha Cotton Tee', brand: 'Fixture Mill', reference: 'FX-100', label_size: 'M', category: 'tshirt', colour: 'Navy', composition: '100% cotton', stretch: 'low', cut: 'standard', hem_type: 'unknown', wash_state: 'Washed', is_reference: 1, is_seed: 1, overall: 8, feedback: '{"waist":2}', notes: 'Edited in the old app', source_outcome_id: null, created_at: at, updated_at: at },
        { id: 'old-tee', name: 'Bought later', brand: '', reference: '', label_size: 'M', category: 'tshirt', colour: 'White', composition: '', stretch: 'low', cut: 'standard', hem_type: 'straight', wash_state: '', is_reference: 0, is_seed: 0, overall: null, feedback: '{}', notes: '', source_outcome_id: id(9), created_at: at, updated_at: at },
      ],
      garment_measurements: [{ garment_id: id(2), field: 'chest', cm: 52, original_value: 52, ...measurement, method: 'flat_rested', wash_state: 'Washed', source: 'Own tape', updated_at: at }],
      wear_logs: [{ id: id(3), garment_id: id(2), worn_on: '2026-02-03', ratings: '{"chest":0}', overall: 8, movement: '', ride_up: 0, notes: 'Dinner', created_at: at }],
      wash_logs: [{ id: id(4), garment_id: 'old-tee', washed_on: '2026-02-04', method: 'Cold', notes: '', created_at: at }],
      photos: [{ id: id(5), garment_id: id(2), file_name: 'front.jpg', mime: 'image/jpeg', bytes: picture.byteLength, caption: 'Front', created_at: at }],
      products: [{ id: id(6), canonical_url: 'https://shop.example/tee', retailer: 'generic', brand: 'Shop', title: 'Page tee', reference: '', category: 'tshirt', country: 'US', currency: 'USD', composition: '100% cotton', stretch: 'low', cut: 'standard', hem_type: 'straight', fit_text: '', image_url: null, edited: '["stretch"]', import_notes: '["One table could not be read."]', notes: 'Wait for a sale', fetched_at: at, created_at: at, updated_at: at }],
      product_evidence: [{ id: id(7), product_id: id(6), field: 'composition', value: '100% cotton', excerpt: '100% cotton', source_url: 'https://shop.example/tee', reliability: 'retailer_product', country: 'US', fetched_at: at }],
      product_variants: [{ id: id(8), product_id: id(6), colour: 'Navy', size: 'M', price: 40, currency: 'USD', availability: 'in_stock', note: '', source_url: 'https://shop.example/tee', fetched_at: at }],
      product_measurements: [{ id: id(10), product_id: id(6), size: 'M', field: 'chest', cm: 51, original_value: 51, ...measurement, method: 'unstated', origin: 'manual', chosen: 1, excerpt: '', source_url: '', country: 'US', fetched_at: at }],
      product_body_ranges: [],
      predictions: [{ id: id(11), product_id: id(6), product_title: 'Shop Page tee', size: 'M', colour: '', engine_version: '0.9.0', settings_version: 2, input: JSON.stringify({ garment: { id: 'M', label: 'M', category: 'tshirt', stretch: 'low', cut: 'standard', hemType: 'straight', composition: '100% cotton', measurements: { chest: { cm: 51, method: 'unstated', landmark: 'same', reliability: 'manual' } }, conflicts: [] }, context: {} }), result: JSON.stringify(result), created_at: at }],
      shortlist: [{ id: id(12), product_id: id(6), size: 'M', colour: '', prediction_id: id(11), note: 'For spring', created_at: at }],
      comparisons: [{ id: id(13), name: 'Two tees', product_a: id(6), size_a: 'M', prediction_a: id(11), product_b: id(6), size_b: 'M', prediction_b: id(11), garment_id: id(2), created_at: at }],
      outcomes: [{ id: id(9), prediction_id: id(11), product_id: id(6), product_title: 'Shop Page tee', size: 'M', garment_id: 'old-tee', decision: 'kept', happened_on: '2026-02-10', ratings: '{"waist":1}', overall: 8, movement: '', ride_up: null, notes: '', predicted_first: 1, created_at: at, colour: 'White' }],
      settings_versions: [
        { version: 1, parent: null, reason: 'Starting assumptions', settings: JSON.stringify(defaultSettings), created_at: at },
        { version: 2, parent: 1, reason: 'Mine', settings: JSON.stringify({ ...defaultSettings, strongScore: 88 }), created_at: at },
      ],
      suggestion_decisions: [{ id: 'waist-low-44.5-47', decision: 'dismissed', suggestion: '{"id":"waist-low-44.5-47"}', settings_version: null, decided_at: at }],
    },
    photos: [{ file: 'front.jpg', base64: Buffer.from(picture).toString('base64') }], photosLeftOut: 0,
  };
}
