# Store coverage

Generated on 2026-12-17 by `npm run coverage` from each store's record and saved live checks. Counts are out of 55.

- **Verified:** a real page gave the right answer on the date shown.
- **Partial:** works with the gap that is named.
- **Blocked:** the store refuses automated reading. Forma does not work around that. The page you have open can still be sent to it.
- **Unavailable:** the store does not publish it.
- **Untested:** never seen on a real page, whatever the tests with invented pages say.

| | Verified | Partial | Blocked | Unavailable | Untested |
|---|---|---|---|---|---|
| Find products | 17 | 1 | 29 | 2 | 6 |
| Read a product | 26 | 4 | 25 | 0 | 0 |
| Sizes and colors | 25 | 4 | 8 | 1 | 17 |
| Stock | 20 | 9 | 8 | 0 | 18 |
| Garment measurements | 5 | 11 | 10 | 9 | 20 |

The online service itself read a product page at 27 of the 28 stores where it was tried. The other checks were made from a computer at home.

## By store

| Store | Find products | Read a product | Sizes and colors | Stock | Garment measurements |
|---|---|---|---|---|---|
| A.P.C. | untested | verified | verified | verified | unavailable |
| Abercrombie & Fitch | blocked | partial | partial | partial | partial |
| Alo | untested | verified | verified | verified | unavailable |
| Banana Republic | verified | verified | verified | verified | untested |
| Bloomingdale’s | blocked | blocked | untested | untested | untested |
| Boggi Milano | verified | verified | verified | partial | partial |
| Brunello Cucinelli | blocked | blocked | untested | untested | untested |
| Buck Mason | verified | verified | verified | partial | verified |
| Club Monaco | verified | verified | verified | verified | unavailable |
| COS | blocked | blocked | blocked | blocked | blocked |
| Cuts | verified | verified | partial | verified | untested |
| eBay | blocked | blocked | untested | untested | untested |
| END. Clothing | verified | verified | verified | verified | unavailable |
| Everlane | untested | verified | verified | verified | verified |
| Farfetch | blocked | blocked | untested | untested | untested |
| FWRD | blocked | blocked | untested | untested | untested |
| Grailed | blocked | blocked | untested | untested | untested |
| J.Crew | verified | verified | verified | verified | blocked |
| James Perse | verified | verified | verified | verified | unavailable |
| John Smedley | blocked | blocked | blocked | blocked | blocked |
| Loro Piana | blocked | blocked | untested | untested | untested |
| Luca Faloni | verified | verified | verified | partial | verified |
| lululemon | blocked | blocked | untested | untested | untested |
| Mango Man | blocked | blocked | blocked | blocked | blocked |
| Massimo Dutti | blocked | partial | partial | partial | partial |
| MR PORTER | blocked | blocked | untested | untested | untested |
| Mytheresa | blocked | blocked | untested | untested | untested |
| Neiman Marcus | blocked | blocked | untested | untested | untested |
| NN.07 | verified | verified | verified | verified | verified |
| Nordstrom | blocked | blocked | untested | untested | untested |
| Orlebar Brown | verified | verified | verified | verified | unavailable |
| Pini Parma | verified | verified | verified | verified | untested |
| Poshmark | blocked | verified | verified | partial | partial |
| Proper Cloth | unavailable | blocked | unavailable | untested | untested |
| rag & bone | untested | verified | verified | verified | partial |
| Ralph Lauren | blocked | blocked | blocked | blocked | blocked |
| Reiss | blocked | blocked | blocked | blocked | blocked |
| Saks Fifth Avenue | blocked | blocked | untested | untested | untested |
| Shopbop | untested | verified | verified | partial | partial |
| SSENSE | verified | verified | verified | verified | partial |
| Suitsupply | blocked | blocked | blocked | blocked | blocked |
| Sunspel | verified | verified | verified | verified | verified |
| THE OUTNET | partial | verified | verified | verified | unavailable |
| The RealReal | blocked | blocked | untested | untested | untested |
| Theory | blocked | blocked | blocked | blocked | blocked |
| Todd Snyder | blocked | blocked | blocked | blocked | blocked |
| Tom Ford | verified | verified | verified | verified | unavailable |
| True Classic | verified | verified | verified | verified | unavailable |
| Uniqlo | blocked | verified | verified | verified | blocked |
| Vestiaire Collective | blocked | blocked | untested | untested | untested |
| Vince | verified | verified | verified | partial | partial |
| Vuori | untested | verified | verified | verified | partial |
| YOOX | blocked | blocked | untested | untested | untested |
| Zara | blocked | partial | partial | partial | partial |
| Zegna | unavailable | partial | untested | untested | partial |

## Gaps and evidence

### A.P.C.

- Find products, untested: Shopify collection .json came back empty and /collections/men is not found; the sitemap lists every product but not by category, so no men's T-shirt listing was found.
- Read a product, verified 2026-12-16: Product .js file read; title, brand, price, colour, code, composition and fit text correct on Kyle T-shirt.
- Sizes and colors, verified 2026-12-16: XS to 3XL from the Size option.
- Stock, verified 2026-12-16: Stock per color and size from the product file (available flag).
- Garment measurements, unavailable 2026-12-16: No measurement table on the product page; the size guide is not in the page. Nothing was guessed.
- Shopify store. robots.txt allows products and the .js file.
- Color option reads like JAA - Khaki green: the code is stored as colourCode, the name as colour.
- Evidence: kyle-t-shirt-coeio-h26929_jaa.
- Checked 2026-12-16 by ordinary request: <https://www.apc-us.com/products/kyle-t-shirt-coeio-h26929_jaa> gave title, fabric, 7 sizes, price, stock.
- Online service, 2026-12-16: title, fabric, 7 sizes, price, stock, in 3.1 s

### Abercrombie & Fitch

- Find products, blocked 2026-12-16: The shop answers Forma's online reader with a "Client Challenge" page, which is a check for robots. The listing is not asked for again.
- Read a product, partial 2026-12-16: Title, brand, every colour of the style, price, fabric and image come from a page the person has open; the shop answers Forma's online reader with a "Client Challenge" page, which is a check for robots, so it is not asked.
- Sizes and colors, partial 2026-12-16: XS to XXL, with Regular and Tall kept as a length when the style has them, from a page the person has open; the shop answers Forma's online reader with a "Client Challenge" page, which is a check for robots, so it is not asked.
- Stock, partial 2026-12-16: An available or unavailable status for each size, from a page the person has open; the shop answers Forma's online reader with a "Client Challenge" page, which is a check for robots, so it is not asked.
- Garment measurements, partial 2026-12-16: Only the base size (M) has a garment number, shoulder to hem, on the page. The full size chart is not on the page.
- One address per style; colours are read from the one page.
- An ordinary request from a home connection was answered on 2026-12-16, and one from the online service was not. Forma does not try to look like something else.
- Checked 2026-12-16 by ordinary request: <https://www.abercrombie.com/> gave 20 product links.
- Checked 2026-12-16 by ordinary request: <https://www.abercrombie.com/shop/us/p/premium-heavyweight-20-tee-58965824> gave title, fabric, 6 sizes, price, stock, 1 measurement.
- Online service, 2026-12-16: nothing (not_a_product)

### Alo

- Find products, untested 2026-12-16: Shopify shop. Three guessed men's collection handles returned empty product lists, and no real men's T-shirt listing address was found, so discover is not implemented.
- Read a product, verified 2026-12-16: Product file (.js) and page read over http on a men's tee. Title, brand Alo Yoga, price, colour and sizes match the page.
- Sizes and colors, verified 2026-12-16: Colour and size options from the product file: S to 2XL. One colour per page.
- Stock, verified 2026-12-16: Per size stock from the product file's available flag.
- Garment measurements, unavailable 2026-12-16: The size guide is loaded by a script chunk and is not in the page or product file. Review fit-model text is not used. No garment or body numbers were taken.
- Shopify. Each colour has its own page and handle.
- Composition is read from the page's fabrication field, not from reviews.
- Prices can differ by colour (sale colours).
- Checked 2026-12-16 by ordinary request: <https://www.aloyoga.com/products/m1205r-conquer-reform-crewneck-short-sleeve-black> gave title, fabric, 5 sizes, price, stock.
- Online service, 2026-12-16: title, fabric, 5 sizes, price, stock, in 3.1 s

### Banana Republic

- Find products, verified 2026-12-16: One request to the men's T-shirts listing, one link per style and without names. It is a listing, not a search for the words: robots.txt closes the search page. Gave 12 links on 2026-12-16.
- Read a product, verified 2026-12-16: Title, brand, colours, price and fabric read from schema.org data and the streamed page data on a real tee page.
- Sizes and colors, verified 2026-12-16: XS to XXL read for the style on a real tee page.
- Stock, verified 2026-12-16: Each size carries a stock status.
- Garment measurements, untested: The size chart is drawn by a script from a data file and was not read.
- Only bananarepublic.gap.com belongs to this store. Other gap.com shops are different stores.
- The product id in the address is one color; the page lists every color of the style.
- Checked 2026-12-16 by ordinary request: <https://bananarepublic.gap.com/> gave 12 product links.
- Checked 2026-12-16 by ordinary request: <https://bananarepublic.gap.com/browse/product.do?pid=811426032> gave title, fabric, 6 sizes, price, stock.
- Online service, 2026-12-16: title, fabric, 6 sizes, price, stock, in 1.6 s

