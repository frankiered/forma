// Invented products. The structure copies the Boggi product page, its size chart page and its tee listing.
const size = (name: string, stock: 'InStock' | 'OutOfStock') => `<li class="selectable variation-group-value" itemprop="hasVariant" itemscope itemtype="https://schema.org/Product">
<a class="swatchanchor swatches-size" aria-label="${name}" data-attr-value="${name}" data-variant-id="TST24C000101_${name}" itemprop="size">${name}</a>
<div itemprop="offers" itemtype="http://schema.org/Offer" itemscope><meta itemprop="availability" content="https://schema.org/${stock}"><meta itemprop="priceCurrency" content="USD"><meta itemprop="price" content="88.00"></div>
<meta itemprop="sku" content="TST24C000101"></li>`;

export const product = (over: { composition?: string; title?: string; chart?: string } = {}) => `<html><head><title>Sample Jersey T-shirt | Boggi Milano</title>
<meta property="og:image" content="https://www.boggi.com/images/TST24C000101.jpeg"></head><body>
<h1 class="h4 product-name" itemprop="name">
        ${over.title ?? 'Sample Jersey T-shirt'}
    </h1>
<ul id="swatches-color" class="swatches-list">
<li class="selectable selected" itemprop="hasVariant" itemscope itemtype="https://schema.org/Product"><a class="swatchanchor swatches-color" aria-pressed="true" aria-label="Navy blue" data-color-name="Navy blue"></a></li>
<li class="selectable" itemprop="hasVariant" itemscope itemtype="https://schema.org/Product"><a class="swatchanchor swatches-color" aria-pressed="false" aria-label="White" data-color-name="White"></a></li>
</ul>
<a href="/en_US/size-chart-tshirt-regular.html" class="size-chart btn btn-link" title="View Size Guide">Size Guide</a>
<ul id="swatches-size" class="swatches-list swatches-size">${size('S', 'InStock')}${size('M', 'OutOfStock')}${size('L', 'InStock')}</ul>
<ul><li class="attributeWrapper"><div class="attributeLabel">Article N°</div><div class="attributeValue">TST24C000101</div></li>
<li class="attributeWrapper"><div class="attributeLabel">Compositions</div><div class="attributeValue">${over.composition ?? 'Cotton 100%'}</div></li>
<li class="attributeWrapper"><div class="attributeLabel">Sleeve</div><div class="attributeValue">Short</div></li></ul>
<div class="content"><ul><li>The model is wearing a size L</li><li>Model measurements: height 186 cm, chest 94 cm, waist 77 cm</li></ul></div>
<meta itemprop="description" content="T-shirt. Made of fine sample cotton jersey.">
</body></html>`;

const col = (values: string[]) => `<div class="col"><ul><li class="first-el"><strong>${values[0]}</strong></li>${values.slice(1).map((v) => `<li class="large-height">${v}</li>`).join('')}</ul></div>`;
const labels = (l: string[]) => `<ul class="list-labels">${l.map((x) => `<li><strong>${x}</strong></li>`).join('')}</ul>`;
/** The first table is a neck conversion, the second the garment table in ranges. Both are on the real chart page. */
export const chartPage = (ranges = true) => `<html><body><div class="sizechart">
<div class="sizecharttable"><div class="chart-size-body"><div class="col_label"><ul><li class="brand-boggi"><strong>INTERNATIONAL</strong></li>${labels(['EU SIZE in cm', 'US SIZE in inches'])}</ul></div>
<div class="col_values">${col(['S', '38', '15'])}${col(['M', '39', '15,5'])}</div></div></div></div>
<div class="sizechart" id="sizeconvertion"><div class="sizecharttable"><div class="chart-size-body"><div class="col_label"><ul><li class="first-el"><strong>BOGGI SIZE</strong></li></ul>
<div class="chart-labels"><p><strong>SIZE CONVERSION</strong> <small>Unit. cm</small></p></div>
${labels(['Body length (A)', 'Half chest (B)', 'Shoulder width (D)', 'Short Sleeve length (E)', 'Long Sleeve length (E)'])}</div>
<div class="col_values">${ranges
    ? [col(['S', '67-70', '51-53', '42-44', '21-22,5', '59-65']), col(['M', '69-72', '53-55', '44-46', '21,5-23', '63-67']), col(['L', '71-74', '56-58', '47-49', '22-23,5', '65-68'])].join('')
    : [col(['S', '68', '52', '43', '22', '61']), col(['M', '70', '54', '45', '22,5', '63']), col(['L', '72', '57', '48', '23', '66'])].join('')}</div></div></div></div>
<h2>How to take measures:</h2><p><strong>Chest (B):&nbsp;</strong>from the lower seam of the armholes, from side to side.</p></body></html>`;

const tile = (name: string, kind: [string, string?], slug: string, own: { id: string; code: string; colour: string }, others: { id: string; code: string }[] = [], price = '88.00') => {
  const model = own.id.slice(0, -2);
  const info = JSON.stringify({ item_id: own.id, item_name: name, item_category2: kind[0], item_category3: kind[1], item_color: own.colour, price: 88 }).replaceAll('"', '&quot;');
  const all = [own, ...others];
  return `<div class="product-tile" data-analytics="${info}" data-itemid="${own.id}">
<a class="product-image-render" data-product-image-render href="https://www.boggi.com/en_US/${slug}-${model}.html?dwvar_${model}_color=${own.code}"><img class="image-master" src="https://img.example.net/${own.id}.jpeg?sw=940&amp;sh=1358"></a>
${all.map((c) => `<a href="https://www.boggi.com/en_US/${slug}-${model}.html?dwvar_${model}_color=${c.code}" class="swatch" data-pid="${c.id}" data-pname="${name}"><img data-thumb="{&quot;src&quot;:&quot;https://img.example.net/${c.id}.jpeg&quot;}"></a>`).join('')}
${all.map((c) => `<div class="js-variation-pricing" data-pid="${c.id}"><span class="product-sales-price">$${price}</span></div>`).join('')}</div>`;
};
/** One answer of the shirt section: a shirt in three colors, one of them without a name anywhere, an overshirt, and a knitted polo that stands in the wrong place. */
export const shirts = `<html><body>${tile('Sample Oxford Shirt', ['Shirts', 'Casual Shirts'], 'sample-oxford-shirt', { id: 'TST24C000101', code: 'NAVY', colour: 'Navy blue' }, [{ id: 'TST24C000102', code: 'WHIT' }, { id: 'TST24C000103', code: 'ODD' }])}${tile('Sample Overshirt', ['Overshirts & Shackets', 'Overshirts'], 'sample-overshirt', { id: 'TST24C000201', code: 'WHIT', colour: 'White' }, [], '1,188.00')}${tile('Knitted Polo', ['Knitwear', 'Knitted Polos & T-Shirts'], 'knitted-polo', { id: 'TST24C000301', code: 'NAVY', colour: 'Navy blue' })}</body></html>`;
