import { expect, test } from 'vitest';
import { adapterFor } from '@/retailers';

const url = 'https://www.cos.com/en-us/men/menswear/tshirts/product/invented-tee-1234567001';
const adapter = adapterFor(new URL(url));
test('COS is never asked for a page, and the open page is read under its own label', () => {
  expect([adapter.id, adapter.read, adapter.discover]).toEqual(['cos', undefined, undefined]);
  // Invented product data in the public schema.org format. No real COS page has been seen.
  const p = adapter.parse([{ url, kind: 'page', text: `<script type="application/ld+json">{"@type":"Product","name":"Invented boxy tee","color":"white","size":"M","material":"100% cotton","offers":{"@type":"Offer","price":"35.00","priceCurrency":"USD","availability":"https://schema.org/OutOfStock"}}</script>` }], url, '2026-12-16T12:00:00.000Z');
  expect(p).toMatchObject({ retailer: 'cos', brand: 'COS', title: 'Invented boxy tee', composition: '100% cotton', measurements: [] });
  expect(p.variants).toEqual([expect.objectContaining({ size: 'M', colour: 'White', price: 35, currency: 'USD', availability: 'out_of_stock' })]);
});