### Bloomingdale’s

- Find products, blocked 2026-12-16: robots.txt disallows /search/ and /shop/search; the home page answered 403.
- Read a product, blocked 2026-12-16: robots.txt and the sitemap index loaded, but the home page answered 403. No product page was tried. parse reads schema.org data from the open page and is untested on a real page.
- Sizes and colors, untested: parse splits length options into length; never seen on a real page.
- Stock, untested: Never seen on a real page.
- Garment measurements, untested: Never seen on a real page.
- Refuses ordinary requests: use the page the person has open (retrieval page).
- The product address needs its ID parameter; other parameters are dropped.
- Checked 2026-12-16 by ordinary request: <https://www.bloomingdales.com/> gave refused (blocked).

### Boggi Milano

- Find products, verified 2026-12-16: One request to the US t-shirts listing (en_US/clothing/t-shirts/). 'white tee' returned two white or white-listed tee colour pages on 2026-12-16. Links only; long sleeves left out unless asked for.
- Read a product, verified 2026-12-16: Page microdata and attribute list on pima-cotton-jersey-t-shirt-BO24C005801 (en_US, USD): title, color, composition (Cotton 100% read as 100% cotton), price and image on 2026-12-16. The page has no schema.org Product block, so the adapter reads the page markup.
- Sizes and colors, verified 2026-12-16: XS to XXXL read from the size list on 2026-12-16. Each color has its own page (code ends in the color number).
- Stock, partial 2026-12-16: Stock per size is read from each size's availability tag. All seven sizes showed InStock on 2026-12-16; sold-out sizes were not seen on a real page, only on the invented fixture.
- Garment measurements, partial 2026-12-16: The linked size chart page lists garment measurements (body length, half chest, half waist, shoulder, sleeve) per size, but as ranges such as 49-51. A range is not a garment measurement, so none is used; the cells are listed as rejected. The chart is for the tee type, so it would be retailer_generic.
- robots.txt disallows */search? for crawlers, so the search address is a link for the person only.
- The page also shows the model's body (height, chest, waist). That is not read as a garment or body chart.
- US storefront en_US served in USD on 2026-12-16.
- Checked 2026-12-16 by ordinary request: <https://www.boggi.com/> gave 2 product links.
- Checked 2026-12-16 by ordinary request: <https://www.boggi.com/en_US/pima-cotton-jersey-t-shirt-BO24C005801.html> gave title, fabric, 7 sizes, price, stock.
- Online service, 2026-12-16: title, fabric, 7 sizes, price, stock, in 3.2 s

### Brunello Cucinelli

- Find products, blocked 2026-12-16: The online shop (shop.brunellocucinelli.com) returned 403 to the worker. The main site sitemap lists only editorial pages, no products.
- Read a product, blocked 2026-12-16: Ordinary request to shop.brunellocucinelli.com refused (403). parse reads schema.org data and meta tags on the open page. Untested on a real page.
- Sizes and colors, untested: parse keeps sizes exactly as written. Untested on a real page.
- Stock, untested: Untested on a real page.
- Garment measurements, untested: Untested on a real page.
- The shop lives on the shop. subdomain; the main site is editorial and allows requests (robots.txt: Disallow empty).
- Price on request is stored as no price. Untested on a real page.
- Checked 2026-12-16 by ordinary request: <https://shop.brunellocucinelli.com/en-us/> gave refused (blocked).
- Checked 2026-12-16 by ordinary request: <https://www.brunellocucinelli.com/en-us/> gave refused (not_found).
- Checked 2026-12-16 by ordinary request: <https://www.brunellocucinelli.com/en-us/men/> gave refused (not_found).

### Buck Mason

- Find products, verified 2026-12-16: One search for a heavy cotton tee returned six product links, 2026-12-16.
- Read a product, verified 2026-12-16: Colour page .md plus page-data.json read via worker; title, brand, composition, price, image correct.
- Sizes and colors, verified 2026-12-16: XS to XXL on a colour page; line (hub) pages list sizes only.
- Stock, partial 2026-12-16: Stock by size on colour pages; line pages give only available or sold out per colour.
- Garment measurements, verified 2026-12-16: Garment chest, sleeve and length in inches on colour pages (retailer_product). Body chart present only on some products. Hem type not stated on the boxy tee, so unknown.
- Shop publishes Markdown copies (.md) and Gatsby page-data for tools. robots.txt disallows only cart, account and query strings; no search address known.
- Evidence: black-field-spec-90s-boxy-heavy-tee (colour page) and field-spec-90s-boxy-heavy-tee (line page).
- Checked 2026-12-16 by ordinary request: <https://www.buckmason.com/> gave 6 product links.
- Checked 2026-12-16 by ordinary request: <https://www.buckmason.com/products/black-field-spec-90s-boxy-heavy-tee> gave title, fabric, 6 sizes, price, stock, 18 measurements.
- Checked 2026-12-16 by ordinary request: <https://www.buckmason.com/products/field-spec-90s-boxy-heavy-tee> gave title, fabric, 6 sizes, price, stock.
- Online service, 2026-12-16: title, fabric, 6 sizes, price, stock, 18 measurements, in 1.6 s

### Club Monaco

- Find products, verified 2026-12-16: One request to the men's tees collection file (collections/mens-tees-shirts-sweaters/products.json?limit=40) gave 12 tees of 40 products on 2026-12-16. Links only. The tee list is filtered by product type and title.
- Read a product, verified 2026-12-16: Shopify product file plus the page. Title, brand, price, category and image read from williams-short-sleeve-t-shirt on 2026-12-16. Composition is empty because the page names only 'ultra-soft cotton'.
- Sizes and colors, verified 2026-12-16: XXS to XXL read from the product file; each color has its own product page (handle ends in the color code).
- Stock, verified 2026-12-16: Stock per size from the product file. The checked product was sold out in every size, so out_of_stock was seen; in_stock was seen only on the invented fixture.
- Garment measurements, unavailable 2026-12-16: The product page and the product file carry no size table or garment measurements (no table and no size guide text in the page HTML).
- Color comes from the page's schema.org ProductGroup, not the product file.
- robots.txt disallows */search for crawlers, so the search address is a link for the person only; discovery uses the collection file instead.
- Read from the US storefront (Shopify.country US, USD) on 2026-12-16.
- Checked 2026-12-16 by ordinary request: <https://www.clubmonaco.com/> gave 10 product links.
- Checked 2026-12-16 by ordinary request: <https://www.clubmonaco.com/products/williams-short-sleeve-t-shirt-795771384-110> gave title, 7 sizes, price, stock.
- Online service, 2026-12-16: title, 7 sizes, price, stock, in 3.2 s

### COS

- Find products, blocked 2026-12-16: robots.txt disallows */search*; The shop answered 403 to one ordinary product page request on 2026-12-16. Its sitemaps list product addresses only.
- Read a product, blocked 2026-12-16: The shop answered 403 to one ordinary product page request on 2026-12-16. The generic schema.org reader may work on a page the person has open, but that was not seen on a real page.
- Sizes and colors, blocked 2026-12-16: The shop answered 403 to one ordinary product page request on 2026-12-16.
- Stock, blocked 2026-12-16: The shop answered 403 to one ordinary product page request on 2026-12-16.
- Garment measurements, blocked 2026-12-16: The shop answered 403 to one ordinary product page request on 2026-12-16. robots.txt also disallows the size guide data files under */_sizeguides/.
- No COS-specific adapter: the generic reader is used until a real opened page can be checked.
- Checked 2026-12-16 by ordinary request: <https://www.cos.com/en-us/men/menswear/tshirts/regular-fit/product/brushed-lightweight-t-shirt-navy-0252867126> gave refused (blocked).

### Cuts

- Find products, verified 2026-12-16: One request to the shop's own search. The links come from the schema.org list in the page, because a script draws the results. Gave 10 links on 2026-12-16.
- Read a product, verified 2026-12-16: The shop runs its own storefront with no public product file. Title, brand, price, colour (from the title), fabric and image read from schema.org data and the visible page on a real tee page.
- Sizes and colors, partial 2026-12-16: Sizes come from the size at the end of each stock code in the schema.org offers (S to XXL on the page checked). An offer whose code has no size gets a blank size.
- Stock, verified 2026-12-16: Each offer carries its own stock status.
- Garment measurements, untested: The page's embedded data holds size charts for every product type, not tied to this product by anything the adapter could rely on, so none is used.
- Multi-packs are flagged as not a single tee; the price stays as listed.
- Fabric lists written with "&" are read in full by this adapter.
- Checked 2026-12-16 by ordinary request: <https://www.cutsclothing.com/> gave 10 product links.
- Checked 2026-12-16 by ordinary request: <https://www.cutsclothing.com/> gave refused (failed).
- Checked 2026-12-16 by ordinary request: <https://www.cutsclothing.com/products/white-crew-curve-hem> gave title, fabric, 5 sizes, price, stock.
- Online service, 2026-12-16: title, fabric, 5 sizes, price, stock, in 3.3 s

### eBay

