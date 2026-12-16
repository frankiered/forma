import { describe, expect, test } from 'vitest';
import { STORE_MANIFESTS } from '@/retailers';
import type { StoreManifest } from '@/retailers/contract';
import { coverageReport, disputes, type CloudRead, type EvidenceCheck } from '@/retailers/coverage';

const at = '2026-12-16T10:00:00.000Z';
const good: EvidenceCheck = { url: 'https://shop.example/tee', at, method: 'http', ok: true, title: 'Plain tee', sizes: ['S', 'M'], prices: [40], stockKnown: true, measurements: ['M halfChest 54 cm (garment_flat, Chest 54)'], bodyChartSizes: [], notes: [] };
const store = (status: Record<string, string>, extra: Partial<StoreManifest> = {}): StoreManifest => ({
  ...STORE_MANIFESTS[0]!, id: 'example', name: 'Example', ...extra,
  capabilities: Object.fromEntries(['discovery', 'import', 'sizes', 'availability', 'measurements'].map((c) => [c, { status: status[c] ?? 'untested', note: 'A note that says why.', checkedAt: '2026-12-16' }])) as StoreManifest['capabilities'],
});

describe('a store cannot claim more than it showed', () => {
  test('verified needs a real page that gave that answer', () => {
    const claims = store({ import: 'verified', sizes: 'verified', availability: 'verified', measurements: 'verified' });
    expect(disputes(claims, [good])).toEqual([]);
    expect(disputes(claims, [])).toHaveLength(4);
    expect(disputes(claims, [{ ...good, ok: false, code: 'blocked' }])).toHaveLength(4);
    expect(disputes(claims, [{ ...good, measurements: [], bodyChartSizes: ['M'] }])).toEqual(['example says measurements is verified, but no check shows it']);
    expect(disputes(claims, [{ ...good, stockKnown: false }])).toEqual(['example says availability is verified, but no check shows it']);
    expect(disputes(claims, [{ ...good, sizes: [] }])).toEqual(['example says sizes is verified, but no check shows it']);
  });
  test('weaker words need no proof', () => {
    expect(disputes(store({ import: 'partial', sizes: 'blocked', measurements: 'unavailable' }), [])).toEqual([]);
  });
});

describe('the coverage report', () => {
  const text = coverageReport([{ manifest: store({ import: 'verified', sizes: 'verified', measurements: 'unavailable' }), checks: [good] }, { manifest: store({ import: 'blocked' }, { id: 'other', name: 'Other | Shop' }), checks: [{ url: 'https://other.example/x', at, method: 'http', ok: false, code: 'blocked', message: 'Refused' }] }], '2026-12-17');
  test('counts every store once', () => {
    expect(text).toContain('| Read a product | 1 | 0 | 1 | 0 | 0 |');
    expect(text).toContain('out of 2');
  });
  test('shows the date, the address, what was recovered, and refusals', () => {
    expect(text).toContain('https://shop.example/tee');
    expect(text).toContain('title, 2 sizes, price, stock, 1 measurement');
    expect(text).toContain('refused (blocked)');
    expect(text).toContain('2026-12-16');
  });
  test('a name with a bar cannot break the table', () => expect(text).toContain('Other \\| Shop'));
});

describe('what the online service read by itself', () => {
  const read: CloudRead = { store: 'example', url: 'https://shop.example/tee', at, status: 'done', code: 'ok', seconds: 1.6, title: 'Plain tee', composition: '100% cotton', sizes: 2, priced: true, stock: false, measurements: 18 };
  const report = (cloud: CloudRead[]) => coverageReport([{ manifest: store({ import: 'verified' }), checks: [good] }, { manifest: store({ import: 'verified' }, { id: 'other', name: 'Other' }), checks: [good] }], '2026-12-17', cloud);
  test('is counted apart from checks made on a computer', () => expect(report([read, { ...read, store: 'other', status: 'failed', code: 'not_a_product', title: undefined }])).toContain('The online service itself read a product page at 1 of the 2 stores where it was tried.'));
  test('is named for each store, with what failed', () => {
    const text = report([read, { ...read, store: 'other', status: 'failed', code: 'not_a_product', title: undefined }]);
    expect(text).toContain('Online service, 2026-12-16: title, fabric, 2 sizes, price, 18 measurements, in 1.6 s');
    expect(text).toContain('Online service, 2026-12-16: nothing (not_a_product)');
  });
  test('is left out when it was never tried', () => expect(report([])).not.toContain('nline service'));
});
