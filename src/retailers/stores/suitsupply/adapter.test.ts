import { expect, test } from 'vitest';
import { adapterFor } from '@/retailers';

const url = 'https://suitsupply.com/en-us/men/t-shirts/invented-tee/X0000.html';
const adapter = adapterFor(new URL(url));
test('Suitsupply is never asked for a page, and the open page is read under its own label', () => {
  expect([adapter.id, adapter.read, adapter.discover]).toEqual(['suitsupply', undefined, undefined]);
  // Invented product data in the public schema.org format. No real Suitsupply page has been seen.
  const p = adapter.parse([{ url, kind: 'page', text: `<script type="application/ld+json">{"@type":"Product","name":"Invented crew tee","color":"navy","size":"M","material":"100% cotton","offers":{"@type":"Offer","price":"58.00","priceCurrency":"USD","availability":"https://schema.org/InStock"}}</script>` }], url, '2026-12-16T12:00:00.000Z');
  expect(p).toMatchObject({ retailer: 'suitsupply', brand: 'Suitsupply', title: 'Invented crew tee', composition: '100% cotton', measurements: [] });
  expect(p.variants).toEqual([expect.objectContaining({ size: 'M', colour: 'Navy', price: 58, currency: 'USD', availability: 'in_stock' })]);
});