- Find products, blocked 2026-12-16: robots.txt disallows /sch/ search pages, so they are not scraped. The proper route is the official eBay Browse API, which needs a developer account that does not exist yet.
- Read a product, blocked 2026-12-16: robots.txt is readable, but the men's T-shirts category page was refused (403), so no listing was requested. parse reads schema.org data from a page the person has open, tested only on an invented fixture.
- Sizes and colors, untested: eBay sizes are often item specifics, not schema.org. Not read and not seen on a real page.
- Stock, untested: Reads schema.org availability only. Not seen on a real page.
- Garment measurements, untested: Seller free text only. Not seen on a real page.
- Add discovery later through the Browse API (item_summary/search) once a developer account exists.
- Auctions, quantities above one and variations are not handled.
- Checked 2026-12-16 by ordinary request: <https://www.ebay.com/b/Mens-T-Shirts/15687/bn_1865062> gave refused (blocked).

### END. Clothing

- Find products, verified 2026-12-16: One request to the public men's T-shirts collection file, tees only. Gave 20 links on 2026-12-16.
- Read a product, verified 2026-12-16: Carhartt WIP Deck T-Shirt: title, vendor as brand, price, composition, images and style code read.
- Sizes and colors, verified 2026-12-16: X-Small to XX-Large read with the shop's own size names.
- Stock, verified 2026-12-16: Stock per size read from the product file.
- Garment measurements, unavailable 2026-12-16: The tee tested had no garment measurements, only a size-conversion table. Other products were not checked.
- Shopify storefront; robots.txt allows product and collection pages. Uses the product .js file and the page.
- Vendor is the brand. The maker style code is read only from a "Style Code:" line on the page.
- The page's size table converts UK/US, EU and JP size labels. It is not a measurement table and is not used.
- Search address left empty: not confirmed from the site's own search form.
- Checked 2026-12-16 by ordinary request: <https://www.endclothing.com/> gave 20 product links.
- Checked 2026-12-16 by ordinary request: <https://www.endclothing.com/products/carhartt-wip-ss-deck-t-shirt-i037548-89xx> gave title, fabric, 6 sizes, price, stock.
- Checked 2026-12-16 by ordinary request: <https://www.endclothing.com/products/carhartt-wip-ss-deck-t-shirt-i037548-89xx> gave title, fabric, 6 sizes, price, stock.
- Online service, 2026-12-16: title, fabric, 6 sizes, price, stock, in 4.7 s

### Everlane

- Find products, untested: Collection pages are drawn by script and listed almost no products in the page. No search address was confirmed, so discovery is not implemented.
- Read a product, verified 2026-12-16: The shop runs on Shopify. Title, brand, colour (from the title), price and images read from the public product file on a real tee page.
- Sizes and colors, verified 2026-12-16: XS to XXL read from the product file on a real tee page.
- Stock, verified 2026-12-16: Stock by size read from the product file; one size was sold out on the page checked.
- Garment measurements, verified 2026-12-16: The size guide has a body table (chest and neck ranges, kept as body ranges) and a garment table (neck, length, shoulder, chest, bottom opening, sleeve, bicep), both read in inches. Garment chest is halved by the chart reader.
- Composition is read from the description when it is a plain percentage list.
- Category comes from the shop's own "tees and tanks" tag, since its type is "Knit Tops".
- Checked 2026-12-16 by ordinary request: <https://www.everlane.com/products/mens-essential-organic-crew-uniform-white> gave title, fabric, 6 sizes, price, stock, 36 measurements, body chart.
- Online service, 2026-12-16: title, fabric, 6 sizes, price, stock, 36 measurements, in 3.3 s

### Farfetch

- Find products, blocked 2026-12-16: Listing page refused with 403.
- Read a product, blocked 2026-12-16: Ordinary requests are refused. Page reading is untested on a real page.
- Sizes and colors, untested: Untested on a real page. Farfetch items can come from different boutiques, so price and stock may differ by seller.
- Stock, untested: Untested on a real page.
- Garment measurements, untested: Untested on a real page.
- The shop answered 403 to an ordinary request for a men's T-shirt listing, so nothing more was requested. robots.txt itself read fine.
- parse reads the page the person has open (schema.org Product data and visible tables). It is untested on a real page.
- The store's item number is not a style code. Only a line labelled designer, brand or maker style is.
- Checked 2026-12-16 by ordinary request: <https://www.farfetch.com/shopping/men/t-shirts-1/items.aspx> gave refused (blocked).

### FWRD

- Find products, blocked 2026-12-16: Product pages found on the men's home page are refused, so links could not be checked. No listing file was found.
- Read a product, blocked 2026-12-16: Product page refused with 403. Page reading is untested on a real page.
- Sizes and colors, untested: Untested on a real page.
- Stock, untested: Untested on a real page.
- Garment measurements, untested: Untested on a real page.
- The home and men's home pages loaded, but a product page was refused with 403, so nothing more was requested.
- FWRD's product code in the address (for example ABCD-MS123) is the shop's own and is never used as a style code.
- parse reads the page the person has open. It is untested on a real page.
- Checked 2026-12-16 by ordinary request: <https://www.fwrd.com/product-amiri-staggered-logo-tee-in-black/AMIF-MS422/> gave refused (blocked).
- Checked 2026-12-16 by ordinary request: <https://www.fwrd.com/category-mens-tees-tanks/> gave refused (not_found).

### Grailed

- Find products, blocked 2026-12-16: robots.txt returned 403 through the worker.
- Read a product, blocked 2026-12-16: The shop refuses automated reading (403 on robots.txt), so no listing page was fetched. parse reads schema.org data from a page the person has open, but has only been tested on an invented fixture.
- Sizes and colors, untested: Reads a schema.org size when present. Not seen on a real page.
- Stock, untested: Reads schema.org availability (OutOfStock sets sold). Not seen on a real page.
- Garment measurements, untested: Seller free text only, same rules as Poshmark. Not seen on a real page.
- Blocked on 2026-12-16; no other client was tried.
- Condition, seller and sold come from schema.org when the page carries them. Real page structure unknown.
- Checked 2026-12-16 by ordinary request: <https://www.grailed.com/robots.txt> gave refused (blocked).

### J.Crew

- Find products, verified 2026-12-16: One request to the men's tees and polos listing, T-shirt links only. It is a listing, not a search for the words: the shop's search is closed to automated readers. Gave 4 links on 2026-12-16.
- Read a product, verified 2026-12-16: Title, brand, colours, price and fabric read from the page's embedded product data on a real tee page.
- Sizes and colors, verified 2026-12-16: XS to XXL with Tall sizes (M-T and so on) kept as a length, never merged with the plain size.
- Stock, verified 2026-12-16: Each size carries an orderable flag on the page.
- Garment measurements, blocked 2026-12-16: The size chart module is disallowed by the shop's robots file, and the page itself holds no chart.
- Slim and Tall fits of a style are separate pages and separate addresses.
- Images are not read.
- Checked 2026-12-16 by ordinary request: <https://www.jcrew.com/> gave 4 product links.
- Checked 2026-12-16 by ordinary request: <https://www.jcrew.com/p/mens/categories/clothing/tshirts-and-polos/t-shirts/broken-in-t-shirt/CI156> gave title, fabric, 6 sizes, price, stock.
- Online service, 2026-12-16: title, fabric, 6 sizes, price, stock, in 3.3 s

### James Perse

- Find products, verified 2026-12-16: Men's T-shirts collection file (mens-t-shirts/products.json), one request, links only. Confirmed by a saved live search check (npm run check:store --discover) on 2026-12-16.
- Read a product, verified 2026-12-16: Product file plus page: title, color, price in USD, 100% cotton, images, GTIN from the shop barcode. Checked on Luxe Lotus Jersey Tee White.
- Sizes and colors, verified 2026-12-16: XS to XXL (shop sizes 0 to 5) from the product file and the page chart header.
- Stock, verified 2026-12-16: Stock for each size from the product file.
- Garment measurements, unavailable 2026-12-16: The shop publishes only a general body chart (chest, true waist, hip, arm length), no garment measurements. Body figures are kept as retailer_generic.
- Shopify shop on the US storefront; USD confirmed from the page product data (priceCurrency).
- The shop sizes tees 0 to 5 and its body chart header says 0 = XS and so on; variants are shown with the letter size and the note keeps the shop number.
- The size chart is a general body chart (retailer_generic), not garment measurements. searchUrl is null: no search address was checked.
- Checked 2026-12-16 by ordinary request: <https://www.jamesperse.com/products/luxe-lotus-jersey-tee-white> gave title, fabric, 6 sizes, price, stock, body chart.
- Checked 2026-12-16 by ordinary request: <https://www.jamesperse.com/> gave 20 product links.
- Checked 2026-12-16 by ordinary request: <https://www.jamesperse.com/products/luxe-lotus-jersey-tee-white> gave title, fabric, 6 sizes, price, stock, body chart.
- Online service, 2026-12-16: title, fabric, 6 sizes, price, stock, in 3.2 s

### John Smedley

