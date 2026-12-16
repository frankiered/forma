import { describe, expect, test } from 'vitest';
import { rankSizes } from '@/engine/rank';
import { parseChart, readLabel, type ChartOptions } from '@/server/import/chart';
import { compositionFrom } from '@/server/import/facts';
import { importUrl } from '@/server/import/importUrl';
import type { Net } from '@/server/net/net';
import { CTX, garment } from '../fixtures/garments';
import { genericPage } from '../fixtures/retailers';

const read = (text: string, size: string, field: string, o: ChartOptions = {}) => parseChart(text, o).measurements.find((m) => m.size === size && m.field === field)?.cm;
const page = (html: string, finalUrl?: string): Net => ({
  get: async (url: string) => ({ url: finalUrl ?? url, status: 200, contentType: 'text/html', text: html, bytes: Buffer.from(html), fetchedAt: '2026-01-02T00:00:00.000Z' }),
});

describe('a blank corner never shifts the columns', () => {
  const flat = 'Garment measured flat, cm\n';
  test.each([
    ['tabs', '\tS\tM\tL\nChest\t50\t52\t54'],
    ['wide spaces', '       S    M    L\nChest  50   52   54'],
    ['single spaces', 'S M L\nChest 50 52 54'],
    ['pipes', '| | S | M | L |\n|---|---|---|---|\n| Chest | 50 | 52 | 54 |'],
    ['commas', ',S,M,L\nChest,50,52,54'],
  ])('%s, sizes across the top', (_, table) => {
    expect([read(flat + table, 'S', 'chest'), read(flat + table, 'M', 'chest'), read(flat + table, 'L', 'chest')]).toEqual([50, 52, 54]);
  });
  test.each([['tabs', '\tChest\tFront length\nS\t50\t66\nM\t52\t68'], ['wide spaces', '   Chest  Front length\nS  50     66\nM  52     68']])('%s, sizes down the side', (_, table) => {
    expect([read(flat + table, 'M', 'chest'), read(flat + table, 'M', 'frontLength')]).toEqual([52, 68]);
  });
  test('a table indented as a whole still reads', () => expect(read(`${flat}\tSize\tS\tM\n\tChest\t50\t52`, 'M', 'chest')).toBe(52));
  test('a row that does not line up with the sizes is refused, not shifted', () => {
    const r = parseChart(`${flat}Size\tS\tM\nChest\t50\t52\t54\nHem\t48\t49`);
    expect(r.measurements.map((m) => m.field)).toEqual(['hem', 'hem']);
    expect(r.rejected[0]!.why).toMatch(/line up/i);
  });
});

describe('wording that must not be mistaken for a measurement rule', () => {
  test('garment-dyed does not turn a body chart into a garment chart', () => {
    const r = parseChart('Garment-dyed cotton. Size chart in inches\nSize\tChest\nS\t38\nM\t40\nL\t42');
    expect(r.measurements).toEqual([]);
    expect(r.questions).toContain('kind');
  });
  test.each(['For full circumference multiply by 2', 'Multiply by two to get the circumference'])('"%s" means the numbers are already flat', (note) => {
    const text = `Measured flat, cm. ${note}.\nSize\tChest\tSleeve opening\nM\t52\t18\nXXL\t72\t21`;
    expect([read(text, 'M', 'chest'), read(text, 'M', 'sleeveOpening'), read(text, 'XXL', 'chest')]).toEqual([52, 18, 72]);
  });
  test.each(['Widths have been multiplied by two', 'Values are calculated by multiplying the flat width by two'])('"%s" means the numbers are doubled', (note) => {
    expect(read(`cm. ${note}.\nSize\tChest\nM\t104`, 'M', 'chest')).toBe(52);
  });
  test.each(['Model is 188 cm and wears size M', 'Height: 188cm', 'Allow 2 cm tolerance'])('"%s" does not set the unit', (note) => {
    const r = parseChart(`Garment measured flat. ${note}.\nSize\tSleeve length\tSleeve opening\nM\t8.5\t8`);
    expect(r.questions).toContain('unit');
    expect(r.measurements).toEqual([]);
  });
  test('a plain statement still sets the unit beside a model height', () => {
    expect(read('Garment measured flat. Measurements in inches. Model is 188 cm.\nSize\tChest\nM\t20', 'M', 'chest')).toBe(50.8);
  });
});

