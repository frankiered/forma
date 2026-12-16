// Invented product. The structure copies a Vince (Salesforce Commerce Cloud) page: schema.org data plus a brand-wide guide with CM and IN tabs.
export const productPage = `<html><head><script type="application/ld+json">{"@context":"http://schema.org/","@type":"Product","name":"Test Crew Neck T-Shirt","description":"A plain tee in soft cotton.","sku":"M00000001ATESTWHITE","size":["S","M","L"],"color":"TEST WHITE","material":"100% Cotton.","image":["https://cdn.example.net/test.jpg"],"offers":{"url":"https://www.vince.com/product/test-crew-neck-t-shirt-M00000001ATESTWHITE.html","@type":"Offer","priceCurrency":"USD","price":"98.00","availability":"http://schema.org/InStock"}}</script></head>
<body><div class="flyout" id="sizeChartModal"><h2>Men's Size Guide</h2><div class="tab-content">
<div class="tab-pane" id="tab-size-cm"><table><tr><th>Size</th><th>S</th><th>M</th><th>L</th></tr><tr><th>CHEST</th><td>96-101</td><td>101-106</td><td>106-111</td></tr><tr><th>WAIST</th><td>75-77</td><td>80-82</td><td>85-87</td></tr></table></div>
<div class="tab-pane active" id="tab-size-in"><table><tr><th>Size</th><th>S</th><th>M</th><th>L</th></tr><tr><th>JACKET</th><td>38</td><td>40</td><td>42</td></tr><tr><th>CHEST</th><td>38-40</td><td>40-42</td><td>42-44</td></tr><tr><th>WAIST</th><td>29.5-30.5</td><td>31.5-32.5</td><td>33.5-34.5</td></tr></table>
<table><tr><th>COAT</th><th>ICON</th></tr><tr><th>SIZE</th><td>38R</td></tr><tr><th>Point To Point</th><td>17 7/8</td></tr></table></div>
</div></div></body></html>`;

export const listing = `<html><body>
<a class="tile-image-link" href="/product/test-crew-neck-t-shirt-M00000001ATESTWHITE.html"><img src="x"></a>
<a class="link" href="/product/test-crew-neck-t-shirt-M00000001ATESTWHITE.html">Test Crew Neck T-Shirt</a>
<a class="link" href="/product/test-cabana-shirt-M00000002BTESTBONE.html">Test Cabana Shirt</a>
<a class="link" href="/product/test-linen-tee-M00000003ATESTBLUE.html">Test Linen Tee</a>
<a class="link" href="https://evil.example/product/x-M1.html">Elsewhere T-Shirt</a>
</body></html>`;