- Find products, blocked 2026-12-16: The shop answered "too many requests" to robots.txt three times on 2026-12-16, the first request included, so nothing else was asked.
- Read a product, blocked 2026-12-16: The shop answered "too many requests" to robots.txt three times on 2026-12-16, the first request included, so nothing else was asked. Reading a page the person has open uses the shared schema.org reader, which was never tried on a real John Smedley page.
- Sizes and colors, blocked 2026-12-16: The shop answered "too many requests" to robots.txt three times on 2026-12-16, the first request included, so nothing else was asked. Reading a page the person has open uses the shared schema.org reader, which was never tried on a real John Smedley page.
- Stock, blocked 2026-12-16: The shop answered "too many requests" to robots.txt three times on 2026-12-16, the first request included, so nothing else was asked. Reading a page the person has open uses the shared schema.org reader, which was never tried on a real John Smedley page.
- Garment measurements, blocked 2026-12-16: The shop answered "too many requests" to robots.txt three times on 2026-12-16, the first request included, so nothing else was asked. Reading a page the person has open uses the shared schema.org reader, which was never tried on a real John Smedley page.
- This may be a limit and not a refusal. Until a page loads, the server does not contact the shop.
- Region and currency were not seen.
- Checked 2026-12-16 by ordinary request: <https://www.johnsmedley.com/robots.txt> gave refused (rate_limited).
- Checked 2026-12-16 by ordinary request: <https://www.johnsmedley.com/robots.txt> gave refused (rate_limited).
- Checked 2026-12-16 by ordinary request: <https://www.johnsmedley.com/robots.txt> gave refused (rate_limited).

### Loro Piana

- Find products, blocked 2026-12-16: A men's category page returned 403 to the worker. robots.txt also disallows any URL with a query containing q, so no search is permitted. Not tried again.
- Read a product, blocked 2026-12-16: Ordinary request to the site refused (403). parse reads schema.org data and standard meta tags on the page the person has open. Untested on a real page.
- Sizes and colors, untested: parse keeps sizes exactly as written (Italian numbers). Untested on a real page.
- Stock, untested: Stock by size is not claimed unless the page says so. Untested on a real page.
- Garment measurements, untested: Only size tables on the open page are read. Untested on a real page.
- Reading depends on the person having the page open (retrieval page). Untested on a real page.
- robots.txt fetched 2026-12-16 and allows ordinary pages; the refusal came from the server (403) on a category page.
- A price that is not on the page is left empty, never zero.
- Checked 2026-12-16 by ordinary request: <https://www.loropiana.com/en/c/men/t-shirts-and-polos> gave refused (blocked).

### Luca Faloni

- Find products, verified 2026-12-16: One request to the US t-shirts listing (en/us/shop/t-shirts). 't-shirt' returned three tee links on 2026-12-16; the page shows only the first cards, so the list is short. Links only; polos left out; long sleeves only when asked.
- Read a product, verified 2026-12-16: Not Shopify (a Next.js storefront on Centra with Storyblok content). Read from the page's schema.org ProductGroup and Product and the page data on white-cashmere-cotton-t-shirt on 2026-12-16: title, brand, color, USD price, pictures, barcodes, composition (85% cotton, 15% cashmere from the bullet list) and a curved hem.
- Sizes and colors, verified 2026-12-16: XS to XXXL per color page, from the page data's size list on 2026-12-16. Each color has its own page.
- Stock, partial 2026-12-16: Stock per size is read from the page data's stock word (yes or no). Only 'yes' was seen on the real page on 2026-12-16; 'no' is mapped from the same field but was not seen live, and any other word is unknown.
- Garment measurements, verified 2026-12-16: The shop's size guide table (centimeters, garment measurements across the flat garment: sleeve, length, half chest, shoulders) read for sizes XS to XXXL on 2026-12-16. The guide is named for the product (T-Shirts + Silk-Cotton Polo) and covers a range of items, so it is recorded as retailer_generic. 2XL and 3XL on the chart are matched to XXL and XXXL.
- lucafaloni.com redirects www to the bare host and writes the path as /en/us/shop/<slug>. Links from other regions are rewritten to the US storefront (en/us, USD).
- robots.txt disallows /search for crawlers, and no SearchAction was found, so the search address is empty.
- The chart's sleeve row is read as the sleeve length from shoulder seam to cuff, as the shop's own note says.
- Checked 2026-12-16 by ordinary request: <https://www.lucafaloni.com/> gave 3 product links.
- Checked 2026-12-16 by ordinary request: <https://lucafaloni.com/en/us/shop/white-cashmere-cotton-t-shirt> gave title, fabric, 7 sizes, price, stock, 28 measurements.
- Online service, 2026-12-16: title, fabric, 7 sizes, price, stock, 28 measurements, in 1.6 s

### lululemon

- Find products, blocked 2026-12-16: robots.txt request through the worker was refused (403). No further requests were made.
- Read a product, blocked 2026-12-16: The shop refuses automated reading (403 on robots.txt). parse reads schema.org data and standard meta tags from the page the person has open; tested only on an invented fixture, never on a real lululemon page.
- Sizes and colors, untested: Depends on the real page's schema.org data, which was never seen.
- Stock, untested: Depends on the real page's schema.org data, which was never seen.
- Garment measurements, untested: Activewear size charts are body measurements; they would go in bodyRanges. The real chart was never seen.
- Blocked for automated requests as of 2026-12-16. Do not try the browser, other clients or mirrors.
- A fixture is not evidence: nothing here is verified on a real page.
- Checked 2026-12-16 by ordinary request: <https://www.lululemon.com/robots.txt> gave refused (blocked).

### Mango Man

- Find products, blocked 2026-12-16: shop.mango.com answered "too many requests" to every request on 2026-12-16: at 20:20, 20:27 and 20:49 UTC, the last one for a single product page. No product page was read. robots.txt also closes the search.
- Read a product, blocked 2026-12-16: shop.mango.com answered "too many requests" to every request on 2026-12-16: at 20:20, 20:27 and 20:49 UTC, the last one for a single product page. No product page was read. Reading a page the person has open uses the shared schema.org reader, which was never tried on a real Mango page.
- Sizes and colors, blocked 2026-12-16: shop.mango.com answered "too many requests" to every request on 2026-12-16: at 20:20, 20:27 and 20:49 UTC, the last one for a single product page. No product page was read. Reading a page the person has open uses the shared schema.org reader, which was never tried on a real Mango page.
- Stock, blocked 2026-12-16: shop.mango.com answered "too many requests" to every request on 2026-12-16: at 20:20, 20:27 and 20:49 UTC, the last one for a single product page. No product page was read. Reading a page the person has open uses the shared schema.org reader, which was never tried on a real Mango page.
- Garment measurements, blocked 2026-12-16: shop.mango.com answered "too many requests" to every request on 2026-12-16: at 20:20, 20:27 and 20:49 UTC, the last one for a single product page. No product page was read. Reading a page the person has open uses the shared schema.org reader, which was never tried on a real Mango page.
- robots.txt allows ordinary product pages, so this may be a limit and not a refusal. Until a page loads, the server does not contact the shop.
- Checked 2026-12-16 by ordinary request: <https://shop.mango.com/us/en/p/men/t-shirts/slim-fit/100-cotton-slim-fit-t-shirt_87040598> gave refused (rate_limited).
- Checked 2026-12-16 by ordinary request: <https://shop.mango.com/sitemap.xml> gave refused (rate_limited).
- Checked 2026-12-16 by ordinary request: <https://shop.mango.com/robots.txt> gave refused (rate_limited).

### Massimo Dutti

- Find products, blocked 2026-12-16: The shop refuses ordinary requests, so no search or listing is read.
- Read a product, partial 2026-12-16: read from a page opened in a real browser; ordinary requests are refused. Title, reference and image come from the page schema.org data.
- Sizes and colors, partial 2026-12-16: read from a page opened in a real browser; ordinary requests are refused.
- Stock, partial 2026-12-16: read from a page opened in a real browser; ordinary requests are refused. The page data lists stock by color, not by size, so size stock stays unknown; a sold-out banner that disagrees with the data is reported as a conflict.
- Garment measurements, partial 2026-12-16: read from a page opened in a real browser; ordinary requests are refused. One size at a time: read after the person opens the size guide and picks a size; the doubled chest is halved once. Without the open guide the result says so.
- Retrieval is the open page only. Do not contact the shop again from the server.
- No live check is saved.

### MR PORTER

- Find products, blocked 2026-12-16: Listing page refused with 403. Search pages are also disallowed in robots.txt.
- Read a product, blocked 2026-12-16: Ordinary requests are refused. Page reading is untested on a real page.
- Sizes and colors, untested: Depends on schema.org offers on the open page. Untested on a real page.
- Stock, untested: Untested on a real page.
- Garment measurements, untested: Reads any size table on the open page. Untested on a real page.
- The shop answered 403 to an ordinary request for a men's T-shirt listing, so nothing more was requested. robots.txt itself read fine.
- parse reads the page the person has open (schema.org Product data and visible tables). It is untested on a real page.
- The style code is taken only from a line labelled designer, brand or maker style.
- Checked 2026-12-16 by ordinary request: <https://www.mrporter.com/en-us/mens/clothing/t-shirts> gave refused (blocked).

### Mytheresa