describe('labels', () => {
  test.each([
    ['Length from shoulder', 'frontLength'], ['Body length (from shoulder)', 'frontLength'], ['Shoulder width', 'shoulder'], ['Shoulder', 'shoulder'],
    ['Sleeve circumference', 'upperSleeve'], ['Sleeve length', 'sleeveLength'], ['Sleeve', 'sleeveLength'], ['Short sleeve', 'sleeveLength'], ['Sleeve (cm)', 'sleeveLength'], ['Sleeve opening', 'sleeveOpening'],
  ])('%s is %s', (label, field) => expect(readLabel(label)?.field).toBe(field));
  test('an unfamiliar sleeve measurement is refused instead of called the length', () => expect(readLabel('Sleeve cap height')).toBeNull());
});

describe('page facts', () => {
  const url = 'https://shop.example/tee';
  test('fibres listed without commas are all kept', () => expect(compositionFrom('95% Cotton 5% Elastane')).toBe('95% Cotton 5% Elastane'));
  test('a chart that needs an answer leaves a note on the product', async () => {
    const r = await importUrl(page(genericPage('<h2>Garment measurements</h2><table><tr><th>Size</th><th>Chest width</th></tr><tr><td>M</td><td>51</td></tr></table>')), url);
    if (r.status !== 'ok') throw new Error(r.status);
    expect(r.product.measurements).toEqual([]);
    expect(r.product.notes.join(' ')).toMatch(/size chart.*(inches or centimeters)/i);
  });
  test('several offers for a list of sizes are not spread over every size', async () => {
    const ld = (offers: unknown) => `<html><head><script type="application/ld+json">${JSON.stringify({ '@type': 'Product', name: 'Tee', color: 'Navy', size: ['S', 'M', 'L'], offers })}</script></head><body></body></html>`;
    const sizeless = await importUrl(page(ld([{ '@type': 'Offer', price: 20, priceCurrency: 'USD', availability: 'OutOfStock' }, { '@type': 'Offer', price: 30, priceCurrency: 'USD', availability: 'InStock' }, { '@type': 'Offer', price: 30, priceCurrency: 'USD', availability: 'InStock' }])), url);
    if (sizeless.status !== 'ok') throw new Error(sizeless.status);
    expect(sizeless.product.variants.map((v) => [v.size, v.price, v.availability])).toEqual([['S', null, 'unknown'], ['M', null, 'unknown'], ['L', null, 'unknown']]);
    const named = await importUrl(page(ld([{ '@type': 'Offer', price: 20, priceCurrency: 'USD', availability: 'OutOfStock', itemOffered: { size: 'S' } }, { '@type': 'Offer', price: 30, priceCurrency: 'USD', availability: 'InStock', size: 'M' }])), url);
    if (named.status !== 'ok') throw new Error(named.status);
    expect(named.product.variants.map((v) => [v.size, v.price, v.availability])).toEqual([['S', 20, 'out_of_stock'], ['M', 30, 'in_stock'], ['L', null, 'unknown']]);
  });
  test('a link that leads to another product reports where it ended', async () => {
    const r = await importUrl(page(genericPage(''), 'https://shop.example/new-tee'), url);
    expect(r.status === 'ok' && r.product.url).toBe('https://shop.example/new-tee');
  });
});

describe('a size that restricts the chest or shoulders', () => {
  const size = (id: string, v: Parameters<typeof garment>[0]) => garment(v, { id, label: id });
  test('cannot pass one with better chest and shoulders, even when that one is loose below', () => {
    const r = rankSizes([
      size('S', { shoulder: 41, chest: 48.4, waist: 46, hem: 46.5, frontLength: 64.5, sleeveLength: 20.5 }),
      size('M', { shoulder: 43, chest: 51, waist: 52, hem: 52, frontLength: 64.5, sleeveLength: 20.5 }),
    ], CTX);
    const by = (id: string) => r.sizes.find((s) => s.id === id)!;
    expect(by('S').commonScore!).toBeGreaterThan(by('M').commonScore!);
    expect(by('S').restricted).toBe('caution');
    expect(by('M').commonScore!).toBeLessThan(CTX.settings.tryFirstScore);
    expect(r.closest).toBe('M');
    expect(r.notes.join(' ')).toMatch(/S .*(chest|shoulder)/i);
  });
  test('still beats one whose chest and shoulders are further out on the loose side', () => {
    const r = rankSizes([size('M', { shoulder: 41.8, chest: 49.8, waist: 46, hem: 46.5 }), size('XL', { shoulder: 50, chest: 60, waist: 58, hem: 58 })], CTX);
    expect(r.closest).toBe('M');
  });
});
