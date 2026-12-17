import { describe, expect, test } from 'vitest';
import { adapterFor } from '@/retailers';
import { parseChart } from '@/server/import/chart';
import { compositionFrom, cutFrom, hemFrom } from '@/server/import/facts';
import { importUrl } from '@/server/import/importUrl';
import { FetchProblem, type Net } from '@/server/net/net';
import { buckHub, buckMarkdown, buckPageData, genericPage, massimoPage, massimoPanel, zaraPage, zaraTable } from '../fixtures/retailers';

const at = '2026-01-02T00:00:00.000Z';
const fakeNet = (pages: Record<string, string>): Net & { calls: string[] } => {
  const calls: string[] = [];
  return {
    calls,
    get: async (url: string) => {
      calls.push(url);
      if (pages[url] === undefined) throw new FetchProblem('not_found', 'No page');
      return { url, status: 200, contentType: 'text/html', text: pages[url]!, bytes: Buffer.from(pages[url]!), fetchedAt: at };
    },
  };
};
const cell = (p: { measurements: { size: string; field: string }[] }, size: string, field: string) =>
  p.measurements.find((m) => m.size === size && m.field === field) as unknown as { cm: number; originalValue: number; originalUnit: string; method: string; landmark: string; reliability: string; excerpt: string } | undefined;

describe('size charts', () => {
  const flat = 'Garment measured flat, in cm\nSize\tChest\tShoulder width\tBack length\nS\t49\t42\t68\nM\t51,5\t43.5\t70';
  test('reads a pasted table with sizes down the side', () => {
    const r = parseChart(flat);
    expect(r.questions).toEqual([]);
    expect(cell(r, 'M', 'chest')).toMatchObject({ cm: 51.5, method: 'flat_retailer', reliability: 'manual' });
    expect(cell(r, 'M', 'backLength')!.cm).toBe(70);
    expect(cell(r, 'M', 'frontLength')).toBeUndefined();
  });
  test('reads a table with sizes across the top, markdown and wide spaces', () => {
    expect(cell(parseChart('Garment, cm\n| Zone | S | M |\n|---|---|---|\n| Hem width | 46 | 48 |'), 'M', 'hem')!.cm).toBe(48);
    expect(cell(parseChart('Laid flat, inches\nSize   S     M\nPit to pit   19 1/2   20 1/2'), 'M', 'chest')!.cm).toBeCloseTo(52.07, 5);
  });
  test('asks for the unit instead of guessing', () => {
    const r = parseChart('Garment measured flat\nSize\tChest\nM\t51');
    expect(r.questions).toContain('unit');
    expect(r.measurements).toEqual([]);
    expect(cell(parseChart('Garment measured flat\nSize\tChest\nM\t51', { unit: 'cm' }), 'M', 'chest')!.cm).toBe(51);
  });
  test('asks whether a large unlabelled chest is a body or a garment', () => {
    const text = 'cm\nSize\tChest\nM\t100';
    expect(parseChart(text)).toMatchObject({ questions: ['kind'], measurements: [], bodyRanges: [] });
    expect(cell(parseChart(text, { kind: 'garment_loop' }), 'M', 'chest')).toMatchObject({ cm: 50, originalValue: 100, method: 'circumference_halved' });
    expect(parseChart(text, { kind: 'body' }).bodyRanges[0]).toMatchObject({ size: 'M', measure: 'chest', minCm: 100, maxCm: 100 });
  });
  test('a chart of ranges describes bodies, never garments', () => {
    const r = parseChart('Inches\nSize\tChest\tWaist\nS\t35-37\t29-31\nM\t38-40\t32-34');
    expect(r.measurements).toEqual([]);
    expect(r.bodyRanges).toHaveLength(4);
    expect(r.bodyRanges.find((b) => b.size === 'M' && b.measure === 'chest')).toMatchObject({ minCm: 96.52, maxCm: 101.6 });
  });
  test('doubled contours are halved while shoulder and lengths are left alone', () => {
    const r = parseChart('cm. The contours have been calculated by measuring the garment flat and multiplying each measurement by two.\nSize\tChest\tShoulder width\tSleeve length\nM\t104\t44\t20');
    expect(cell(r, 'M', 'chest')!.cm).toBe(52);
    expect(cell(r, 'M', 'shoulder')!.cm).toBe(44);
    expect(cell(r, 'M', 'sleeveLength')!.cm).toBe(20);
  });
  test('one row is read one way, also where its small sizes alone would look flat', () => {
    const r = parseChart('Garment measurements in inches\nSize\tWaist\nXS\t28.5\nS\t30.5\nM\t32.5');
    expect(r.measurements.map((m) => [m.size, m.cm])).toEqual([['XS', 36.195], ['S', 38.735], ['M', 41.275]]);
    const wide = parseChart('Garment measurements in cm\nSize\tChest\nS\t50\nXL\t62\n5XL\t77');
    expect(wide.measurements.map((m) => [m.size, m.cm])).toEqual([['S', 50], ['XL', 62], ['5XL', 77]]);
  });
  test('label and value pairs need a size', () => {
    const text = 'Garment measured flat\nCHEST\n52 cm\nHEM: 49 cm';
    expect(parseChart(text).questions).toContain('size');
    const r = parseChart(text, { size: 'M' });
    expect(cell(r, 'M', 'chest')!.cm).toBe(52);
    expect(cell(r, 'M', 'hem')!.cm).toBe(49);
  });
  test('rejects impossible values and sizes the product does not come in', () => {
    const r = parseChart('Garment flat cm\nSize\tShoulder\tChest\nM\t430\t51\nXXS\t40\t46', { knownSizes: ['S', 'M'] });
    expect(r.measurements).toHaveLength(1);
    expect(r.rejected.map((x) => x.why).join(' ')).toMatch(/not a plausible/i);
    expect(r.rejected.map((x) => x.why).join(' ')).toMatch(/not sold/i);
  });
  test('rejects a chart for another colour', () => {
    const r = parseChart('Garment flat cm. Colour: White\nSize\tChest\nM\t51', { colour: 'Navy' });
    expect(r.measurements).toEqual([]);
    expect(r.rejected[0]!.why).toMatch(/white/i);
  });
  test('a plain length keeps an unconfirmed measuring point', () => {
    expect(cell(parseChart('Garment flat cm\nSize\tLength\nM\t70'), 'M', 'frontLength')!.landmark).toBe('unknown');
    expect(cell(parseChart('Garment flat cm\nSize\tSleeve from center back\nM\t45'), 'M', 'sleeveLength')!.landmark).toBe('different');
  });
  test('empty cells and dashes stay missing', () => {
    const r = parseChart('Garment flat cm\nSize\tChest\tHem\nM\t51\t-\nL\t\t50');
    expect(r.measurements).toHaveLength(2);
  });
});