- Find products, blocked 2026-12-16: A men's category page returned a robot-check page (window.isBotPage) with no products. robots.txt also disallows */search/. Not tried again.
- Read a product, blocked 2026-12-16: Ordinary request answered with a robot-check page. parse reads schema.org data and meta tags on the open page. Untested on a real page.
- Sizes and colors, untested: Untested on a real page.
- Stock, untested: Untested on a real page.
- Garment measurements, untested: The shop may publish garment measurements in its size notes; parse does not read them because their markup has not been seen. Untested.
- Mytheresa sells many brands: brand is the designer from the page data and is left empty when absent; the store is always mytheresa.
- Untested on a real page.
- Checked 2026-12-16 by ordinary request: <https://www.mytheresa.com/us/en/men/clothing/t-shirts> gave refused (blocked).

### Neiman Marcus

- Find products, blocked 2026-12-16: Search address taken from the home page SearchAction, but product pages are refused, so no candidates are read.
- Read a product, blocked 2026-12-16: robots.txt, the sitemap index and the home page loaded; a product page (/p/<name>-prod<id>) answered 403. Not retried. parse reads schema.org data from the open page and is untested on a real page.
- Sizes and colors, untested: parse splits length options into length; never seen on a real page.
- Stock, untested: Never seen on a real page.
- Garment measurements, untested: Never seen on a real page.
- Refuses product pages to automated reading: use the page the person has open (retrieval page).
- Checked 2026-12-16 by ordinary request: <https://www.neimanmarcus.com/p/alexandre-birman-easy-clarita-85-prod293390188> gave refused (blocked).

### NN.07

- Find products, verified 2026-12-16: Tee addresses from the regional sitemap (/en/us/sitemap.xml) by slug; one request; titles come from the slug. Confirmed by a saved live search check (npm run check:store --discover) on 2026-12-16.
- Read a product, verified 2026-12-16: Title, color, price in USD, composition, fit name (Regular fit), image. Checked on Clive 3323 tee in Black.
- Sizes and colors, verified 2026-12-16: S to XXL from schema.org variants.
- Stock, verified 2026-12-16: Per size from schema.org availability. Checked on the Clive 3323 tee.
- Garment measurements, verified 2026-12-16: Half chest, center back length and sleeve length per size in cm, retailer_product, read from the page state. Sizes not sold (XS) are rejected by the parser.
- Reads the US storefront (/en/us/, USD from the page schema.org data); other region paths are rewritten to it.
- Each color has its own page, so only the color of the opened page is returned.
- Garment measurements come from the page state (page.data.measurementChart), used only when its SKUs match the schema.org product. Values read as centimeters of "cm / in" pairs; half chest is flat.
- The website search is client-side (SearchAction ?search=), not checked, so searchUrl is null.
- Checked 2026-12-16 by ordinary request: <https://www.nn07.com/> gave 20 product links.
- Checked 2026-12-16 by ordinary request: <https://www.nn07.com/en/us/clive-3323-tee-black> gave title, fabric, 5 sizes, price, stock, 15 measurements.
- Checked 2026-12-16 by ordinary request: <https://www.nn07.com/en/us/clive-3323-tee-black> gave title, fabric, 5 sizes, price, stock, 15 measurements.
- Online service, 2026-12-16: title, fabric, 5 sizes, price, stock, 15 measurements, in 1.6 s

### Nordstrom

- Find products, blocked 2026-12-16: Search pages (/sr, /search) are disallowed by robots.txt, so discover is not implemented.
- Read a product, blocked 2026-12-16: robots.txt and sitemaps were readable, but a product page (/s/<name>/<id>) answered with an empty security-check script instead of product data. Not retried or opened in a browser. parse reads schema.org data from the open page and is untested on a real page.
- Sizes and colors, untested: parse splits length options (M Short, 42R) into length; never seen on a real page.
- Stock, untested: Read from schema.org offers on the open page; never seen on a real page.
- Garment measurements, untested: No product page was ever seen, so it is not known whether the shop publishes garment measurements.
- Refuses ordinary requests: use the page the person has open (retrieval page).
- The store item number in the address goes in reference, never in styleCode.
- Checked 2026-12-16 by ordinary request: <https://www.nordstrom.com/s/mens-the-cloud-jersey-quarter-zip/8356652> gave refused (blocked).

### Orlebar Brown

- Find products, verified 2026-12-16: T-shirts collection file (t-shirts/products.json), one request, links only. Confirmed by a saved live search check (npm run check:store --discover) on 2026-12-16.
- Read a product, verified 2026-12-16: Product file plus page: title, color, price in USD, 100% cotton, curved hem, images. Checked on OB-T White.
- Sizes and colors, verified 2026-12-16: XS to XXXL from the product file.
- Stock, verified 2026-12-16: Stock for each size from the product file.
- Garment measurements, unavailable 2026-12-16: The shop publishes only a body size guide in centimeters and inches (chest, neck, sleeve ranges); no garment measurements. Body ranges are kept as retailer_generic.
- Shopify shop. The product file has no currency, so it is read from the page (og:price:currency); the request got USD on 2026-12-16 but the shop can quote GBP to other regions and the adapter then reports GBP.
- searchUrl is null: no search address was checked.
- Fit comes from description words (Tailored fit). The size guide is a body chart (chest, neck, sleeve to wrist), kept as generic body ranges.
- Checked 2026-12-16 by ordinary request: <https://www.orlebarbrown.com/products/ob-t-white-t-shirts-259516> gave title, fabric, 7 sizes, price, stock, body chart.
- Checked 2026-12-16 by ordinary request: <https://www.orlebarbrown.com/> gave 20 product links.
- Checked 2026-12-16 by ordinary request: <https://www.orlebarbrown.com/products/ob-t-white-t-shirts-259516> gave title, fabric, 7 sizes, price, stock, body chart.
- Online service, 2026-12-16: title, fabric, 7 sizes, price, stock, in 3.7 s

### Pini Parma

- Find products, verified 2026-12-16: One request to collections/t-shirts/products.json?limit=30 returned 14 men's t-shirts on 2026-12-16. Links only.
- Read a product, verified 2026-12-16: Shopify product file plus the page. Title, brand, composition (50% cotton, 50% modal) and image read from black-jersey-t-shirt-made-in-italy on 2026-12-16.
- Sizes and colors, verified 2026-12-16: XS to 3XL read from the product file. The shop writes sizes as 'XS / 42 (IT-EU)/ 32 (US-UK)'; the letter is the size and the numbers are kept in the variant note.
- Stock, verified 2026-12-16: Stock per size from the product file (XS and 3XL in stock, S to XXL out of stock on 2026-12-16).
- Garment measurements, untested 2026-12-16: The size chart panel (mm_product_slide_panel_size) is empty in the page HTML; a script app (Kiwi sizing) fills it. Not tried in a browser. No measurements are claimed.
- The worker was served the European market (Shopify.country FR, prices in EUR), not the US storefront; the adapter reads the currency from the page and claims no price when the page is missing.
- The shop's barcode field holds the tail of the variant number, so no GTIN is taken from it.
- Color comes from a leading color word in the title only.
- Checked 2026-12-16 by ordinary request: <https://www.piniparma.com/> gave 12 product links.
- Checked 2026-12-16 by ordinary request: <https://www.piniparma.com/products/black-jersey-t-shirt-made-in-italy> gave title, fabric, 7 sizes, price, stock.
- Online service, 2026-12-16: title, fabric, 7 sizes, price, stock, in 3.2 s

### Poshmark

- Find products, blocked 2026-12-16: robots.txt disallows /search, so search pages are not read. Brand pages (for example /brand/Todd_Snyder) are allowed and list listing links, but no discover function was written or tested.
- Read a product, verified 2026-12-16: Two real men's listings read over http through the worker (a polo and a pocket tee): title, brand, price, color, condition, seller shop name. Schema.org data plus the page's embedded state.
- Sizes and colors, verified 2026-12-16: One variant with the listing's size (XL on both checked listings), read from the embedded size list. Multi-size listings show the first size only, with a note.
- Stock, partial 2026-12-16: In-stock read from schema.org and the inventory block on two live listings. The sold state is handled from inventory status or zero quantity and from OutOfStock, but no sold listing was seen live, so the exact sold wording is unconfirmed.
- Garment measurements, partial 2026-12-16: Seller free text (pit to pit, length and similar) is read only when each number has a written unit or the text states one unit. Tested on invented text only: neither live listing contained measurements. Marked retailer_product, landmark same only for pit to pit.
- Listings are one item each, though a seller may list several of one size; the page says so in a note.
- Seller is the public closet name only.
- /listing/ pages are allowed by robots.txt; /search, /api and /listings are not.
- Checked 2026-12-16 by ordinary request: <https://poshmark.com/listing/TODD-SNYDER-Pocket-Tee-XL-6b1c9f2b8925d3077896206a> gave title, 1 size, price, stock.
- Checked 2026-12-16 by ordinary request: <https://poshmark.com/listing/TODD-SNYDER-Pocket-Tee-XL-6b1c9f2b8925d3077896206a> gave title, price, stock.
- Checked 2026-12-16 by ordinary request: <https://poshmark.com/listing/Todd-Snyder-Mens-Polo-Shirt-6b170db530724ab69f7db8a7> gave title, fabric, 1 size, price, stock.
- Online service, 2026-12-16: title, 1 size, price, stock, in 1.6 s

