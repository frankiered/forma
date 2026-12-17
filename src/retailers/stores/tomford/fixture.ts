// Invented products. The structure copies the shop's product page: a WebPage block whose mainEntity is the Product,
// a size list with one entry per size, and two sections of the shop.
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

const tile = (id: string, name: string, word: string, price: string) => {
  const address = `/en-us/${name.toLowerCase().replaceAll(' ', '-')}/${id}.html`;
  const picture = `https://cdn.media.amplience.net/i/tom_ford/${id}_APPENDGRID`;
  return `<div class="product" data-pid="${id}"><div class="product-tile"><a class="tile-image-container" href="${address}"><img srcset="${picture}?w=385 385w" src="${picture}"></a>
<div class="pdp-link"><a class="link" href="${address}">${name}</a></div><div class="price">${price}</div></div>
<script>window._gdl.push({"e":"impressions","funnelItem":{"item_id":"${id}","item_name":"${name}","item_category2":"","item_category3":"${word}"}});</script></div>`;
};
const value = (n: string) => `<span class="value" content="${n}"> $${n} </span>`;
export const polosAndTees = `<html><body>${tile('TTT001-AAA002-WAB', 'TEST COTTON CREW NECK', 'SHORT SLEEVE T-SHIRT', value('310.00'))}${tile('TTT003-AAA004-NAA', 'TEST SILK POLO', 'KNITWEAR POLO', value('1990.00'))}</body></html>`;
export const denim = `<html><body>${tile('TTD001-AAA001-NAB', 'WASHED BLACK SLIM FIT DENIM', 'PANTS 5 POCKETS', `${value('600.00')}<del>${value('1000.00')}</del>`)}${tile('TTD002-AAA001-UBO', 'TEST ICON DENIM JACKET', 'DENIM JACKET', value('2000.00'))}</body></html>`;
