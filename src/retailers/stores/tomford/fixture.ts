// Invented products. The structure copies the shop's product page: a WebPage block whose mainEntity is the Product,
// a size list with one entry per size, and a listing page of product links.
const size = (n: string, out = false) => `<li class="size-attr-item c-product-detail__attr-btn js-attr-selector${out ? ' disabled' : ''}" ${out ? 'disabled' : ''}>
<span data-attr-value="${n}" class="size-value swatch-value js-attr-value ${out ? '' : 'selectable'}"> ${n} <span class="size-notavailable"> ${out ? 'Out of Stock' : ''} </span></span></li>`;

export const page = (offer = '"price":"310.00","availability":"http://schema.org/InStock"') => `<!DOCTYPE html><html><head>
<meta property="og:title" content="TEST COTTON CREW NECK"/><meta property="og:url" content="https://www.tomfordfashion.com/en-us/test-cotton-crew-neck/TTT001-AAA002-WAB.html"/>
<script type="application/ld+json">{"@context":"http://schema.org/","@type":"WebPage","name":"TEST COTTON CREW NECK","breadcrumb":{"@type":"BreadcrumbList","itemListElement":[[{"@type":"ListItem","position":1,"name":"Men"},{"@type":"ListItem","position":2,"name":"Polos & T-Shirts"},{"@type":"ListItem","position":3,"name":"T-Shirts"}]]},"mainEntity":{"@context":"http://schema.org/","@type":"Product","name":"TEST COTTON CREW NECK",
"description":"<p>A short sleeve crew neck.</p><p>Composition: 70% lyocell 30% cotton</p><p>Made in Portugal</p><p>Sample size: 48</p>","mpn":"TTT001-AAA002-WAB","sku":"TTT001-AAA002-WAB",
"image":["https://img.example.test/a_F","https://img.example.test/a_A"],"offers":{"url":{},"@type":"Offer","priceCurrency":"USD",${offer}}}}</script>
</head><body><h1 class="product-name">TEST COTTON CREW NECK</h1>
<div data-attr="color"><span class="color non-input-label">Color: <span class="js-variant-color c-product-detail__attributes__item__value">WHITE</span></span></div>
<div data-attr="size"><ul class="size-attr-list" id="ul-size">${size('44', true)}${size('46')}${size('48')}${size('50')}</ul></div>
<a href="/on/demandware.store/Sites-tomford-Site/en_US/Product-SizeChart?cid=x">Size Chart</a>
</body></html>`;

export const listing = `<html><body>
<a href="/en-us/test-cotton-crew-neck/TTT001-AAA002-WAB.html">One</a>
<a href="/en-us/test-cotton-crew-neck/TTT001-AAA002-WAB.html?dwvar_TTT001-AAA002-WAB_color=NAA">One dup</a>
<a href="/en-us/test-silk-polo/TTT003-AAA004-NAA.html">Two</a>
<a href="https://www.tomfordfashion.ca/en-ca/homepage.html">Home</a>
<a href="/en-us/men/ready-to-wear/knitwear/">Knit</a>
</body></html>`;