### Proper Cloth

- Find products, unavailable 2026-12-16: No product listing or search file: robots.txt allows only category pages, and the sitemap lists categories, not products.
- Read a product, blocked 2026-12-16: robots.txt and sitemap.xml loaded; the t-shirts category page answered 202 (a security check), not product data. Not retried. parse reads schema.org data from the open page and is untested on a real page.
- Sizes and colors, unavailable 2026-12-16: Pieces are made to order, so there is no fixed size list.
- Stock, untested: Never seen on a real page.
- Garment measurements, untested: parse takes finished measurements only when the page states them; never seen on a real page.
- Made to order: each configured piece is individual and the maker is the shop.
- Host is propercloth.com; www.propercloth.com is a subdomain of it.
- Checked 2026-12-16 by ordinary request: <https://www.propercloth.com/shop/shirts/t-shirts> gave refused (bad_status).

### rag & bone

- Find products, untested: Shop search is disallowed by robots.txt and no men's T-shirt listing address was checked.
- Read a product, verified 2026-12-16: schema.org Product plus the data-product attribute: title, price, color, composition, fit text correct on Classic Slub Tee.
- Sizes and colors, verified 2026-12-16: XS to XXL from the shop's per-size data.
- Stock, verified 2026-12-16: Stock per size for the open color only (other colors need Product-Variation calls under /on/demandware.store/, which robots.txt disallows).
- Garment measurements, partial 2026-12-16: Only one size (M) is measured, as a text line: back length, chest, sweep, sleeve in inches. Chest and sweep are read as around-the-garment (42 in flat would be impossible), which is stated in a note. The full size guide sits behind /on/demandware.store/ and was not requested.
- Salesforce Commerce Cloud.
- Evidence: classic-slub-tee-M000T046G_100.
- Checked 2026-12-16 by ordinary request: <https://www.rag-bone.com/p/classic-slub-tee-M000T046G_100.html> gave title, fabric, 6 sizes, price, stock, 4 measurements.
- Online service, 2026-12-16: title, fabric, 6 sizes, price, stock, 4 measurements, in 1.6 s

### Ralph Lauren

- Find products, blocked 2026-12-16: The shop answered 403 on 2026-12-16 to one product address, which did not exist. No real page was requested after that.
- Read a product, blocked 2026-12-16: The shop answered 403 on 2026-12-16 to one product address, which did not exist. No real page was requested after that. Reading a page the person has open uses its schema.org data, tested on an invented page only.
- Sizes and colors, blocked 2026-12-16: The shop answered 403 on 2026-12-16 to one product address, which did not exist. No real page was requested after that. Reading a page the person has open uses its schema.org data, tested on an invented page only.
- Stock, blocked 2026-12-16: The shop answered 403 on 2026-12-16 to one product address, which did not exist. No real page was requested after that. Reading a page the person has open uses its schema.org data, tested on an invented page only.
- Garment measurements, blocked 2026-12-16: The shop answered 403 on 2026-12-16 to one product address, which did not exist. No real page was requested after that. Reading a page the person has open uses its schema.org data, tested on an invented page only.
- robots.txt allows product pages, so a real page deserves one more try on another day. Until one loads, the server does not contact the shop.
- robots.txt also disallows */search* and several product-variation endpoints.
- Fits are named (Classic, Custom Slim); that is kept as fit text, not as a measurement. Size charts open in a separate panel and were not seen.
- Color is not kept in the canonical address: how the shop encodes color in the link was not seen.
- Checked 2026-12-16 by ordinary request: <https://www.ralphlauren.com/men-clothing-t-shirts/classic-fit-cotton-jersey-t-shirt/0000000000.html> gave refused (blocked).

### Reiss

- Find products, blocked 2026-12-16: The shop answered 403 to the men's T-shirt listing on 2026-12-16 and asked for a long wait, so no product page was requested.
- Read a product, blocked 2026-12-16: The shop answered 403 to the men's T-shirt listing on 2026-12-16 and asked for a long wait, so no product page was requested. Reading a page the person has open uses the shared schema.org reader, which was never tried on a real Reiss page.
- Sizes and colors, blocked 2026-12-16: The shop answered 403 to the men's T-shirt listing on 2026-12-16 and asked for a long wait, so no product page was requested. Reading a page the person has open uses the shared schema.org reader, which was never tried on a real Reiss page.
- Stock, blocked 2026-12-16: The shop answered 403 to the men's T-shirt listing on 2026-12-16 and asked for a long wait, so no product page was requested. Reading a page the person has open uses the shared schema.org reader, which was never tried on a real Reiss page.
- Garment measurements, blocked 2026-12-16: The shop answered 403 to the men's T-shirt listing on 2026-12-16 and asked for a long wait, so no product page was requested. Reading a page the person has open uses the shared schema.org reader, which was never tried on a real Reiss page.
- The server does not contact this shop. A page the person has open is read by the shared reader.
- robots.txt closes /search to automated readers.
- Checked 2026-12-16 by ordinary request: <https://www.reiss.com/shop/gender-men-category-tshirts-0> gave refused (blocked).

### Saks Fifth Avenue

- Find products, blocked 2026-12-16: robots.txt answered 403 to the worker. Not retried.
- Read a product, blocked 2026-12-16: The shop refuses automated reading (403 on robots.txt). parse reads schema.org data from the open page and is untested on a real page.
- Sizes and colors, untested: parse splits length options into length; never seen on a real page.
- Stock, untested: Never seen on a real page.
- Garment measurements, untested: Never seen on a real page.
- Refuses ordinary requests: use the page the person has open (retrieval page).
- Checked 2026-12-16 by ordinary request: <https://www.saksfifthavenue.com/robots.txt> gave refused (blocked).

### Shopbop

- Find products, untested 2026-12-16: No listing with product links was found. The men's T-shirt listing that search engines know now leads to a page of designers. No search address is documented, and robots.txt closes filter and sort addresses.
- Read a product, verified 2026-12-16: A men's T-shirt (Lacoste) and a women's cardigan were both read correctly: title, maker, color, price, image, fabric and style number.
- Sizes and colors, verified 2026-12-16: Sizes for each color come from the page's own data, XS to 3XL on the men's T-shirt. Length options were not seen on a real page.
- Stock, partial 2026-12-16: Stock is known per colour only; individual sizes stay unknown. A sold-out colour marks all its sizes out of stock.
- Garment measurements, partial 2026-12-16: The maker's size table became body ranges, on both pages. No flat garment chart was seen.
- The maker (brand) is kept apart from the shop. "Style #" on the page is stored as styleCode; the number in the address goes in reference.
- Reads the hydration JSON as data only, never runs it.
- Checked 2026-12-16 by ordinary request: <https://www.shopbop.com/crew-neck-pima-cotton-jersey/vp/v=1/1559335016.htm> gave title, fabric, 7 sizes, price, stock, body chart.
- Checked 2026-12-16 by ordinary request: <https://www.shopbop.com/davies-charm-funnel-cardigan-madewell/vp/v=1/1563784245.htm> gave title, fabric, 7 sizes, price, body chart.
- Checked 2026-12-16 by ordinary request: <https://www.shopbop.com/davies-charm-funnel-cardigan-madewell/vp/v=1/1563784245.htm> gave title, fabric, 7 sizes, price, body chart.
- Online service, 2026-12-16: title, fabric, 7 sizes, price, stock, in 1.6 s

### SSENSE

- Find products, verified 2026-12-16: One request to the men's T-shirts listing, filtered by maker. It is a listing, not a search for the words. Gave 20 links on 2026-12-16.
- Read a product, verified 2026-12-16: Rick Owens basic long-sleeve tee: title, maker, price, composition, image and shop code read correctly.
- Sizes and colors, verified 2026-12-16: XS to XL read from the page data, with per-size barcode where the page gives one.
- Stock, verified 2026-12-16: Stock count per size read from the page data (in stock when above zero).
- Garment measurements, partial 2026-12-16: Per-size chest, length, shoulder and sleeve length read in cm (20 values for 5 sizes). The page does not say whether chest is flat or doubled, and gives no landmark for length.
- robots.txt allows product and men's listing pages, but disallows search queries (?q=), so no search address is used.
- Reads schema.org data plus the page's Next.js data chunks, which carry stock, barcode and garment measurements per size.
- Maker (brand) and the shop's own product code are kept apart. The shop code is stored as reference, never as styleCode: the page does not give a maker style code.
- Garment sheet labels chest, length, shoulder and sleeve length in cm without saying flat or doubled. Values are plausible flat widths, so they are read as flat, which is the shop's unstated convention.
- Model size and body measurements on the page are ignored.
- Checked 2026-12-16 by ordinary request: <https://www.ssense.com/> gave 20 product links.
- Checked 2026-12-16 by ordinary request: <https://www.ssense.com/en-us/men/product/rick-owens/black-stone-basic-ls-t-shirt/939039135> gave title, fabric, 5 sizes, price, stock, 20 measurements.
- Online service, 2026-12-16: title, fabric, 5 sizes, price, stock, 20 measurements, in 1.6 s

### Suitsupply