describe('facts from text', () => {
  test.each([['Signature curved hem', 'curved'], ['Straight hem', 'straight'], ['side vents', 'split'], ['Soft tee', 'unknown'], ['curved hem, straight hem', 'unknown']])('%s is %s', (t, hem) => expect(hemFrom(t)).toBe(hem));
  test.each([['Raglan tee', 'unusual'], ['a dropped shoulder', 'unusual'], ['Sleeveless top', 'unusual'], ['Oversized tee', 'standard'], ['Long sleeve tee', 'standard'], ['Slim fit', 'standard']])('%s cut is %s', (t, cut) => expect(cutFrom(t)).toBe(cut));
  test('reads composition without turning it into stretch', () => expect(compositionFrom('Made of 95% cotton, 5% elastane jersey')).toBe('95% cotton, 5% elastane'));
});

describe('Zara', () => {
  const url = 'https://www.zara.com/us/en/test-tee-p01.html?v1=5';
  const adapter = adapterFor(new URL(url));
  const parse = (html: string) => adapter.parse([{ url, text: html, kind: 'page' }], adapter.canonical(new URL(url)), at);
  test('reads variants, price, stock and composition', () => {
    const p = parse(zaraPage());
    expect(p).toMatchObject({ title: 'TEST TEE', brand: 'ZARA', currency: 'USD', country: 'US', composition: '94% cotton, 6% elastane', url: 'https://www.zara.com/us/en/test-tee-p01.html' });
    expect(p.variants.find((v) => v.colour === 'Navy Blue' && v.size === 'M')).toMatchObject({ price: 25.9, availability: 'out_of_stock' });
    expect(p.measurements).toEqual([]);
  });
  test('reads the flat table and does not halve the arm, whatever it is called', () => {
    const p = parse(zaraPage(zaraTable('cm')));
    expect(cell(p, 'M', 'chest')).toMatchObject({ cm: 47, method: 'flat_retailer', reliability: 'retailer_product' });
    expect(cell(p, 'M', 'upperSleeve')!.cm).toBe(17);
    expect(cell(p, 'M', 'shoulder')).toMatchObject({ cm: 43.5, landmark: 'unknown' });
    expect(cell(p, 'M', 'waist')).toBeUndefined();
    expect(p.evidence.some((e) => e.field === 'composition' && e.excerpt)).toBe(true);
  });
  test('follows the selected unit', () => expect(cell(parse(zaraPage(zaraTable('in'))), 'M', 'chest')).toMatchObject({ originalUnit: 'in', originalValue: 18.5 }));
});

