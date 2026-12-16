// Invented page that copies the structure of a Massimo Dutti product page. Nothing here is real.
const ld = (data: unknown) => `<script type="application/ld+json">${JSON.stringify(data)}</script>`;
export const massimoGuide = (size: string, rows: [string, string][]) => `
<div role="radiogroup" class="size-guide-sizes">${['S', 'M'].map((s) => `<button role="radio" aria-checked="${s === size}"><span> ${s} </span></button>`).join('')}</div>
${rows.map(([l, v]) => `<div class="size-guide-table__row"><div class="size-guide-table__label"><h2>${l}</h2></div><div><div class="size-guide-table__cell"><span>${v}</span> cm</div></div></div>`).join('')}
<p>The contours have been calculated by measuring the garment flat and multiplying each measurement by two.</p>`;
export const massimoFixture = (guide = '', button = 'ADD SIZE S TO BAG') => `<html><head>${ld({
  '@type': 'ProductGroup', name: 'Demo pique polo shirt', url: 'https://www.massimodutti.com/us/demo-polo-l77', brand: { name: 'Massimo Dutti' },
  hasVariant: [
    { '@type': 'Product', color: 'ECRU', size: ['S', 'M'], offers: { priceCurrency: 'USD', price: 69.9, availability: 'https://schema.org/InStock' } },
    { '@type': 'Product', color: 'BLACK', size: ['S', 'M'], offers: { priceCurrency: 'USD', price: 69.9, availability: 'https://schema.org/OutOfStock' } },
  ],
})}</head><body><h1>Demo pique polo shirt</h1><div>Ref. 0123/456</div><button>${button}</button><p>Polo shirt made of cotton piqué.</p>${guide}</body></html>`;