- Find products, blocked 2026-12-16: The shop answered 403 to its home page on 2026-12-16, so no product page was requested.
- Read a product, blocked 2026-12-16: The shop answered 403 to its home page on 2026-12-16, so no product page was requested. Reading a page the person has open uses the shared schema.org reader, which was never tried on a real Suitsupply page.
- Sizes and colors, blocked 2026-12-16: The shop answered 403 to its home page on 2026-12-16, so no product page was requested. Reading a page the person has open uses the shared schema.org reader, which was never tried on a real Suitsupply page.
- Stock, blocked 2026-12-16: The shop answered 403 to its home page on 2026-12-16, so no product page was requested. Reading a page the person has open uses the shared schema.org reader, which was never tried on a real Suitsupply page.
- Garment measurements, blocked 2026-12-16: The shop answered 403 to its home page on 2026-12-16, so no product page was requested. Reading a page the person has open uses the shared schema.org reader, which was never tried on a real Suitsupply page.
- The server does not contact this shop. A page the person has open is read by the shared reader.
- robots.txt closes /search to automated readers.
- Checked 2026-12-16 by ordinary request: <https://www.suitsupply.com/> gave refused (blocked).

### Sunspel

- Find products, verified 2026-12-16: Men's T-shirts collection file (mens-tshirts/products.json), one request, links only. Confirmed by a saved live search check (npm run check:store --discover) on 2026-12-16.
- Read a product, verified 2026-12-16: Product file plus page. Title, brand, color from the title, price in USD from og:price:currency. Checked on the Classic T-shirt in White.
- Sizes and colors, verified 2026-12-16: XXS to XXXL from the product file.
- Stock, verified 2026-12-16: In stock or out of stock for each size from the product file.
- Garment measurements, verified 2026-12-16: Product Measurements table (1/2 chest, sleeve length, back length) in centimeters, read as retailer_product flat measurements; the body chart is kept as generic body ranges. Composition percentage is not on the page, so it is left empty.
- Reads the US storefront (us.sunspel.com, USD). www.sunspel.com quotes GBP from the same product file, so every address is rewritten to the US host and the currency is read from the page meta tag, never assumed.
- The shop disallows /search in robots.txt, so searchUrl is null.
- Fit is a word in the page (slim, regular); garment sizes are flat half-chest numbers in centimeters.
- Checked 2026-12-16 by ordinary request: <https://us.sunspel.com/products/mens-short-sleeve-crew-neck-t-shirt-white> gave title, 8 sizes, price, stock, 24 measurements, body chart.
- Checked 2026-12-16 by ordinary request: <https://www.sunspel.com/> gave 20 product links.
- Checked 2026-12-16 by ordinary request: <https://us.sunspel.com/products/mens-short-sleeve-crew-neck-t-shirt-white> gave title, 8 sizes, price, stock, 24 measurements, body chart.
- Checked 2026-12-16 by ordinary request: <https://us.sunspel.com/products/mens-short-sleeve-crew-neck-t-shirt-white> gave title, 8 sizes, price, stock, 24 measurements, body chart.
- Online service, 2026-12-16: title, 8 sizes, price, stock, 24 measurements, in 3.2 s

### THE OUTNET

- Find products, partial 2026-12-16: One request to the men's tops collection page; T-shirt links are read from the data inside it. Only the first page of the list, and it gave a single T-shirt on the day. The site's own SearchAction address is malformed, so searchUrl is null.
- Read a product, verified 2026-12-16: Off-White cotton-jersey tee read over http from schema.org Product data: title, brand, current price, colour and image.
- Sizes and colors, verified 2026-12-16: Size and colour are taken from each offer's address (Shirt Size and Color query values): XS-style letter sizes as listed. Shop also converts sizes by country; only the listed letter size is used.
- Stock, verified 2026-12-16: Stock per size from each offer's availability.
- Garment measurements, unavailable 2026-12-16: No garment or body table on the page. 'Model is 185cm and is wearing a Medium' is not used as a measurement. Composition was not stated for the tee checked.
- Sells menswear as well as womenswear: men's collections (clothing, tops, polo shirts, designers) exist as of 2026-12-16.
- Designer goods and past seasons at reduced prices. They are new, not used. Current price only; no compare-at price is read.
- Brand is the designer, kept apart from the store. The sku is not a named style code, so styleCode is not set.
- Checked 2026-12-16 by ordinary request: <https://www.theoutnet.com/> gave 1 product link.
- Checked 2026-12-16 by ordinary request: <https://www.theoutnet.com/> gave refused (failed).
- Checked 2026-12-16 by ordinary request: <https://www.theoutnet.com/en-us/products/off-white-logo-print-cotton-jersey-t-shirt> gave title, 5 sizes, price, stock.
- Online service, 2026-12-16: title, 5 sizes, price, stock, in 1.7 s

### The RealReal

- Find products, blocked 2026-12-16: The men's T-shirt category page was refused (403).
- Read a product, blocked 2026-12-16: robots.txt is readable and allows product pages, but the shop refused the category page (403), so no listing address could be found or read. parse is tested only on an invented schema.org fixture.
- Sizes and colors, untested: Not seen on a real page.
- Stock, untested: Not seen on a real page.
- Garment measurements, untested: Seller or authenticator text, if any, would be read by the free-text rules. Not seen on a real page.
- Blocked on 2026-12-16; no other client was tried.
- Checked 2026-12-16 by ordinary request: <https://www.therealreal.com/shop/men/t-shirts> gave refused (blocked).

### Theory

- Find products, blocked 2026-12-16: A product page answered 403; no further requests. Shop search is disallowed by robots.txt.
- Read a product, blocked 2026-12-16: Ordinary requests are refused (403). parse reads schema.org data from the page the person has open; tested on an invented fixture only, no real Theory page was seen.
- Sizes and colors, blocked 2026-12-16: Refused; nothing seen on a real page.
- Stock, blocked 2026-12-16: Refused; nothing seen on a real page.
- Garment measurements, blocked 2026-12-16: Refused; nothing claimed.
- Salesforce Commerce Cloud. robots.txt and sitemaps were readable; the product page returned 403.
- Checked 2026-12-16 by ordinary request: <https://www.theory.com/men/t-shirts-and-polos/essential-tee-in-cosmos-slub-cotton/I0194520_100.html> gave refused (blocked).

### Todd Snyder

- Find products, blocked 2026-12-16: The T-shirts collection page answered 403. Nothing else was asked.
- Read a product, blocked 2026-12-16: Ordinary requests are refused (403). parse reads schema.org data from the page the person has open; it was tested on an invented fixture only, no real Todd Snyder page was seen.
- Sizes and colors, blocked 2026-12-16: Refused; sizes would come from schema.org variants of the open page, unseen on a real page.
- Stock, blocked 2026-12-16: Refused; same note.
- Garment measurements, blocked 2026-12-16: Refused; no real page seen, nothing claimed.
- Shopify storefront. robots.txt was readable, but the collection page returned 403. No product page was requested or seen.
- Checked 2026-12-16 by ordinary request: <https://www.toddsnyder.com/collections/t-shirts> gave refused (blocked).

### Tom Ford

- Find products, verified 2026-12-16: One request to the men's polos and T-shirts listing. It returns polos too. It is a listing, not a search for the words: robots.txt closes addresses with parameters. Gave 15 links on 2026-12-16.
- Read a product, verified 2026-12-16: Title, brand, price, currency, composition, five images and product reference read from a real T-shirt page. The Product block is nested inside a WebPage block (mainEntity).
- Sizes and colors, verified 2026-12-16: Italian sizes 44 to 60 read one per size exactly as written on a real page.
- Stock, verified 2026-12-16: Stock by size read from the size list (disabled and Out of Stock marking). One real page: 44 out of stock, the rest available.
- Garment measurements, unavailable 2026-12-16: The size chart is only an IT/FR to UK/US letter conversion with no body or garment measurements. Not read.
- Host is tomfordfashion.com. tomford.com is a different (beauty) site and is not this store.
- Each colour is its own page, so the canonical address keeps the colour in the path. The colour code (WAB) and the SKU are not called style or colour codes on the page and are not recorded as such; the SKU goes in reference.
- The description says Sample size: 48. That is a model note, not fit evidence, and is not used.
- Evidence: one T-shirt page checked 2026-12-16.
- Checked 2026-12-16 by ordinary request: <https://www.tomfordfashion.com/> gave 15 product links.
- Checked 2026-12-16 by ordinary request: <https://www.tomfordfashion.com/en-us/lyocell-cotton-crew-neck/JCS004-JMT012-WAB.html> gave title, fabric, 9 sizes, price, stock.
- Checked 2026-12-16 by ordinary request: <https://www.tomfordfashion.com/en-us/lyocell-cotton-crew-neck/JCS004-JMT012-WAB.html> gave title, fabric, 9 sizes, price, stock.
- Online service, 2026-12-16: title, fabric, 9 sizes, price, stock, in 1.6 s

### True Classic