describe('Massimo Dutti', () => {
  const url = 'https://www.massimodutti.com/us/test-l01';
  const adapter = adapterFor(new URL(url));
  const panel = (size: string, chest: string) => massimoPanel(size, [['CHEST/BUST', chest], ['SHOULDER WIDTH', '44'], ['BACK LENGTH', '68'], ['SLEEVE LENGTH', '19']]);
  test('halves the doubled chest only, one size at a time', () => {
    const p = adapter.parse([{ url, text: massimoPage(panel('S', '100')), kind: 'page' }, { url, text: massimoPage(panel('M', '104')), kind: 'page' }], url, at);
    expect(cell(p, 'S', 'chest')).toMatchObject({ cm: 50, originalValue: 100, method: 'circumference_halved' });
    expect(cell(p, 'M', 'chest')!.cm).toBe(52);
    expect(cell(p, 'M', 'shoulder')!.cm).toBe(44);
    expect(cell(p, 'M', 'backLength')!.cm).toBe(68);
  });
  test('stock listed per colour is not claimed per size', () => {
    const p = adapter.parse([{ url, text: massimoPage(), kind: 'page' }], url, at);
    expect(p.variants.find((v) => v.colour === 'White' && v.size === 'M')).toMatchObject({ availability: 'unknown', price: 55 });
    expect(p.variants.find((v) => v.colour === 'White')!.note).toMatch(/not by size/i);
    expect(p.variants.find((v) => v.colour === 'Navy Blue')!.availability).toBe('out_of_stock');
  });
  test('a page that says sold out while its data says in stock is reported as a conflict', () => {
    const p = adapter.parse([{ url, text: massimoPage('', 'OUT OF STOCK - SEE SIMILAR'), kind: 'page' }], url, at);
    const white = p.variants.filter((v) => v.colour === 'White');
    expect(white.every((v) => v.availability === 'unknown' && /out of stock/i.test(v.note))).toBe(true);
    expect(p.notes.join(' ')).toMatch(/disagree/i);
  });
});

