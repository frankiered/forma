// Invented product. The structure copies what the shop's product page carries: one schema.org Product, meta tags,
// and two size tables (inches, then centimeters) inside the size guide.
const row = (cells: string[], tag = 'td') => `<tr class="sizeGuideTable__row">${cells.map((c) => `<${tag} class="sizeGuideTable__cell"> ${c} </${tag}>`).join('')}</tr>`;
const photos = row(['', '', '', '', '', '']);
const head = photos + row(['IT (Zegna Size)', 'INT', 'chest', 'waist', 'hip', 'us', 'uk'], 'th');
const inches = '<template>' + [row(['44', 'XS', '33-35', '29-30', '35-36', '34', '34']), row(['50', 'M', '38-40', '33-35', '40-41', '40', '40'])].join('') + '</template>';
const cm = '<template>' + [row(['44', 'XS', '84-89', '74-76', '89-91', '34', '34']), row(['50', 'M', '97-102', '84-89', '102-104', '40', '40'])].join('') + '</template>';

export const page = (price: string | null = '210.0') => `<!DOCTYPE html><html><head>
<meta name="productCode" content="11112222"/><meta name="productFmc" content="UXX00A0-A00-X00"/>
<meta name="price" content="${price ?? ''}"/><meta name="category" content="TSHIRT"/><meta name="brand" content="Zegna"/>
<meta property="og:title" content="Sand Test Cotton T-shirt FW99 11112222 | Zegna US"/>
<script type="application/ld+json">{"@context":"https://schema.org","@type":"Product","name":"Sand Test Cotton T-shirt",
${price ? `"offers":{"@type":"Offer","price":"${price}","priceCurrency":"USD"},` : ''}"brand":{"@type":"Brand","name":"Zegna"},
"description":"A short-sleeved crewneck in 100% cotton with a ribbed hem.","image":"https://img.example.test/sand-tee?wid=2250","gtin":"","sku":"11112222"}</script>
<script type="application/ld+json">{"@context":"https://schema.org","@type":"BreadcrumbList","itemListElement":[]}</script>
</head><body><h1>Sand Test Cotton T-shirt</h1>
<section class="sizeGuide"><h5 class="sizeGuide__title">Size guide</h5><p class="sizeGuide__subTitle">This is an approximate conversion table.</p>
<div :class="{'sizeGuide__content--active' : sizeconversion === 'in-1'}" class="sizeGuide__content "><table class="sizeGuide__table">${head}${inches}</table></div>
<div :class="{'sizeGuide__content--active' : sizeconversion === 'cm-1'}" class="sizeGuide__content "><table class="sizeGuide__table">${head}${cm}</table></div>
</section></body></html>`;

export const sitemap = `<?xml version="1.0"?><urlset>
<url><loc>https://www.zegna.com/us-en/ready-to-wear/t-shirts/product.sand-test-cotton-t-shirt.11112222/</loc></url>
<url><loc>https://www.zegna.com/us-en/ready-to-wear/t-shirts/product.navy-test-cotton-t-shirt.11112223/</loc></url>
<url><loc>https://www.zegna.com/us-en/shoes/sneakers/product.white-test-sneakers.11112224/</loc></url>
<url><loc>https://www.zegna.com/it-it/abbigliamento/t-shirt/product.maglietta-sabbia.11112222/</loc></url>
</urlset>`;

/** One entry of the shop's public list. */
export const entry = (code: string, name: string, over: Record<string, unknown> = {}) => ({
  productCode: code, brand: 'Zegna', name, pdpUrl: `/us-en/ready-to-wear/sweaters/product.${name.toLowerCase().replaceAll(' ', '-')}.${code}/`, images: { default: `https://img.example.test/${code}?wid=2250` },
  purchasePrice: '$1950.00', discountPrice: '', outOfStock: false, productSkus: [{ size: '48', stockOnline: '2' }, { size: '50', stockOnline: '0' }, { size: '52' }], ...over,
});
export const list = (elements: unknown[], totalProducts = elements.length) => JSON.stringify({ pageNumber: 0, numberProductsForPagination: 40, totalProducts, listElements: elements });