- Find products, verified 2026-12-16: One request to the shop's own search, product links only. Gave 12 links on 2026-12-16.
- Read a product, verified 2026-12-16: The shop runs on Shopify. Title, price, fabric and images read from the public product file on a real tee and on a 6-pack. Colour is not an option on single-colour pages, so it is left blank.
- Sizes and colors, verified 2026-12-16: S to 4XL read. Tall and Short lengths are separate products on this shop, so no length option appeared on the pages checked; a Length option would go in the length field.
- Stock, verified 2026-12-16: Stock by size read from the product file; 4XL was sold out on a pack.
- Garment measurements, unavailable: The size guide recommends a size from body weight and height. It has no chest or garment numbers, so nothing is used as a body or garment chart.
- Multi-packs are flagged as not a single tee; the price stays as listed.
- The generic fabric reader keeps only the last fibre of "60% combed ringspun cotton/40% polyester"; this adapter reads the full list.
- Checked 2026-12-16 by ordinary request: <https://www.trueclassictees.com/> gave 12 product links.
- Checked 2026-12-16 by ordinary request: <https://www.trueclassictees.com/products/the-staple-6-pack> gave title, fabric, 7 sizes, price, stock.
- Checked 2026-12-16 by ordinary request: <https://www.trueclassictees.com/products/white-crew-neck-tee> gave title, fabric, 7 sizes, price, stock.
- Checked 2026-12-16 by ordinary request: <https://www.trueclassictees.com/products/white-crew-neck-tee> gave title, fabric, 7 sizes, price, stock.
- Online service, 2026-12-16: title, fabric, 7 sizes, price, stock, in 4.7 s

### Uniqlo

- Find products, blocked 2026-12-16: robots.txt disallows search?q= and filtered lists. The product sitemap lists addresses without names, so it cannot answer a request.
- Read a product, verified 2026-12-16: Crew Neck T-Shirt page read through the ordinary request: title, composition, fit words, price, colors. Product data is the page state.
- Sizes and colors, verified 2026-12-16: XXS to 3XL read from the page state.
- Stock, verified 2026-12-16: Stock by color and size from the shop public stock file that the page itself loads (/api/commerce/.../l2s). Checked on one product.
- Garment measurements, blocked 2026-12-16: The garment chart is only on /<country>/<lang>/size/<id>_size.html, which robots.txt disallows. No other permitted source was found, so none are claimed.
- Colors that share a name carry their color code in the name.
- Checked 2026-12-16 by ordinary request: <https://www.uniqlo.com/us/en/products/E422992-000> gave title, fabric, 8 sizes, price, stock.
- Online service, 2026-12-16: title, fabric, 8 sizes, price, stock, in 3.1 s

### Vestiaire Collective

- Find products, blocked 2026-12-16: robots.txt on www.vestiairecollective.com returned 403.
- Read a product, blocked 2026-12-16: The shop refuses automated reading (403), so no listing was fetched. parse is tested only on an invented schema.org fixture.
- Sizes and colors, untested: Not seen on a real page.
- Stock, untested: Not seen on a real page.
- Garment measurements, untested: Not seen on a real page.
- Blocked on 2026-12-16; no other client was tried.
- The lookalike host vestiaire.com serves a bot check page and is not part of this store.
- Checked 2026-12-16 by ordinary request: <https://www.vestiairecollective.com/robots.txt> gave refused (blocked).

### Vince

- Find products, verified 2026-12-16: One request to the men's T-shirts and polos listing. It is a listing, not a search for the words: robots.txt closes the search page. Gave 3 links on 2026-12-16.
- Read a product, verified 2026-12-16: schema.org Product in the page: title, brand, price, color, composition, image correct on Linen Crew Neck T-Shirt.
- Sizes and colors, verified 2026-12-16: XS to XXL from schema.org size list.
- Stock, partial 2026-12-16: The page gives stock for the open color only, not by size, so each size stays unknown. Stock by size sits behind an address that robots.txt does not allow.
- Garment measurements, partial 2026-12-16: Only a brand-wide body guide (chest and waist ranges in inches, retailer_generic). No garment measurements on the product page.
- Salesforce Commerce Cloud. Search and refinement query strings are disallowed by robots.txt.
- Evidence: linen-crew-neck-t-shirt-M92259596AOPTICWHITE.
- Checked 2026-12-16 by ordinary request: <https://www.vince.com/> gave 3 product links.
- Checked 2026-12-16 by ordinary request: <https://www.vince.com/product/linen-crew-neck-t-shirt-M92259596AOPTICWHITE.html> gave title, fabric, 6 sizes, price, body chart.
- Online service, 2026-12-16: title, fabric, 6 sizes, price, in 1.7 s

### Vuori

- Find products, untested 2026-12-16: The shop's /search is disallowed in robots.txt, and no men's T-shirt listing or search file was confirmed. discover is not implemented.
- Read a product, verified 2026-12-16: Strato Tech Tee read over http from schema.org data (ProductGroup with variants) on vuoriclothing.com. The shop is a script-built storefront; the Shopify .js file returned not found, so it is not used.
- Sizes and colors, verified 2026-12-16: Colour and size pairs from the schema.org variants: XXS to 3XL across 12 colours.
- Stock, verified 2026-12-16: Stock per colour and size from each variant's schema.org availability.
- Garment measurements, partial 2026-12-16: Only a men's body chart (chest, inches and cm) for the whole range, stored in bodyRanges as retailer_generic. No garment measurements are published. The '29 in body length' fit note is not used as a measurement.
- Real host is vuoriclothing.com; vuori.com redirects there.
- Each colour has its own page; the page shows the colours of the group.
- Size guide is the page's productSizeChart data, not a table.
- Checked 2026-12-16 by ordinary request: <https://vuoriclothing.com/products/strato-tech-tee> gave title, fabric, 8 sizes, price, stock, body chart.
- Online service, 2026-12-16: title, fabric, 8 sizes, price, stock, in 3.1 s

### YOOX

- Find products, blocked 2026-12-16: The product page request was refused (403). No listing was requested.
- Read a product, blocked 2026-12-16: Product page refused (403) through the worker; robots.txt itself was readable and disallows /item?*, */itemDetails* and /itemsizeguide*. parse reads schema.org data and meta tags from the page the person has open; tested only on an invented fixture.
- Sizes and colors, untested: Real page never seen.
- Stock, untested: Real page never seen.
- Garment measurements, untested: YOOX may publish per-item garment measurements, but the page was refused, so this is unconfirmed. The /itemsizeguide path is disallowed in robots.txt.
- Multi-brand outlet with past seasons at reduced prices. Goods are new, not used.
- Brand is read only from the page's schema.org brand; the site name is never used as the brand. The item code in the address is not a style code.
- Blocked for automated requests as of 2026-12-16.
- Checked 2026-12-16 by ordinary request: <https://www.yoox.com/us/10090092JE/item> gave refused (blocked).

### Zara

- Find products, blocked 2026-12-16: The shop refuses ordinary requests, so no search or listing is read.
- Read a product, partial 2026-12-16: read from a page opened in a real browser; ordinary requests are refused. Title, brand, composition and image come from the page schema.org data.
- Sizes and colors, partial 2026-12-16: read from a page opened in a real browser; ordinary requests are refused.
- Stock, partial 2026-12-16: read from a page opened in a real browser; ordinary requests are refused. Stock is per size and color from the page data.
- Garment measurements, partial 2026-12-16: read from a page opened in a real browser; ordinary requests are refused. The garment table is read only when the person has opened the size guide on that page; otherwise the result says so.
- Retrieval is the open page only. Do not contact the shop again from the server.
- No live check is saved.

### Zegna

- Find products, unavailable 2026-12-16: The shop's public product list can be read, but at 6 MB it is larger than the 4 MB that Forma's online reader may take in for one store, so a search does not use it. A pasted link works.
- Read a product, partial 2026-12-16: Title, brand, price, image and reference (productCode meta) from schema.org and meta tags on one real T-shirt page. No composition on that page; no style code named as such.
- Sizes and colors, untested: The page draws its size list with a script after it loads, so an ordinary request does not contain it. The page the person has open may show it, which nobody has checked.
- Stock, untested: The page draws its size list with a script after it loads, so an ordinary request does not contain it. The page the person has open may show it, which nobody has checked.
- Garment measurements, partial 2026-12-16: The size guide is one general body chart for the whole range (IT sizes 44-64 against chest, waist, hip, in and cm, marked as an approximate conversion). Read as retailer_generic body ranges in cm. No garment measurements published.
- Sizes are Italian (44, 46, 50 ...) and are kept as the shop writes them. The page lists INT, US and UK equivalents but they are not used to rename sizes.
- Table rows sit inside template tags; the adapter removes the tags before reading them.
- Evidence: one US T-shirt page checked 2026-12-16.
- Checked 2026-12-16 by ordinary request: <https://www.zegna.com/> gave 20 product links.
- Checked 2026-12-16 by ordinary request: <https://www.zegna.com/us-en/ready-to-wear/t-shirts/product.dark-brown-premium-cotton-t-shirt.37722869/> gave title, price, body chart.
- Checked 2026-12-16 by ordinary request: <https://www.zegna.com/us-en/ready-to-wear/t-shirts/product.dark-brown-premium-cotton-t-shirt.37722869/> gave title, price.
- Checked 2026-12-16 by ordinary request: <https://www.zegna.com/us-en/ready-to-wear/t-shirts/product.dark-brown-premium-cotton-t-shirt.37722869/> gave title, price.
- Online service, 2026-12-16: title, 1 size, price, in 1.6 s
