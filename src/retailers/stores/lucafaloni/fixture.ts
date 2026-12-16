// Invented products. The structure copies the shop's page: schema.org data in the head, and the page data
// that the framework writes into script tags as escaped text.
const cell = (value: string) => ({ _uid: 'x', value, component: '_table_col' });
const row = (label: string, values: string[]) => ({ _uid: 'x', body: [cell(label), ...values.map(cell)], component: '_table_row' });
const head = (sizes: [string, string, string][]) => [{ _uid: 'x', value: 'INT.\nIT/EU\nUS/UK\n', component: '_table_head' }, ...sizes.map(([a, b, c]) => ({ _uid: 'x', value: `${a}\n${b}\n${c}`, component: '_table_head' }))];

export const chartItem = (uid: string, over: { rows?: ReturnType<typeof row>[]; heads?: [string, string, string][] } = {}) => ({
  _uid: 'g', caption: 'Please bear in mind the actual garment size can vary 1-2% from the size table.\nModel is 185cm and is wearing size Large.',
  table_CM: [{ _uid: 't', table: {
    tbody: over.rows ?? [row('1\nSleeve', ['20', '21', '22', '23']), row('2\nLength', ['68', '70', '72', '74']), row('3\nHalf Chest', ['50', '52', '54', '56']), row('Shoulders', ['42', '43', '44', '45'])],
    thead: head(over.heads ?? [['S', '46', '36'], ['M', '48', '38'], ['L', '50', '40'], ['2XL', '54', '44']]),
  }, component: 'size_guide_table' }],
  descriptions: [{ id: '3', text: { type: 'doc', content: [{ type: 'paragraph', content: [{ text: 'Measure the width of the chest from seam to seam, approximately one inch below the armpit seams.', type: 'text' }] }] } }],
  sizeguide_uid: uid, component: 'size-guide',
});

interface Options { guideUid?: string; guides?: ReturnType<typeof chartItem>[]; stock?: string[]; composition?: string; name?: string; colour?: string; noItems?: boolean }
export const page = (o: Options = {}) => {
  const sizes = ['S', 'M', 'L', 'XXL'];
  const stock = o.stock ?? ['yes', 'yes', 'no', 'yes'];
  const items = sizes.map((name, i) => ({ ean: ['4000000000006', '4000000000013', '4000000000020', '4000000000037'][i], item: `1-${i}`, itemTableX: i, name, sizeId: `${i}`, sku: `TST${i}`, stock: stock[i] }));
  const guide = o.guideUid ?? 'tees-guide';
  const description = `<p>A sample tee.</p><ul><li>${o.composition ?? 'Italian cotton (85%) &amp; cashmere (15%)'}</li><li>Rounded bottom hemline</li><li>Relaxed fit</li></ul>`;
  const product = { items, material: [{ name: 'Cotton' }], name: 'T-Shirt', product_size_guide: [{ name: 'Tees + Polos (Size Guide)', uid: guide }], productSku: 'TST', relatedProducts: [{ product_size_guide: [{ uid: 'belts' }], productSku: 'BLT', items: [{ ean: '9', sku: 'BLT1', name: '90', stock: 'yes' }] }], description };
  const guides = { name: 'size-guides', content: { items: o.guides ?? [chartItem('tees-guide')] } };
  const chunks = [`1:${JSON.stringify({ product })}\n`, `2:${JSON.stringify({ shoppingClosed: false, sizeGuideData: guides })}\n`];
  const ld = {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'ProductGroup', '@id': 'https://lucafaloni.com/shop/sample-tee#productgroup', name: 'T-Shirt', productGroupID: 'TST', description: 'A sample tee made from a blend with a curved hem and a relaxed fit.', brand: { '@type': 'Brand', name: 'Luca Faloni' }, variesBy: ['https://schema.org/color', 'https://schema.org/size'] },
      {
        '@type': 'Product', name: o.name ?? 'T-Shirt - White', description: 'The combination of 85% extra-long cotton and 15% cashmere in a curved hem and a relaxed fit.', color: o.colour ?? 'White', brand: { '@type': 'Brand', name: 'Luca Faloni' },
        image: ['https://shop-images.example.net/a-full.jpg', 'https://shop-images.example.net/b-full.jpg'], sku: 'TST', gtin13: '4000000000006',
        offers: { '@type': 'Offer', priceCurrency: 'USD', price: 165, availability: 'https://schema.org/InStock', itemCondition: 'https://schema.org/NewCondition' },
      },
    ],
  };
  const push = chunks.map((c) => `<script>self.__next_f.push([1,${JSON.stringify(c)}])</script>`).join('');
  return `<html><head><script type="application/ld+json">${JSON.stringify(ld)}</script></head><body><h1>Sample</h1>${o.noItems ? '' : push}</body></html>`;
};

const card = (slug: string, label: string) => `<div data-slot="card" aria-label="${label}"><a aria-label="${label} - view product details" href="/en/us/shop/${slug}"></a></div>`;
export const listing = `<html><body>${card('white-sample-t-shirt', 'T-Shirt, Cashmere-Cotton, White')}${card('sky-blue-sample-t-shirt', 'T-Shirt, Linen Jersey, Sky Blue')}${card('light-grey-long-sleeved-sample-t-shirt', 'Long-Sleeved T-Shirt, Silk-Cotton, Light Grey')}${card('sample-polo-shirt', 'Polo Shirt, Silk-Cotton, Navy')}
<a href="/en/us/shop/linen-jersey-t-shirts">Linen</a></body></html>`;
