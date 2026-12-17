// Invented product. The structure copies a Vince (Salesforce Commerce Cloud) page: schema.org data plus a brand-wide guide with CM and IN tabs.
export const productPage = `<html><head><script type="application/ld+json">{"@context":"http://schema.org/","@type":"Product","name":"Test Crew Neck T-Shirt","description":"A plain tee in soft cotton.","sku":"M00000001ATESTWHITE","size":["S","M","L"],"color":"TEST WHITE","material":"100% Cotton.","image":["https://cdn.example.net/test.jpg"],"offers":{"url":"https://www.vince.com/product/test-crew-neck-t-shirt-M00000001ATESTWHITE.html","@type":"Offer","priceCurrency":"USD","price":"98.00","availability":"http://schema.org/InStock"}}</script></head>
<body><div class="flyout" id="sizeChartModal"><h2>Men's Size Guide</h2><div class="tab-content">
<div class="tab-pane" id="tab-size-cm"><table><tr><th>Size</th><th>S</th><th>M</th><th>L</th></tr><tr><th>CHEST</th><td>96-101</td><td>101-106</td><td>106-111</td></tr><tr><th>WAIST</th><td>75-77</td><td>80-82</td><td>85-87</td></tr></table></div>
<div class="tab-pane active" id="tab-size-in"><table><tr><th>Size</th><th>S</th><th>M</th><th>L</th></tr><tr><th>JACKET</th><td>38</td><td>40</td><td>42</td></tr><tr><th>CHEST</th><td>38-40</td><td>40-42</td><td>42-44</td></tr><tr><th>WAIST</th><td>29.5-30.5</td><td>31.5-32.5</td><td>33.5-34.5</td></tr></table>
<table><tr><th>COAT</th><th>ICON</th></tr><tr><th>SIZE</th><td>38R</td></tr><tr><th>Point To Point</th><td>17 7/8</td></tr></table></div>
</div></div></body></html>`;

/** One tile. Its own color is the one in the picture; the swatches name every color of the style. */
const tile = (name: string, id: string, price: string, code = '100WHT') => `<div class="product" data-pid="${id}" data-name="${name}" data-sku="${id}">
<a class="tile-image-link" href="/product/test-item-${id}.html"><img class="tile-image js-tile-image"
  src="https://cdn.media.amplience.net/i/vince/${id}_${code}_001/Test-${code}/?w=500&amp;h=696" alt="x"/></a>
<a class="link" data-cc="USD" href="/product/test-item-${id}.html">${name}</a><div class="price">${price}</div>
${[['TEST WHITE', '100WHT'], ['COASTAL BLUE', '403CBL']].map(([title, c]) => `<button class="color-swatch base-swatch  "
  title="${title}" aria-label="Select ${name} ${title}" aria-describedby="${c}" data-count="1"></button>`).join('')}</div>`;
const sales = (n: string) => `<span class="sales">\n<span class="value" content="${n}">$${n}</span></span>`;
export const listing = `<html><body>${[
  tile('Test Crew Neck T-Shirt', 'M00000001ATESTWHITE', sales('98.00')),
  tile('Test Wool &amp; Silk T-Shirt', 'M00000003A', `<del><span class="strike-through"><span class="value" content="168.00">$168</span></span></del>${sales('117.60')}`, '403CBL'),
  tile('Test Polo Shirt', 'M00000002B', sales('148.00')), tile('Test Cotton Workshirt', 'M00000004B', sales('248.00')), tile('Test Wool Sport Coat', 'ITST1VV40084', sales('798.00')),
  tile('Citizens of Humanity Test Jean', 'COH0010C', sales('159.60')), tile('Test Leather Loafer', 'I0009L3', sales('350.00')),
].join('\n')}</body></html>`;