describe('Buck Mason', () => {
  const b = 'https://www.buckmason.com';
  test('reads the published Markdown and the garment sheet', async () => {
    const net = fakeNet({ [`${b}/products/navy-test-tee.md`]: buckMarkdown, [`${b}/page-data/products/navy-test-tee/page-data.json`]: buckPageData });
    const r = await importUrl(net, `${b}/products/navy-test-tee?utm_source=x`);
    if (r.status !== 'ok') throw new Error(r.status);
    const p = r.product;
    expect(p).toMatchObject({ title: 'Navy Test Curved Hem Tee', brand: 'Buck Mason', hemType: 'curved', cut: 'standard', composition: '100% pima cotton', url: `${b}/products/navy-test-tee` });
    expect(p.variants).toContainEqual(expect.objectContaining({ colour: 'Navy', size: 'L', availability: 'out_of_stock', price: 44 }));
    expect(cell(p, 'M', 'chest')).toMatchObject({ originalValue: 20.5, originalUnit: 'in', method: 'flat_retailer', reliability: 'retailer_product' });
    expect(cell(p, 'M', 'frontLength')!.landmark).toBe('unknown');
    expect(p.bodyRanges).toContainEqual(expect.objectContaining({ size: 'M', measure: 'chest' }));
    expect(p.rejected.some((x) => /XXL/.test(x.what))).toBe(true);
    expect(net.calls).toHaveLength(2);
  });
  test('still imports when the measurement sheet is missing', async () => {
    const r = await importUrl(fakeNet({ [`${b}/products/navy-test-tee.md`]: buckMarkdown }), `${b}/products/navy-test-tee`);
    expect(r.status === 'ok' && r.product.measurements).toEqual([]);
  });
  test('a product line page lists colours without claiming stock by size', async () => {
    const r = await importUrl(fakeNet({ [`${b}/products/test-tee.md`]: buckHub }), `${b}/products/test-tee`);
    if (r.status !== 'ok') throw new Error(r.status);
    expect(r.product.variants.find((v) => v.colour === 'Navy' && v.size === 'M')!.availability).toBe('unknown');
    expect(r.product.variants.find((v) => v.colour === 'White')!.availability).toBe('out_of_stock');
  });
});

describe('any other shop', () => {
  const url = 'https://shop.example/tee';
  const run = (html: string) => importUrl(fakeNet({ [url]: html }), url);
  test('reads structured data and a visible garment table', async () => {
    const r = await run(genericPage('<h2>Garment measurements (cm)</h2><table><tr><th>Size</th><th>Chest width</th><th>Hem width</th></tr><tr><td>M</td><td>51</td><td>49</td></tr></table>'));
    if (r.status !== 'ok') throw new Error(r.status);
    expect(r.product).toMatchObject({ title: 'Plain Tee', brand: 'Example Co', hemType: 'straight', composition: '100% cotton' });
    expect(r.product.variants[0]).toMatchObject({ colour: 'Navy', price: 39.5, availability: 'in_stock' });
    expect(cell(r.product, 'M', 'hem')!.cm).toBe(49);
  });
  test('a brand-wide size guide is marked as such', async () => {
    const r = await run(genericPage('<h2>Size guide: how our T-shirts measure, garment flat (cm)</h2><table><tr><th>Size</th><th>Chest width</th></tr><tr><td>M</td><td>51</td></tr></table>'));
    expect(r.status === 'ok' && cell(r.product, 'M', 'chest')!.reliability).toBe('retailer_generic');
  });
  test('two tables that disagree both survive as evidence', async () => {
    const t = (v: number) => `<h3>Garment measurements cm</h3><table><tr><th>Size</th><th>Chest</th></tr><tr><td>M</td><td>${v}</td></tr></table>`;
    const r = await run(genericPage(t(50) + t(54)));
    expect(r.status === 'ok' && r.product.measurements.map((m) => m.cm)).toEqual([50, 54]);
  });
  test('markup in product names arrives as plain text', async () => {
    const r = await run(genericPage('', { name: '<img src=x onerror=alert(1)>Tee' }));
    expect(r.status === 'ok' && r.product.title).toBe('Tee');
  });
  test('a page that is not a product says so', async () => expect((await run('<html><body>Our story</body></html>')).status).toBe('not_a_product'));
  test('broken structured data is ignored', async () => {
    const r = await run('<html><head><script type="application/ld+json">{bad</script><meta property="og:type" content="product"><meta property="og:title" content="Tee"></head></html>');
    expect(r.status === 'ok' && r.product.title).toBe('Tee');
  });
});

test.each(['https://www.zara.com/us/en/a-p1.html', 'https://www.massimodutti.com/us/a-l1'])('%s asks for the browser without sending a request', async (url) => {
  const net = fakeNet({});
  expect((await importUrl(net, url)).status).toBe('needs_browser');
  expect(net.calls).toEqual([]);
});
test('lookalike hosts do not get a retailer adapter', () => {
  expect(adapterFor(new URL('https://www.zara.com.evil.example/us/en/a-p1.html')).id).toBe('generic');
  expect(adapterFor(new URL('https://notbuckmason.com/products/a')).id).toBe('generic');
});
