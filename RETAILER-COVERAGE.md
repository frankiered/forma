# Store coverage

Generated on 2026-12-17 by `npm run coverage` from each store's record and saved live checks. Counts are out of 62.

- **Verified:** a real page gave the right answer on the date shown.
- **Partial:** works with the gap that is named.
- **Blocked:** the store refuses automated reading. Forma does not work around that. The page you have open can still be sent to it.
- **Unavailable:** the store does not publish it.
- **Untested:** never seen on a real page, whatever the tests with invented pages say.

| | Verified | Partial | Blocked | Unavailable | Untested |
|---|---|---|---|---|---|
| Find products | 29 | 5 | 26 | 2 | 0 |
| Read a product | 33 | 4 | 25 | 0 | 0 |
| Sizes and colors | 32 | 5 | 8 | 1 | 16 |
| Stock | 27 | 10 | 8 | 0 | 17 |
| Garment measurements | 5 | 12 | 10 | 9 | 26 |

The online service itself read a product page at 27 of the 28 stores where it was tried. The other checks were made from a computer at home.

## By store

| Store | Find products | Read a product | Sizes and colors | Stock | Garment measurements |
|---|---|---|---|---|---|
| A.P.C. | verified | verified | verified | verified | unavailable |
| Abercrombie & Fitch | blocked | partial | partial | partial | partial |
| Alo | verified | verified | verified | verified | unavailable |
| Arc'teryx ReGEAR | partial | verified | verified | verified | untested |
| Banana Republic | verified | verified | verified | verified | untested |
| Bloomingdale’s | blocked | blocked | untested | untested | untested |
| Boggi Milano | verified | verified | verified | partial | partial |
| Brunello Cucinelli | blocked | blocked | untested | untested | untested |
| Buck Mason | verified | verified | verified | partial | verified |
| Carhartt Reworked | verified | verified | verified | verified | untested |
| Club Monaco | verified | verified | verified | verified | unavailable |
| COS | blocked | blocked | blocked | blocked | blocked |
| Cuts | verified | verified | partial | verified | untested |
| eBay | blocked | blocked | untested | untested | untested |
| END. Clothing | verified | verified | verified | verified | unavailable |
| Everlane | verified | verified | verified | verified | verified |
| Farfetch | blocked | blocked | untested | untested | untested |
| FWRD | blocked | blocked | untested | untested | untested |
| Geartrade | verified | verified | verified | verified | untested |
| Grailed | blocked | blocked | untested | untested | untested |
| INA NYC | partial | verified | verified | verified | untested |
| J.Crew | verified | verified | verified | verified | blocked |
| James Perse | verified | verified | verified | verified | unavailable |
| John Smedley | blocked | blocked | blocked | blocked | blocked |
| Justin Reed | verified | verified | verified | verified | partial |
| Levi's SecondHand | verified | verified | verified | verified | untested |
| Loro Piana | blocked | blocked | untested | untested | untested |
| Luca Faloni | verified | verified | verified | partial | verified |
| lululemon | blocked | blocked | untested | untested | untested |
| Mango Man | blocked | blocked | blocked | blocked | blocked |
| Marrkt | verified | verified | verified | verified | untested |
| Massimo Dutti | partial | partial | partial | partial | partial |
| MR PORTER | blocked | blocked | untested | untested | untested |
| Mytheresa | blocked | blocked | untested | untested | untested |
| Neiman Marcus | blocked | blocked | untested | untested | untested |
| NN.07 | verified | verified | verified | verified | verified |
| Nordstrom | blocked | blocked | untested | untested | untested |
| Orlebar Brown | verified | verified | verified | verified | unavailable |
| Pini Parma | verified | verified | verified | verified | untested |
| Poshmark | partial | verified | verified | partial | partial |
| Proper Cloth | unavailable | blocked | unavailable | untested | untested |
| rag & bone | verified | verified | verified | verified | partial |
| Ralph Lauren | blocked | blocked | blocked | blocked | blocked |
| Reiss | blocked | blocked | blocked | blocked | blocked |
| Saks Fifth Avenue | blocked | blocked | untested | untested | untested |
| Shopbop | verified | verified | verified | partial | partial |
| SSENSE | verified | verified | verified | verified | partial |
| Suitsupply | blocked | blocked | blocked | blocked | blocked |
| Sunspel | verified | verified | verified | verified | verified |
| THE OUTNET | verified | verified | verified | verified | unavailable |
| The RealReal | blocked | blocked | untested | untested | untested |
| Theory | blocked | blocked | blocked | blocked | blocked |
| Todd Snyder | blocked | blocked | blocked | blocked | blocked |
| Tom Ford | verified | verified | verified | verified | unavailable |
| True Classic | verified | verified | verified | verified | unavailable |
| Uniqlo | blocked | verified | verified | verified | blocked |
| Vestiaire Collective | blocked | blocked | untested | untested | untested |
| Vince | verified | verified | verified | partial | partial |
| Vuori | unavailable | verified | verified | verified | partial |
| YOOX | blocked | blocked | untested | untested | untested |
| Zara | partial | partial | partial | partial | partial |
| Zegna | verified | partial | partial | partial | partial |

## Gaps and evidence

### A.P.C.

- Find products, verified 2026-12-16: Men's collections by garment from the public collection files, 2 to 3 requests each, with the surplus collections: 109 tees, 47 polos, 92 shirts, 116 knitwear, 104 jackets, 49 trousers, 64 jeans, 13 shorts on 2026-12-16. Price in USD, color, size, stock and picture on every piece; the fabric is named on about a third. The suits collection was empty. Only products tagged as men's count; some of them are sold to women as well.
- Read a product, verified 2026-12-16: Product .js file read; title, brand, price, colour, code, composition and fit text correct on Kyle T-shirt.
- Sizes and colors, verified 2026-12-16: XS to 3XL from the Size option.
- Stock, verified 2026-12-16: Stock per color and size from the product file (available flag).
- Garment measurements, unavailable 2026-12-16: No measurement table on the product page; the size guide is not in the page. Nothing was guessed.
- Shopify store. robots.txt allows products and the .js file.
- Color option reads like JAA - Khaki green: the code is stored as colourCode, the name as colour.
- Evidence: kyle-t-shirt-coeio-h26929_jaa.
- The garment comes from the shop's own type, because titles such as "Trucker Sweater" mislead. Overshirts count as shirts.
- Checked 2026-12-17 by ordinary request: <https://www.apc-us.com/> gave lists with 109 t-shirt, 47 polo, 92 shirt, 116 knitwear, 104 jacket, 49 trousers, 64 jeans, 13 shorts.
- Checked 2026-12-16 by ordinary request: <https://www.apc-us.com/products/kyle-t-shirt-coeio-h26929_jaa> gave title, fabric, 7 sizes, price, stock.
- Online service, 2026-12-16: title, fabric, 7 sizes, price, stock, in 3.1 s

### Abercrombie & Fitch

- Find products, blocked 2026-12-16: The shop answers Forma's online reader with a "Client Challenge" page, which is a check for robots. The listing is not asked for again.
- Read a product, partial 2026-12-16: Title, brand, every colour of the style, price, fabric and image come from a page the person has open; the shop answers Forma's online reader with a "Client Challenge" page, which is a check for robots, so it is not asked.
- Sizes and colors, partial 2026-12-16: XS to XXL, with Regular and Tall kept as a length when the style has them, from a page the person has open; the shop answers Forma's online reader with a "Client Challenge" page, which is a check for robots, so it is not asked.
- Stock, partial 2026-12-16: An available or unavailable status for each size, from a page the person has open; the shop answers Forma's online reader with a "Client Challenge" page, which is a check for robots, so it is not asked.
- Garment measurements, partial 2026-12-16: Only the base size (M) has a garment number, shoulder to hem, on the page. The full size chart is not on the page.
- One address per style; colours are read from the one page.
- An ordinary request from a home connection was answered on 2026-12-16, and one from the cloud was not. Forma does not try to look like something else.
- Checked 2026-12-16 by ordinary request: <https://www.abercrombie.com/> gave 20 product links.
- Checked 2026-12-16 by ordinary request: <https://www.abercrombie.com/shop/us/p/premium-heavyweight-20-tee-58965824> gave title, fabric, 6 sizes, price, stock, 1 measurement.
- Online service, 2026-12-16: nothing (not_a_product)

### Alo

- Find products, verified 2026-12-16: Men's collections by garment from the public collection files, 2 to 3 requests each: 78 tees, 11 polos, 15 shirts, 194 knitwear, 92 jackets, 202 trousers, 122 shorts on 2026-12-16. Price in USD, color, size, stock and picture on every piece. The fabric is only on the product's own page. Each color is a piece of its own. Tank tops are left out, and there is no men's jeans collection. Only products of a type that starts with "Men:" count, so nothing for women gets in.
- Read a product, verified 2026-12-16: Product file (.js) and page read over http on a men's tee. Title, brand Alo Yoga, price, colour and sizes match the page.
- Sizes and colors, verified 2026-12-16: Colour and size options from the product file: S to 2XL. One colour per page.
- Stock, verified 2026-12-16: Per size stock from the product file's available flag.
- Garment measurements, unavailable 2026-12-16: The size guide is loaded by a script chunk and is not in the page or product file. Review fit-model text is not used. No garment or body numbers were taken.
- Shopify. Each colour has its own page and handle.
- Composition is read from the page's fabrication field, not from reviews.
- Prices can differ by colour (sale colours).
- Pieces for everyone carry both sizes ("M MEN/L WOMEN"); the men's size is kept.
- Checked 2026-12-17 by ordinary request: <https://www.aloyoga.com/> gave lists with 78 t-shirt, 11 polo, 15 shirt, 194 knitwear, 92 jacket, 202 trousers, 122 shorts.
- Checked 2026-12-16 by ordinary request: <https://www.aloyoga.com/products/m1205r-conquer-reform-crewneck-short-sleeve-black> gave title, fabric, 5 sizes, price, stock.
- Online service, 2026-12-16: title, fabric, 5 sizes, price, stock, in 3.1 s

### Arc'teryx ReGEAR

- Find products, partial 2026-12-16: Public collection files, 1 to 2 requests for each garment: 43 tees, 8 polos, 9 shirts, 29 knitwear, 95 jackets, 75 trousers, 47 shorts on 2026-12-16. Size, color and stock on every piece. The currency is taken to be USD and was not seen on any page of the shop. Insulated jackets have a collection that was not read.
- Read a product, verified 2026-12-17: One piece was read by the online service on 2026-12-17. Its name, maker, price, size and stock agree with the list.
- Sizes and colors, verified 2026-12-17: On that page each size has its own price and stock. The lists have sizes too.
- Stock, verified 2026-12-17: In stock and sold out were both read on that page.
- Garment measurements, untested: No product page of this shop was opened, so this is proven with invented pages only. One product stands for many pieces, so its text holds no measurements of a single one.
- Arc'teryx's own second-hand shop. The same size in two states is shown once, at its lower price.
- The brand calls tees shirts. Tee or shirt is decided from the name and the description, and what neither settles is left out, as are tanks and bibs.
- Checked 2026-12-17 by cloud: <https://www.resale.arcteryx.com/products/diode-mx-pant-mens_x000009124_gnosis> gave title, 3 sizes, price, stock.
- Checked 2026-12-17 by ordinary request: <https://www.resale.arcteryx.com/> gave lists with 43 t-shirt, 8 polo, 9 shirt, 29 knitwear, 95 jacket, 75 trousers, 47 shorts.

### Banana Republic

- Find products, verified 2026-12-16: Men's listings by garment, 3 requests each: 21 tees, 22 polos, 21 shirts, 22 knitwear, 48 jackets, 41 trousers, 18 jeans, 17 shorts on 2026-12-16. Price, stock and picture for each color. The lists do not name sizes or fabric. Each page gives the first 30 colors and loads the rest with a script from another host, so the lists are a part of what the shop sells. robots.txt closes the search page.
- Read a product, verified 2026-12-16: Title, brand, colours, price and fabric read from schema.org data and the streamed page data on a real tee page.
- Sizes and colors, verified 2026-12-16: XS to XXL read for the style on a real tee page.
- Stock, verified 2026-12-16: Each size carries a stock status.
- Garment measurements, untested: The size chart is drawn by a script from a data file and was not read.
- Only bananarepublic.gap.com belongs to this store. Other gap.com shops are different stores.
- The product id in the address is one color; the page lists every color of the style.
- Checked 2026-12-17 by ordinary request: <https://bananarepublic.gap.com/> gave lists with 21 t-shirt, 22 polo, 21 shirt, 22 knitwear, 48 jacket, 41 trousers, 18 jeans, 17 shorts.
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

- Find products, verified 2026-12-16: Lists of all eight garments from the US sections: tshirt 38, polo 36, shirt 41, knitwear 45, jacket 37, trousers 54, jeans 22, shorts 6. The shop gives twelve tiles a request, and at most three requests are made, so tees, shirts, knitwear, trousers, outerwear and blazers are only the first part of their sections. Each color is a piece with its own page, price and picture. No sizes and no stock in the lists. A swatch carries a color code without a name, so a few colors that no other tile names are empty. Shackets count as jackets and are mostly missing, because the overshirt section is read for shirts only. Confirmed by a saved live check (npm run check:store --lists) on 2026-12-16.
- Read a product, verified 2026-12-16: Page microdata and attribute list on pima-cotton-jersey-t-shirt-BO24C005801 (en_US, USD): title, color, composition (Cotton 100% read as 100% cotton), price and image on 2026-12-16. The page has no schema.org Product block, so the adapter reads the page markup.
- Sizes and colors, verified 2026-12-16: XS to XXXL read from the size list on 2026-12-16. Each color has its own page (code ends in the color number).
- Stock, partial 2026-12-16: Stock per size is read from each size's availability tag. All seven sizes showed InStock on 2026-12-16; sold-out sizes were not seen on a real page, only on the invented fixture.
- Garment measurements, partial 2026-12-16: The linked size chart page lists garment measurements (body length, half chest, half waist, shoulder, sleeve) per size, but as ranges such as 49-51. A range is not a garment measurement, so none is used; the cells are listed as rejected. The chart is for the tee type, so it would be retailer_generic.
- robots.txt disallows */search? for crawlers, so the search address is a link for the person only.
- The page also shows the model's body (height, chest, waist). That is not read as a garment or body chart.
- US storefront en_US served in USD on 2026-12-16.
- The sections are read in the form that the page itself asks for (start, sz and format=page-element). The shop answers with twelve tiles whatever sz says.
- Checked 2026-12-17 by ordinary request: <https://www.boggi.com/> gave lists with 38 t-shirt, 36 polo, 41 shirt, 45 knitwear, 37 jacket, 54 trousers, 22 jeans, 6 shorts.
- Checked 2026-12-17 by ordinary request: <https://www.boggi.com/> gave lists with 38 t-shirt, 36 polo, 41 shirt, 45 knitwear, 37 jacket, 54 trousers, 22 jeans, 6 shorts.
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

- Find products, verified 2026-12-16: Men's collections by garment from the public page data, 1 to 4 requests each: 94 tees, 8 polos, 46 shirts, 58 knitwear, 58 jackets, 37 trousers, 21 jeans, 12 shorts on 2026-12-16. Price in USD, color, size, stock and picture on every piece. The fabric is named without percentages. Each color is a piece of its own. Tank tops and ties are left out. collections.json was not read: robots.txt does not allow addresses with a query.
- Read a product, verified 2026-12-16: Colour page .md plus page-data.json read via worker; title, brand, composition, price, image correct.
- Sizes and colors, verified 2026-12-16: XS to XXL on a colour page; line (hub) pages list sizes only.
- Stock, partial 2026-12-16: Stock by size on colour pages; line pages give only available or sold out per colour.
- Garment measurements, verified 2026-12-16: Garment chest, sleeve and length in inches on colour pages (retailer_product). Body chart present only on some products. Hem type not stated on the boxy tee, so unknown.
- Shop publishes Markdown copies (.md) and Gatsby page-data for tools. robots.txt disallows only cart, account and query strings; no search address known.
- Evidence: black-field-spec-90s-boxy-heavy-tee (colour page) and field-spec-90s-boxy-heavy-tee (line page).
- Denim washes are called by a code such as D035; the shop's own color group is put in front ("Blue (D035)"). Suit sizes such as 40R are kept as size and length.
- Checked 2026-12-17 by ordinary request: <https://www.buckmason.com/> gave lists with 94 t-shirt, 8 polo, 46 shirt, 58 knitwear, 58 jacket, 37 trousers, 21 jeans, 12 shorts.
- Checked 2026-12-16 by ordinary request: <https://www.buckmason.com/> gave 6 product links.
- Checked 2026-12-16 by ordinary request: <https://www.buckmason.com/products/black-field-spec-90s-boxy-heavy-tee> gave title, fabric, 6 sizes, price, stock, 18 measurements.
- Checked 2026-12-16 by ordinary request: <https://www.buckmason.com/products/field-spec-90s-boxy-heavy-tee> gave title, fabric, 6 sizes, price, stock.
- Online service, 2026-12-16: title, fabric, 6 sizes, price, stock, 18 measurements, in 1.6 s

### Carhartt Reworked

- Find products, verified 2026-12-16: Public collection files, 1 to 3 requests for each garment: 160 shirts, 140 knitwear, 196 jackets, 89 trousers, 37 jeans, 24 shorts on 2026-12-16. No tees or polos: no collection for them was read. Price in USD, size, stock and picture on every piece; 28 have no color. 2 styles were compared with the shop's home page and their prices agree.
- Read a product, verified 2026-12-17: One piece was read by the online service on 2026-12-17. Its name, maker, price, size and stock agree with the list.
- Sizes and colors, verified 2026-12-17: On that page each size has its own price and stock. The lists have sizes too.
- Stock, verified 2026-12-17: In stock and sold out were both read on that page.
- Garment measurements, untested: No product page of this shop was opened, so this is proven with invented pages only. One product stands for many pieces, so its text holds no measurements of a single one.
- Carhartt's own second-hand shop. The same size in two states is shown once, at its lower price.
- Factory Seconds are new pieces with a flaw, so no condition is given for them.
- A dungaree is filed under trousers, and under jeans when it is made of denim. Bibs and coveralls are left out.
- Checked 2026-12-17 by cloud: <https://reworked.carhartt.com/products/monterey-jacket_105751_b47> gave title, 7 sizes, price, stock.
- Checked 2026-12-17 by ordinary request: <https://reworked.carhartt.com/> gave lists with 160 shirt, 140 knitwear, 196 jacket, 89 trousers, 37 jeans, 24 shorts.

### Club Monaco

- Find products, verified 2026-12-16: Men's collections by garment from the public collection files, 2 to 3 requests each: 24 tees, 12 polos, 25 shirts, 24 knitwear, 12 jackets, 32 trousers, 3 jeans, 17 shorts on 2026-12-16. Price in USD, size and stock on every piece, the color on all but two and a picture on all but one. Most pieces were sold out: 25 of 149 had a size in stock. Tank tops, ties and a few pieces that say nowhere what they are stay out. Men's clothes are told by their style number (795...), because a women's coat lay in the men's list.
- Read a product, verified 2026-12-16: Shopify product file plus the page. Title, brand, price, category and image read from williams-short-sleeve-t-shirt on 2026-12-16. Composition is empty because the page names only 'ultra-soft cotton'.
- Sizes and colors, verified 2026-12-16: XXS to XXL read from the product file; each color has its own product page (handle ends in the color code).
- Stock, verified 2026-12-16: Stock per size from the product file. The checked product was sold out in every size, so out_of_stock was seen; in_stock was seen only on the invented fixture.
- Garment measurements, unavailable 2026-12-16: The product page and the product file carry no size table or garment measurements (no table and no size guide text in the page HTML).
- On a product page the color comes from the page's schema.org ProductGroup. In the lists it comes from the product's tags, where the closest name wins ("Navy" over "Blue").
- robots.txt disallows */search for crawlers, so the search address is a link for the person only; the collection files are used instead.
- Read from the US storefront (Shopify.country US, USD) on 2026-12-16.
- Sizes such as "32/30" and "40R" are kept as size and length.
- Checked 2026-12-17 by ordinary request: <https://www.clubmonaco.com/> gave lists with 24 t-shirt, 12 polo, 25 shirt, 24 knitwear, 12 jacket, 32 trousers, 3 jeans, 17 shorts.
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

- Find products, verified 2026-12-16: Men's listing pages by garment, 1 to 3 requests each, 24 pieces on a page: 62 tees and henleys, 44 polos, 43 shirts and overshirts, 28 knitwear, 11 jackets, 53 trousers, 20 shorts on 2026-12-16. Name, price with currency, color, size and stock come from the data in the page. Only the first two or three pages of the long lists are read. The fabric is hardly ever named. No jeans.
- Read a product, verified 2026-12-16: The shop runs its own storefront with no public product file. Title, brand, price, colour (from the title), fabric and image read from schema.org data and the visible page on a real tee page.
- Sizes and colors, partial 2026-12-16: Sizes come from the size at the end of each stock code in the schema.org offers (S to XXL on the page checked). An offer whose code has no size gets a blank size.
- Stock, verified 2026-12-16: Each offer carries its own stock status.
- Garment measurements, untested: The page's embedded data holds size charts for every product type, not tied to this product by anything the adapter could rely on, so none is used.
- Multi-packs are flagged as not a single tee; the price stays as listed.
- Fabric lists written with "&" are read in full by this adapter.
- The shop is a Shopify storefront of its own making (Hydrogen). The public collection files are not there, but each listing page carries the same facts in its framework data.
- Trousers have their length as a separate option in the lists. The product page reader takes sizes from stock codes.
- Checked 2026-12-17 by ordinary request: <https://www.cutsclothing.com/products/riviera-knit-button-up-black> gave title, fabric, 5 sizes, price, stock.
- Checked 2026-12-17 by ordinary request: <https://www.cutsclothing.com/> gave lists with 62 t-shirt, 44 polo, 43 shirt, 28 knitwear, 11 jacket, 53 trousers, 20 shorts.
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

- Find products, verified 2026-12-16: Men's collections by garment from the public collection files of the US storefront, 1 to 4 requests each: 160 tees, 22 polos, 155 shirts, 290 knitwear, 294 jackets, 150 trousers, 150 jeans, 150 shorts on 2026-12-16. Price in USD, size, stock and picture on every piece, and the fabric on most. These are the first 150 of each collection; the shop has many more. The color is read from the end of the stock number and is missing on 140 of 1,371, where the short spelling does not settle it.
- Read a product, verified 2026-12-16: Carhartt WIP Deck T-Shirt: title, vendor as brand, price (USD 28), color, composition, images and style code read from the US storefront.
- Sizes and colors, verified 2026-12-16: X-Small to XX-Large read with the shop's own size names.
- Stock, verified 2026-12-16: Stock per size read from the product file.
- Garment measurements, unavailable 2026-12-16: The tee tested had no garment measurements, only a size-conversion table. Other products were not checked.
- Shopify storefront; robots.txt allows product and collection pages. Uses the product .js file and the page.
- Vendor is the brand. The maker style code is read only from a "Style Code:" line on the page.
- The page's size table converts UK/US, EU and JP size labels. It is not a measurement table and is not used.
- Search address left empty: not confirmed from the site's own search form.
- The plain address answers price files and lists in pounds while its page shows dollars. Until 2026-12-16 this reader joined the two and called 20 pounds 20 dollars, as the two oldest checks in evidence.json still show. Every address now goes to www.endclothing.com/en-us, where list, file and page agree.
- The garment comes from the shop's own group tag, because makers such as Polo Ralph Lauren or Nudie Jeans carry a garment in their name. Sizes such as "28 inch Waist x 32 inch Leg" are kept as size and length.
- Checked 2026-12-17 by ordinary request: <https://www.endclothing.com/en-us/products/carhartt-wip-ss-deck-t-shirt-i037548-89xx> gave title, fabric, 6 sizes, price, stock.
- Checked 2026-12-17 by ordinary request: <https://www.endclothing.com/> gave lists with 160 t-shirt, 22 polo, 155 shirt, 290 knitwear, 294 jacket, 150 trousers, 150 jeans, 150 shorts.
- Checked 2026-12-16 by ordinary request: <https://www.endclothing.com/> gave 20 product links.
- Checked 2026-12-16 by ordinary request: <https://www.endclothing.com/products/carhartt-wip-ss-deck-t-shirt-i037548-89xx> gave title, fabric, 6 sizes, price, stock.
- Checked 2026-12-16 by ordinary request: <https://www.endclothing.com/products/carhartt-wip-ss-deck-t-shirt-i037548-89xx> gave title, fabric, 6 sizes, price, stock.
- Online service, 2026-12-17: title, fabric, 6 sizes, price, stock, in 3.4 s

### Everlane

- Find products, verified 2026-12-16: Men's collections by garment from the public collection files, 1 to 4 requests each: 201 tees, 113 polos, 157 shirts, 231 knitwear, 100 jackets, 150 trousers, 102 jeans, 111 shorts on 2026-12-16. Price in USD, color, size, stock and picture on every piece; the fabric on few. The shop keeps older colors in its lists, so about half the pieces were sold out. Each color is a piece of its own. Tank tops are left out. Only products with the shop's own tag for men count.
- Read a product, verified 2026-12-16: The shop runs on Shopify. Title, brand, colour (from the title), price and images read from the public product file on a real tee page.
- Sizes and colors, verified 2026-12-16: XS to XXL read from the product file on a real tee page.
- Stock, verified 2026-12-16: Stock by size read from the product file; one size was sold out on the page checked.
- Garment measurements, verified 2026-12-16: The size guide has a body table (chest and neck ranges, kept as body ranges) and a garment table (neck, length, shoulder, chest, bottom opening, sleeve, bicep), both read in inches. Garment chest is halved by the chart reader.
- Composition is read from the description when it is a plain percentage list.
- The garment comes from the shop's own subcategory tag, since a type such as "Knit Tops" holds tees, polos and hoodies and a color can be called "Trench Coat Khaki".
- Titles carry the color among a line, a fit and a leg length ("Uniform \| Deep Navy \| Slim"); only the color is kept as color.
- Checked 2026-12-17 by ordinary request: <https://www.everlane.com/> gave lists with 201 t-shirt, 113 polo, 157 shirt, 231 knitwear, 100 jacket, 150 trousers, 102 jeans, 111 shorts.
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

### Geartrade

- Find products, verified 2026-12-16: Public collection files, 1 to 2 requests for each garment: 148 tees, 148 polos, 147 shirts, 174 knitwear, 126 jackets, 114 trousers, 115 jeans, 145 shorts on 2026-12-16. Price in USD, color, stock and picture on every piece, and a size on all but 12. 3 prices were compared with the shop's home page and all agree. Each collection is read to its first 150 pieces.
- Read a product, verified 2026-12-17: One piece was read by the online service on 2026-12-17. Its name, maker, price, size and stock agree with the list.
- Sizes and colors, verified 2026-12-17: On that page each size has its own price. The lists have sizes too.
- Stock, verified 2026-12-17: In stock was read on that page. No sold piece was opened.
- Garment measurements, untested: No product page of this shop was opened, so this is proven with invented pages only. Numbers in the text are read only when the seller names the measurement and writes the unit.
- Used outdoor clothes. The vendor in the files is the shop, so the maker comes from its tag "Brand:" in the spelling of the title. A few of those tags are wrong at the shop itself.
- The condition is read from the sentence "is in Good condition". New and New With Tags count as new. A sales sample is neither, so nothing is said about it.
- Women's and boys' pieces that lie in the men's collections are left out.
- Checked 2026-12-17 by cloud: <https://www.geartrade.com/products/lacoste-classic-fit-original-l1212-polo-mens-1723328> gave title, fabric, 1 size, price, stock.
- Checked 2026-12-17 by ordinary request: <https://www.geartrade.com/> gave lists with 148 t-shirt, 148 polo, 147 shirt, 174 knitwear, 126 jacket, 114 trousers, 115 jeans, 145 shorts.

### Grailed

- Find products, blocked 2026-12-16: robots.txt returned 403 through the worker.
- Read a product, blocked 2026-12-16: The shop refuses automated reading (403 on robots.txt), so no listing page was fetched. parse reads schema.org data from a page the person has open, but has only been tested on an invented fixture.
- Sizes and colors, untested: Reads a schema.org size when present. Not seen on a real page.
- Stock, untested: Reads schema.org availability (OutOfStock sets sold). Not seen on a real page.
- Garment measurements, untested: Seller free text only, same rules as Poshmark. Not seen on a real page.
- Blocked on 2026-12-16; no other client was tried.
- Condition, seller and sold come from schema.org when the page carries them. Real page structure unknown.
- Checked 2026-12-16 by ordinary request: <https://www.grailed.com/robots.txt> gave refused (blocked).

### INA NYC

- Find products, partial 2026-12-16: One collection holds everything for men, 1 request for each garment: 26 jackets, 12 knitwear, 3 shirts, 3 trousers, 1 tee, 1 polo, and no jeans or shorts on 2026-12-16. A small shop. One price, size and currency was compared with its own page and agrees.
- Read a product, verified 2026-12-16: Product file and page read once: title, maker, price in USD, size, color, condition, two pictures. Checked on a leather jacket.
- Sizes and colors, verified 2026-12-16: One size for each piece, from the option or from the text.
- Stock, verified 2026-12-16: In stock was read from the product file. No sold piece was opened.
- Garment measurements, untested: The one page that was opened gives no measurements.
- The condition is the shop's own rating from 1 to 5, written in words. Its 1 means new or like new, so even that counts as used.
- The garment comes from the title, because one tag covers shirts and sweaters. Suits are left out.
- Where the text names no color, the plain color from the tags is taken.
- Checked 2026-12-17 by ordinary request: <https://inanyc.com/products/1022-617> gave title, 1 size, price, stock.
- Checked 2026-12-17 by ordinary request: <https://inanyc.com/> gave lists with 1 t-shirt, 1 polo, 3 shirt, 12 knitwear, 26 jacket, 3 trousers, 0 jeans, 0 shorts.

### J.Crew

- Find products, verified 2026-12-16: Men's listings by garment, 1 or 2 requests each: 43 shirts, 35 knitwear, 93 jackets, 52 trousers, 34 jeans, 9 shorts on 2026-12-16. Color, picture and fit, and stock by color on most. The price is left out where only "select colors" cost less, because the list does not say which. The lists do not name sizes or fabric. The shop sends some lists without their products: the sweaters on every try, so knitwear comes from the sweatshirts and the cashmere shop, and the tees and polos at times. Those gave 15 tees and 14 polos when the list was full, and 3 and 4 from the second source when it was not. robots.txt closes the search.
- Read a product, verified 2026-12-16: Title, brand, colours, price and fabric read from the page's embedded product data on a real tee page.
- Sizes and colors, verified 2026-12-16: XS to XXL with Tall sizes (M-T and so on) kept as a length, never merged with the plain size.
- Stock, verified 2026-12-16: Each size carries an orderable flag on the page.
- Garment measurements, blocked 2026-12-16: The size chart module is disallowed by the shop's robots file, and the page itself holds no chart.
- Slim and Tall fits of a style are separate pages and separate addresses.
- The pictures come from the lists. Those of the product page are not read.
- A page for several fits (its code begins with M) holds each fit under its own address. Some of these pages come without product data, and then only the list's facts are known.
- Checked 2026-12-17 by ordinary request: <https://www.jcrew.com/> gave lists with 3 t-shirt, 4 polo, 43 shirt, 35 knitwear, 93 jacket, 52 trousers, 34 jeans, 9 shorts.
- Checked 2026-12-16 by ordinary request: <https://www.jcrew.com/> gave 4 product links.
- Checked 2026-12-16 by ordinary request: <https://www.jcrew.com/p/mens/categories/clothing/tshirts-and-polos/t-shirts/broken-in-t-shirt/CI156> gave title, fabric, 6 sizes, price, stock.
- Online service, 2026-12-16: title, fabric, 6 sizes, price, stock, in 3.3 s

### James Perse

- Find products, verified 2026-12-16: Men's collections by garment from the public collection files, 1 to 3 requests each: 129 tees, 34 polos, 27 shirts, 70 knitwear, 41 jackets, 126 trousers, 12 jeans, 77 shorts on 2026-12-16. Price in USD, color, size, stock and picture on every piece; the fabric is named on some only. Sets of two garments and the few women's pieces in these collections are left out.
- Read a product, verified 2026-12-16: Product file plus page: title, color, price in USD, 100% cotton, images, GTIN from the shop barcode. Checked on Luxe Lotus Jersey Tee White.
- Sizes and colors, verified 2026-12-16: XS to XXL (shop sizes 0 to 5) from the product file and the page chart header.
- Stock, verified 2026-12-16: Stock for each size from the product file.
- Garment measurements, unavailable 2026-12-16: The shop publishes only a general body chart (chest, true waist, hip, arm length), no garment measurements. Body figures are kept as retailer_generic.
- Shopify shop on the US storefront; USD confirmed from the page product data (priceCurrency).
- The shop sizes tees 0 to 5 and its body chart header says 0 = XS and so on; variants are shown with the letter size and the note keeps the shop number.
- The size chart is a general body chart (retailer_generic), not garment measurements. searchUrl is null: no search address was checked.
- Size names confirmed on product pages: the chart gives 0 XS to 5 XXL, and the size buttons say "00 / XXS" for the size that the chart leaves out.
- List prices in USD match the product page (Sueded Jersey Polo, 135).
- Checked 2026-12-17 by ordinary request: <https://www.jamesperse.com/products/sueded-jersey-polo-deep> gave title, fabric, 7 sizes, price, stock, body chart.
- Checked 2026-12-17 by ordinary request: <https://www.jamesperse.com/> gave lists with 129 t-shirt, 34 polo, 27 shirt, 70 knitwear, 41 jacket, 126 trousers, 12 jeans, 77 shorts.
- Checked 2026-12-17 by ordinary request: <https://www.jamesperse.com/products/sueded-jersey-polo-deep> gave title, fabric, 7 sizes, price, stock, body chart.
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

### Justin Reed

- Find products, verified 2026-12-16: Public collection files, 1 to 2 requests for each garment: 140 tees, 4 polos, 81 shirts, 223 knitwear, 152 jackets, 119 trousers, 104 jeans, 77 shorts on 2026-12-16. Price in USD, size, stock and picture on every piece. 3 prices were compared with the shop's home page and all agree. The condition is never stated.
- Read a product, verified 2026-12-17: One piece was read by the online service on 2026-12-17. Its name, maker, price, size and stock agree with the list.
- Sizes and colors, verified 2026-12-17: On that page each size has its own price. The lists have sizes too.
- Stock, verified 2026-12-17: In stock was read on that page. No sold piece was opened.
- Garment measurements, partial 2026-12-17: The waist of one piece was read from the shop's words. Rise, inseam and leg opening are not read.
- Consigned and archive designer clothes at high prices. The shop never says whether a piece was worn, so no condition is given.
- Only pieces tagged for men and not also for women are listed. Children's sizes, overalls and leggings are left out.
- Checked 2026-12-17 by cloud: <https://justinreed.com/products/chrome-hearts-nylon-leather-double-knee-carpenter-shorts-14> gave title, fabric, 1 size, price, stock, 1 measurement.
- Checked 2026-12-17 by ordinary request: <https://justinreed.com/> gave lists with 140 t-shirt, 4 polo, 81 shirt, 223 knitwear, 152 jacket, 119 trousers, 104 jeans, 77 shorts.

### Levi's SecondHand

- Find products, verified 2026-12-16: Public collection files, 2 to 3 requests for each garment: 72 jeans, 22 jackets, 36 shorts on 2026-12-16. It sells no other garment of the eight that was found. The jeans are read to their first 300 products, and most of those are for women. Price in USD, size, stock and picture on every piece. 20 prices were compared with the shop's home page and all agree.
- Read a product, verified 2026-12-17: One piece was read by the online service on 2026-12-17. Its name, maker, price, size and stock agree with the list.
- Sizes and colors, verified 2026-12-17: On that page each size has its own price and stock. The lists have sizes too.
- Stock, verified 2026-12-17: In stock and sold out were both read on that page.
- Garment measurements, untested: No product page of this shop was opened, so this is proven with invented pages only. One product stands for many pieces, so its text holds no measurements of a single one.
- Levi's own second-hand shop. One product is a style in one color, with a size and a state for each piece that came back. The same size in two states is shown once, at its lower price.
- Older pieces are tagged for men and women both. They are left out unless the title says men.
- Checked 2026-12-17 by cloud: <https://secondhand.levi.com/products/trucker-jacket_723340130_medium-stonewash> gave title, 4 sizes, price, stock.
- Checked 2026-12-17 by ordinary request: <https://secondhand.levi.com/> gave lists with 72 jeans, 22 jacket, 36 shorts.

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

- Find products, verified 2026-12-16: Lists of all eight garments from the US sections: tshirt 30, polo 89, shirt 131, knitwear 136, jacket 40, trousers 63, jeans 10, shorts 18. Every color is a piece with its own page, price, picture and fabric. Sizes and stock are given only for the color in front of each style and are unknown for the others. A section shows its first dozen styles, so shirts, knitwear and trousers read two or three sections and may still miss a style. Colors that the shop has withdrawn (named OFFLINE or in its hidden category) are left out. Confirmed by a saved live check (npm run check:store --lists) on 2026-12-16.
- Read a product, verified 2026-12-16: Not Shopify (a Next.js storefront on Centra with Storyblok content). Read from the page's schema.org ProductGroup and Product and the page data on white-cashmere-cotton-t-shirt on 2026-12-16: title, brand, color, USD price, pictures, barcodes, composition (85% cotton, 15% cashmere from the bullet list) and a curved hem.
- Sizes and colors, verified 2026-12-16: XS to XXXL per color page, from the page data's size list on 2026-12-16. Each color has its own page.
- Stock, partial 2026-12-16: Stock per size is read from the page data's stock word (yes or no). Only 'yes' was seen on the real page on 2026-12-16; 'no' is mapped from the same field but was not seen live, and any other word is unknown.
- Garment measurements, verified 2026-12-16: The shop's size guide table (centimeters, garment measurements across the flat garment: sleeve, length, half chest, shoulders) read for sizes XS to XXXL on 2026-12-16. The guide is named for the product (T-Shirts + Silk-Cotton Polo) and covers a range of items, so it is recorded as retailer_generic. 2XL and 3XL on the chart are matched to XXL and XXXL.
- lucafaloni.com redirects www to the bare host and writes the path as /en/us/shop/<slug>. Links from other regions are rewritten to the US storefront (en/us, USD).
- robots.txt disallows /search for crawlers, and no SearchAction was found, so the search address is empty.
- The chart's sleeve row is read as the sleeve length from shoulder seam to cuff, as the shop's own note says.
- Checked 2026-12-17 by ordinary request: <https://www.lucafaloni.com/> gave lists with 30 t-shirt, 89 polo, 131 shirt, 136 knitwear, 40 jacket, 63 trousers, 10 jeans, 18 shorts.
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

### Marrkt

- Find products, verified 2026-12-16: Public collection files, 2 to 3 requests for each garment: 147 tees, 147 polos, 139 shirts, 295 knitwear, 249 jackets (101 name leather), 145 trousers, 147 jeans, 148 shorts on 2026-12-16. Price, size, color, stock and picture on every piece. 10 prices were compared with the shop's home page and all agree. Each collection is read to its first 150 pieces.
- Read a product, verified 2026-12-17: One piece was read by the online service on 2026-12-17. Its name, maker, price, size and stock agree with the list.
- Sizes and colors, verified 2026-12-17: On that page each size has its own price. The lists have sizes too.
- Stock, verified 2026-12-17: In stock was read on that page. No sold piece was opened.
- Garment measurements, untested: No product page of this shop was opened, so this is proven with invented pages only. Numbers in the text are read only when the seller names the measurement and writes the unit.
- Pre-owned menswear from a shop in Britain. It shows each visitor their own money, and the lists do not say which, so the currency is read from its home page in the same run. It was USD here; another server may see another one.
- The shop's tags hold the names of its sellers. Only the garment, the condition and the mark for women are read from the tags.
- New With Tags counts as new, every other stated condition as used. A piece without one says nothing.
- Waist and inseam come from the title, where the shop writes what it measured. The size on the label stands in the text.
- Checked 2026-12-17 by cloud: <https://www.marrkt.com/products/mhl-loopback-track-top> gave title, fabric, 1 size, price, stock.
- Checked 2026-12-17 by ordinary request: <https://www.marrkt.com/> gave lists with 147 t-shirt, 147 polo, 139 shirt, 295 knitwear, 249 jacket, 145 trousers, 147 jeans, 148 shorts.

### Massimo Dutti

- Find products, partial 2026-12-16: The shop refuses ordinary requests. Its sections for men are read once a day in an ordinary Chrome window on the owner’s computer, from what the pages themselves load: colors, sizes, prices, stock and most garment measurements.
- Read a product, partial 2026-12-16: read from a page opened in a real browser; ordinary requests are refused. Title, reference and image come from the page schema.org data.
- Sizes and colors, partial 2026-12-16: read from a page opened in a real browser; ordinary requests are refused.
- Stock, partial 2026-12-16: read from a page opened in a real browser; ordinary requests are refused. The page data lists stock by color, not by size, so size stock stays unknown; a sold-out banner that disagrees with the data is reported as a conflict.
- Garment measurements, partial 2026-12-16: read from a page opened in a real browser; ordinary requests are refused. One size at a time: read after the person opens the size guide and picks a size; the doubled chest is halved once. Without the open guide the result says so.
- The owner asked for this shop to be read in a real browser. A window that anyone can see opens the pages a person would, slowly. If the shop asks whether a person is there, the reading stops until the owner answers.
- The server never contacts the shop.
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

- Find products, verified 2026-12-16: Lists of seven garments from the US sections: tshirt 23, polo 9, shirt 46, knitwear 60, jacket 28, trousers 61, jeans 16. No shorts: the shop had no such section on the day. Name, price, color and picture, each color on its own page. No sizes and no stock in the lists, and a few pieces name no color. Confirmed by a saved live check (npm run check:store --lists) on 2026-12-16.
- Read a product, verified 2026-12-16: Title, color, price in USD, composition, fit name (Regular fit), image. Checked on Clive 3323 tee in Black.
- Sizes and colors, verified 2026-12-16: S to XXL from schema.org variants.
- Stock, verified 2026-12-16: Per size from schema.org availability. Checked on the Clive 3323 tee.
- Garment measurements, verified 2026-12-16: Half chest, center back length and sleeve length per size in cm, retailer_product, read from the page state. Sizes not sold (XS) are rejected by the parser.
- Reads the US storefront (/en/us/, USD from the page schema.org data); other region paths are rewritten to it.
- Each color has its own page, so only the color of the opened page is returned.
- Garment measurements come from the page state (page.data.measurementChart), used only when its SKUs match the schema.org product. Values read as centimeters of "cm / in" pairs; half chest is flat.
- The website search is client-side (SearchAction ?search=), not checked, so searchUrl is null.
- Checked 2026-12-17 by ordinary request: <https://www.nn07.com/> gave lists with 23 t-shirt, 9 polo, 46 shirt, 60 knitwear, 28 jacket, 61 trousers, 16 jeans.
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

- Find products, verified 2026-12-16: Collections by garment from the public collection files of the US storefront, 1 to 3 requests each: 75 tees, 150 polos, 150 shirts, 37 knitwear, 27 jackets, 73 trousers, 150 shorts on 2026-12-16. Price in USD, color, size and stock on every piece. Polos and shirts stop at the first 150 (the shop counts 196 and 236). Shorts hold the day shorts, drawstring swim shorts and sweat shorts; the other swim shorts are left out. No jeans collection.
- Read a product, verified 2026-12-16: Product file plus page, both from the US storefront (orlebarbrown.com/en-us): title, color, price in USD, 100% cotton, curved hem, images. Checked on OB-T White (USD 145) and the Wallace jacket (USD 895).
- Sizes and colors, verified 2026-12-16: XS to XXXL from the product file.
- Stock, verified 2026-12-16: Stock for each size from the product file.
- Garment measurements, unavailable 2026-12-16: The shop publishes only a body size guide in centimeters and inches (chest, neck, sleeve ranges); no garment measurements. Body ranges are kept as retailer_generic.
- searchUrl is null: no search address was checked.
- Fit comes from description words (Tailored fit). The size guide is a body chart (chest, neck, sleeve to wrist), kept as generic body ranges.
- The plain address (www.orlebarbrown.com) answers with the British storefront's product file while its page shows dollars. Until 2026-12-16 this reader joined the two and called 95 pounds 95 dollars, as the older checks in evidence.json still show. Every address is now rewritten to orlebarbrown.com/en-us, where list, file and page agree.
- Titles are model names, so the garment comes from the shop's product type.
- Checked 2026-12-17 by ordinary request: <https://www.orlebarbrown.com/> gave lists with 75 t-shirt, 150 polo, 150 shirt, 37 knitwear, 27 jacket, 73 trousers, 150 shorts.
- Checked 2026-12-17 by ordinary request: <https://orlebarbrown.com/en-us/products/ob-t-white-t-shirts-259516> gave title, fabric, 7 sizes, price, stock, body chart.
- Checked 2026-12-16 by ordinary request: <https://www.orlebarbrown.com/products/ob-t-white-t-shirts-259516> gave title, fabric, 7 sizes, price, stock, body chart.
- Checked 2026-12-16 by ordinary request: <https://www.orlebarbrown.com/> gave 20 product links.
- Checked 2026-12-16 by ordinary request: <https://www.orlebarbrown.com/products/ob-t-white-t-shirts-259516> gave title, fabric, 7 sizes, price, stock, body chart.
- Online service, 2026-12-17: title, fabric, 7 sizes, price, stock, in 3.1 s

### Pini Parma

- Find products, verified 2026-12-16: Collections by garment from the public collection files, 1 or 2 requests each: 14 tees, 31 polos, 102 shirts, 85 knitwear, 150 jackets and coats, 80 trousers, 12 jeans, 9 shorts on 2026-12-16. Price in EUR, size, stock and picture on every piece. The color is there only when the title starts with it (about 4 of 5 pieces). Jackets and coats stop at 150.
- Read a product, verified 2026-12-16: Shopify product file plus the page. Title, brand, composition (50% cotton, 50% modal) and image read from black-jersey-t-shirt-made-in-italy on 2026-12-16.
- Sizes and colors, verified 2026-12-16: XS to 3XL for knitwear, where the letter is the size. Jackets and trousers have numbers only, and the US number that the shop gives is used (US 40 for "50 (IT-EU) / 40 (US-UK)"). Shirts keep the collar size, such as 39. The shop's full size name stays in the variant note.
- Stock, verified 2026-12-16: Stock per size from the product file (XS and 3XL in stock, S to XXL out of stock on 2026-12-16).
- Garment measurements, untested 2026-12-16: The size chart panel (mm_product_slide_panel_size) is empty in the page HTML; a script app (Kiwi sizing) fills it. Not tried in a browser. No measurements are claimed.
- The worker was served the European market (Shopify.country FR, prices in EUR), not the US storefront; the adapter reads the currency from the page and claims no price when the page is missing.
- The shop's barcode field holds the tail of the variant number, so no GTIN is taken from it.
- Color comes from a leading color word in the title only.
- List prices in EUR match the product page (navy blue flannel Soragna trousers, 199).
- Checked 2026-12-17 by ordinary request: <https://www.piniparma.com/> gave lists with 14 t-shirt, 31 polo, 102 shirt, 85 knitwear, 150 jacket, 80 trousers, 12 jeans, 9 shorts.
- Checked 2026-12-17 by ordinary request: <https://www.piniparma.com/products/navy-blue-flannel-soragna-trousers-made-in-italy> gave title, 9 sizes, price, stock.
- Checked 2026-12-16 by ordinary request: <https://www.piniparma.com/> gave 12 product links.
- Checked 2026-12-16 by ordinary request: <https://www.piniparma.com/products/black-jersey-t-shirt-made-in-italy> gave title, fabric, 7 sizes, price, stock.
- Online service, 2026-12-16: title, fabric, 7 sizes, price, stock, in 3.2 s

### Poshmark

- Find products, partial 2026-12-16: Men's category pages, which robots.txt allows (search is closed): 14 tees, 4 polos, 17 shirts, 52 knitwear, 42 jackets, 45 trousers, 46 jeans, 45 shorts on 2026-12-16 from one page each, two for knitwear. When a page holds few of a garment a second one is asked for; that was tested with invented pages only.
- Read a product, verified 2026-12-16: Two real men's listings read over http through the worker (a polo and a pocket tee): title, brand, price, color, condition, seller shop name. Schema.org data plus the page's embedded state.
- Sizes and colors, verified 2026-12-16: One variant with the listing's size (XL on both checked listings), read from the embedded size list. Multi-size listings show the first size only, with a note.
- Stock, partial 2026-12-16: In-stock read from schema.org and the inventory block on two live listings. The sold state is handled from inventory status or zero quantity and from OutOfStock, but no sold listing was seen live, so the exact sold wording is unconfirmed.
- Garment measurements, partial 2026-12-16: Seller free text (pit to pit, length and similar) is read only when each number has a written unit or the text states one unit. Tested on invented text only: neither live listing contained measurements. Marked retailer_product, landmark same only for pit to pit.
- Listings are one item each, though a seller may list several of one size; the page says so in a note.
- Seller is the public closet name only.
- /listing/ pages are allowed by robots.txt; /search, /api and /listings are not.
- The data also holds the names of the sellers. They are never taken into a list, and mail addresses and measurements in the description are cut.
- Lists come from the data inside the category pages. The seller's own choice of subcategory decides the garment, and a title that clearly names another one leaves the piece out.
- The data also holds the names of the sellers. They are never taken into a list, and mail addresses and measurements in the description are cut.
- Checked 2026-12-17 by ordinary request: <https://www.poshmark.com/> gave lists with 14 t-shirt, 4 polo, 17 shirt, 52 knitwear, 42 jacket, 45 trousers, 46 jeans, 45 shorts.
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

- Find products, verified 2026-12-16: Men's listings by garment, 1 or 2 requests each: 34 tees, 14 polos, 39 shirts, 32 knitwear, 25 jackets, 40 trousers, 31 jeans on 2026-12-16. Price, color and picture, one piece for each color. The lists do not name sizes, stock or fabric. The pages are heavy (about 70 KB a piece), so at most 40 pieces are asked for. The men's menu has no shorts. robots.txt closes the search.
- Read a product, verified 2026-12-16: schema.org Product plus the data-product attribute: title, price, color, composition, fit text correct on Classic Slub Tee.
- Sizes and colors, verified 2026-12-16: XS to XXL from the shop's per-size data.
- Stock, verified 2026-12-16: Stock per size for the open color only (other colors need Product-Variation calls under /on/demandware.store/, which robots.txt disallows).
- Garment measurements, partial 2026-12-16: Only one size (M) is measured, as a text line: back length, chest, sweep, sleeve in inches. Chest and sweep are read as around-the-garment (42 in flat would be impossible), which is stated in a note. The full size guide sits behind /on/demandware.store/ and was not requested.
- Salesforce Commerce Cloud.
- Evidence: classic-slub-tee-M000T046G_100.
- Checked 2026-12-17 by ordinary request: <https://www.rag-bone.com/> gave lists with 34 t-shirt, 14 polo, 39 shirt, 32 knitwear, 25 jacket, 40 trousers, 31 jeans.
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

- Find products, verified 2026-12-16: Listings of the men's side by garment, 2 requests each: 145 tees, 46 polos, 150 shirts, 150 knitwear, 141 jackets, 150 trousers, 150 jeans, 150 shorts on 2026-12-16, from the first 100 or 200 products of each list and at most 150 pieces. Maker, price, sizes, colors and picture. Stock is known only where it is gone: a sold-out color, or a size that the shop has put away. Fabric is not named. robots.txt closes filter and sort addresses.
- Read a product, verified 2026-12-16: A men's T-shirt (Lacoste) and a women's cardigan were both read correctly: title, maker, color, price, image, fabric and style number.
- Sizes and colors, verified 2026-12-16: Sizes for each color come from the page's own data, XS to 3XL on the men's T-shirt. Length options were not seen on a real page.
- Stock, partial 2026-12-16: Stock is known per colour only; individual sizes stay unknown. A sold-out colour marks all its sizes out of stock.
- Garment measurements, partial 2026-12-16: The maker's size table became body ranges, on both pages. No flat garment chart was seen.
- The maker (brand) is kept apart from the shop. "Style #" on the page is stored as styleCode; the number in the address goes in reference.
- Reads the hydration JSON as data only, never runs it.
- Checked 2026-12-17 by ordinary request: <https://www.shopbop.com/> gave lists with 145 t-shirt, 46 polo, 150 shirt, 150 knitwear, 141 jacket, 150 trousers, 150 jeans, 150 shorts.
- Checked 2026-12-16 by ordinary request: <https://www.shopbop.com/crew-neck-pima-cotton-jersey/vp/v=1/1559335016.htm> gave title, fabric, 7 sizes, price, stock, body chart.
- Checked 2026-12-16 by ordinary request: <https://www.shopbop.com/davies-charm-funnel-cardigan-madewell/vp/v=1/1563784245.htm> gave title, fabric, 7 sizes, price, body chart.
- Checked 2026-12-16 by ordinary request: <https://www.shopbop.com/davies-charm-funnel-cardigan-madewell/vp/v=1/1563784245.htm> gave title, fabric, 7 sizes, price, body chart.
- Online service, 2026-12-16: title, fabric, 7 sizes, price, stock, in 1.6 s

### SSENSE

- Find products, verified 2026-12-16: Lists of all eight garments from the men's sections, with the maker on each piece: tshirt 119, polo 118, shirt 120, knitwear 111, jacket 150, trousers 115, jeans 115, shorts 114. Only the first 120 pieces of a section, because robots.txt closes the pages after it. Jackets take 75 each from coats and from blazers; suits, skirts and the like are left out. Price, picture, and the color that the name begins with. No sizes, and stock is stated for the piece only, so it stays unknown unless the piece is sold out. Confirmed by a saved live check (npm run check:store --lists) on 2026-12-16.
- Read a product, verified 2026-12-16: Rick Owens basic long-sleeve tee: title, maker, price, composition, image and shop code read correctly.
- Sizes and colors, verified 2026-12-16: XS to XL read from the page data, with per-size barcode where the page gives one.
- Stock, verified 2026-12-16: Stock count per size read from the page data (in stock when above zero).
- Garment measurements, partial 2026-12-16: Per-size chest, length, shoulder and sleeve length read in cm (20 values for 5 sizes). The page does not say whether chest is flat or doubled, and gives no landmark for length.
- robots.txt allows product and men's listing pages, but disallows search queries (?q=), so no search address is used.
- Reads schema.org data plus the page's Next.js data chunks, which carry stock, barcode and garment measurements per size.
- Maker (brand) and the shop's own product code are kept apart. The shop code is stored as reference, never as styleCode: the page does not give a maker style code.
- Garment sheet labels chest, length, shoulder and sleeve length in cm without saying flat or doubled. Values are plausible flat widths, so they are read as flat, which is the shop's unstated convention.
- Model size and body measurements on the page are ignored.
- Checked 2026-12-17 by ordinary request: <https://www.ssense.com/> gave lists with 119 t-shirt, 118 polo, 120 shirt, 111 knitwear, 150 jacket, 115 trousers, 115 jeans, 114 shorts.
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

- Find products, verified 2026-12-16: Men's collections by garment from the public collection files of the US storefront, 1 or 2 requests each: 150 tees, 150 polos, 77 shirts, 122 knitwear, 63 jackets, 47 trousers, 26 shorts with swim shorts on 2026-12-16. Price in USD, color, size, stock and picture on every piece; the fabric is hardly ever named. Tees and polos stop at 150. No jeans collection.
- Read a product, verified 2026-12-16: Product file plus page. Title, brand, color from the title, price in USD from og:price:currency. Checked on the Classic T-shirt in White.
- Sizes and colors, verified 2026-12-16: XXS to XXXL from the product file. Chinos are sold as "32/34", which is read as waist 32 and inside leg 34.
- Stock, verified 2026-12-16: In stock or out of stock for each size from the product file.
- Garment measurements, verified 2026-12-16: Product Measurements table (1/2 chest, sleeve length, back length) in centimeters, read as retailer_product flat measurements; the body chart is kept as generic body ranges. Composition percentage is not on the page, so it is left empty.
- Reads the US storefront (us.sunspel.com, USD). www.sunspel.com quotes GBP from the same product file, so every address is rewritten to the US host and the currency is read from the page meta tag, never assumed.
- The shop disallows /search in robots.txt, so searchUrl is null.
- Fit is a word in the page (slim, regular); garment sizes are flat half-chest numbers in centimeters.
- List prices in USD match the product page (Wool Twill Trouser in Navy, 365).
- Some titles have a special hyphen in "T‑shirt", so the garment comes from the shop's product type first.
- Checked 2026-12-17 by ordinary request: <https://www.sunspel.com/> gave lists with 150 t-shirt, 150 polo, 77 shirt, 122 knitwear, 63 jacket, 47 trousers, 26 shorts.
- Checked 2026-12-17 by ordinary request: <https://us.sunspel.com/products/mens-regular-fit-chino-in-navy-mtrs3113-buaa> gave title, 10 sizes, price, stock.
- Checked 2026-12-16 by ordinary request: <https://us.sunspel.com/products/mens-short-sleeve-crew-neck-t-shirt-white> gave title, 8 sizes, price, stock, 24 measurements, body chart.
- Checked 2026-12-16 by ordinary request: <https://www.sunspel.com/> gave 20 product links.
- Checked 2026-12-16 by ordinary request: <https://us.sunspel.com/products/mens-short-sleeve-crew-neck-t-shirt-white> gave title, 8 sizes, price, stock, 24 measurements, body chart.
- Checked 2026-12-16 by ordinary request: <https://us.sunspel.com/products/mens-short-sleeve-crew-neck-t-shirt-white> gave title, 8 sizes, price, stock, 24 measurements, body chart.
- Online service, 2026-12-16: title, 8 sizes, price, stock, 24 measurements, in 3.2 s

### THE OUTNET

- Find products, verified 2026-12-16: Lists of all eight garments from the men's sections, with the maker on each piece: tshirt 36, polo 36, shirt 24, knitwear 35, jacket 23, trousers 36, jeans 36, shorts 36. Three requests of twelve pieces, with the shop's own in-stock filter, so this is the first part of a much larger range (about 1,560 tops). Price, color, sizes, stock and, where a piece has several colors, a picture for each. The shop names every size of one color only; for the other colors a size that is not named is unknown. Shirts have no section, so they are picked out of the tops. Confirmed by a saved live check (npm run check:store --lists) on 2026-12-16.
- Read a product, verified 2026-12-16: Off-White cotton-jersey tee read over http from schema.org Product data: title, brand, current price, colour and image.
- Sizes and colors, verified 2026-12-16: Size and colour are taken from each offer's address (Shirt Size and Color query values): XS-style letter sizes as listed. Shop also converts sizes by country; only the listed letter size is used.
- Stock, verified 2026-12-16: Stock per size from each offer's availability.
- Garment measurements, unavailable 2026-12-16: No garment or body table on the page. 'Model is 185cm and is wearing a Medium' is not used as a measurement. Composition was not stated for the tee checked.
- Sells menswear as well as womenswear: men's collections (clothing, tops, polo shirts, designers) exist as of 2026-12-16.
- Designer goods and past seasons at reduced prices. They are new, not used. Current price only; no compare-at price is read.
- Brand is the designer, kept apart from the store. The sku is not a named style code, so styleCode is not set.
- The sections answer at theoutnet.com without www. Product addresses are kept with www, so one product has one address. robots.txt allows one filter in an address and closes two.
- Checked 2026-12-17 by ordinary request: <https://www.theoutnet.com/> gave lists with 36 t-shirt, 36 polo, 24 shirt, 35 knitwear, 23 jacket, 36 trousers, 36 jeans, 36 shorts.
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

- Find products, verified 2026-12-16: Lists of all eight garments from the US sections, each read whole in one request: tshirt 23, polo 59, shirt 123, knitwear 84, jacket 120, trousers 84, jeans 21, shorts 31. Name, price, picture and the shop's own word for the garment. No sizes and no stock. Color stands there only as a three-letter code, so it is empty except for the few names that begin with a color. Confirmed by a saved live check (npm run check:store --lists) on 2026-12-16.
- Read a product, verified 2026-12-16: Title, brand, price, currency, composition, five images and product reference read from a real T-shirt page. The Product block is nested inside a WebPage block (mainEntity).
- Sizes and colors, verified 2026-12-16: Italian sizes 44 to 60 read one per size exactly as written on a real page.
- Stock, verified 2026-12-16: Stock by size read from the size list (disabled and Out of Stock marking). One real page: 44 out of stock, the rest available.
- Garment measurements, unavailable 2026-12-16: The size chart is only an IT/FR to UK/US letter conversion with no body or garment measurements. Not read.
- Host is tomfordfashion.com. tomford.com is a different (beauty) site and is not this store.
- Each colour is its own page, so the canonical address keeps the colour in the path. The colour code (WAB) and the SKU are not called style or colour codes on the page and are not recorded as such; the SKU goes in reference.
- The description says Sample size: 48. That is a model note, not fit evidence, and is not used.
- Evidence: one T-shirt page checked 2026-12-16.
- robots.txt closes the sort, search and refinement parameters. The start and sz parameters of the sections are open.
- Checked 2026-12-17 by ordinary request: <https://www.tomfordfashion.com/> gave lists with 23 t-shirt, 59 polo, 123 shirt, 84 knitwear, 120 jacket, 84 trousers, 21 jeans, 31 shorts.
- Checked 2026-12-16 by ordinary request: <https://www.tomfordfashion.com/> gave 15 product links.
- Checked 2026-12-16 by ordinary request: <https://www.tomfordfashion.com/en-us/lyocell-cotton-crew-neck/JCS004-JMT012-WAB.html> gave title, fabric, 9 sizes, price, stock.
- Checked 2026-12-16 by ordinary request: <https://www.tomfordfashion.com/en-us/lyocell-cotton-crew-neck/JCS004-JMT012-WAB.html> gave title, fabric, 9 sizes, price, stock.
- Online service, 2026-12-16: title, fabric, 9 sizes, price, stock, in 1.6 s

### True Classic

- Find products, verified 2026-12-16: Collections by garment from the public collection files, 1 to 3 requests each: 84 tees, 33 polos, 23 shirts, 34 knitwear, 10 jackets, 54 trousers, 22 jeans, 27 shorts on 2026-12-16. Price in USD, size, stock, fabric and picture on every piece. Mostly the shop's single pieces, one for each address; of its many packs only the few in these collections. Packs have no color.
- Read a product, verified 2026-12-16: The shop runs on Shopify. Title, price, fabric and images read from the public product file. The color is read from the start of the title ("Heather Navy Classic Polo") when a known style name follows; packs have none.
- Sizes and colors, verified 2026-12-16: S to 4XL read. Trousers and jeans have waist and length (30L, 32L) as separate options. Tall and Short tees are separate products.
- Stock, verified 2026-12-16: Stock by size read from the product file; 4XL was sold out on a pack.
- Garment measurements, unavailable: The size guide recommends a size from body weight and height. It has no chest or garment numbers, so nothing is used as a body or garment chart.
- Multi-packs are flagged as not a single tee; the price stays as listed.
- The generic fabric reader keeps only the last fibre of "60% combed ringspun cotton/40% polyester"; this adapter reads the full list.
- List prices in USD match the product page (Indigo Wash Straight Comfort Stretch Jeans, 74.99).
- Checked 2026-12-17 by ordinary request: <https://www.trueclassictees.com/> gave lists with 84 t-shirt, 33 polo, 23 shirt, 34 knitwear, 10 jacket, 54 trousers, 22 jeans, 27 shorts.
- Checked 2026-12-17 by ordinary request: <https://www.trueclassictees.com/products/indigo-wash-straight-jeans> gave title, fabric, 9 sizes, price, stock.
- Checked 2026-12-16 by ordinary request: <https://www.trueclassictees.com/> gave 12 product links.
- Checked 2026-12-16 by ordinary request: <https://www.trueclassictees.com/products/the-staple-6-pack> gave title, fabric, 7 sizes, price, stock.
- Checked 2026-12-16 by ordinary request: <https://www.trueclassictees.com/products/white-crew-neck-tee> gave title, fabric, 7 sizes, price, stock.
- Checked 2026-12-16 by ordinary request: <https://www.trueclassictees.com/products/white-crew-neck-tee> gave title, fabric, 7 sizes, price, stock.
- Online service, 2026-12-16: title, fabric, 7 sizes, price, stock, in 4.7 s

### Uniqlo

- Find products, blocked 2026-12-16: The men's category page refused automated reading (403) on 2026-12-16, so nothing more was asked. robots.txt disallows search?q= and filtered lists. The product sitemap lists addresses without names, so it cannot answer a request.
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

- Find products, verified 2026-12-16: Men's listings by garment, 1 to 3 requests each: 18 tees, 22 polos, 52 shirts, 59 knitwear, 43 jackets, 52 trousers, 2 jeans, 18 shorts on 2026-12-16. Price, color and picture, one piece for each color. The lists do not name sizes, stock or fabric. Each list shows up to 30 pieces, and robots.txt closes the pages after the first and the search.
- Read a product, verified 2026-12-16: schema.org Product in the page: title, brand, price, color, composition, image correct on Linen Crew Neck T-Shirt.
- Sizes and colors, verified 2026-12-16: XS to XXL from schema.org size list.
- Stock, partial 2026-12-16: The page gives stock for the open color only, not by size, so each size stays unknown. Stock by size sits behind an address that robots.txt does not allow.
- Garment measurements, partial 2026-12-16: Only a brand-wide body guide (chest and waist ranges in inches, retailer_generic). No garment measurements on the product page.
- Salesforce Commerce Cloud. Search and refinement query strings are disallowed by robots.txt.
- Evidence: linen-crew-neck-t-shirt-M92259596AOPTICWHITE.
- Style numbers begin with M, with I for the suits, and with COH for the jeans by Citizens of Humanity, which keep their own brand.
- Checked 2026-12-17 by ordinary request: <https://www.vince.com/> gave lists with 18 t-shirt, 22 polo, 52 shirt, 59 knitwear, 43 jacket, 52 trousers, 2 jeans, 18 shorts.
- Checked 2026-12-16 by ordinary request: <https://www.vince.com/> gave 3 product links.
- Checked 2026-12-16 by ordinary request: <https://www.vince.com/product/linen-crew-neck-t-shirt-M92259596AOPTICWHITE.html> gave title, fabric, 6 sizes, price, body chart.
- Online service, 2026-12-16: title, fabric, 6 sizes, price, in 1.7 s

### Vuori

- Find products, unavailable 2026-12-16: No list can be read. The collection pages (mens-outerwear and short-sleeve-tees checked) hold no products or prices: a script loads them afterwards. The sitemap has addresses only, the image sitemap is over 4 MB and has no names, /search is disallowed in robots.txt, and there are no public collection files. Single product pages still work.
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

- Find products, partial 2026-12-16: The shop refuses ordinary requests. Its sections for men are read once a day in an ordinary Chrome window on the owner’s computer, from what the pages themselves load: name, colors, price and stock by color. Sizes are not in them.
- Read a product, partial 2026-12-16: read from a page opened in a real browser; ordinary requests are refused. Title, brand, composition and image come from the page schema.org data.
- Sizes and colors, partial 2026-12-16: read from a page opened in a real browser; ordinary requests are refused.
- Stock, partial 2026-12-16: read from a page opened in a real browser; ordinary requests are refused. Stock is per size and color from the page data.
- Garment measurements, partial 2026-12-16: read from a page opened in a real browser; ordinary requests are refused. The garment table is read only when the person has opened the size guide on that page; otherwise the result says so.
- The owner asked for this shop to be read in a real browser. A window that anyone can see opens the pages a person would, slowly. If the shop asks whether a person is there, the reading stops until the owner answers.
- The server never contacts the shop.
- No live check is saved.

### Zegna

- Find products, verified 2026-12-16: Lists of seven garments from the public data that the US category pages read: tshirt 23, polo 41, shirt 60, knitwear 73, jacket 104, trousers 71, jeans 24. No shorts: the shop had no such section on the day. Price, picture, every size with its online stock, and the color that the name begins with, which some jackets and shirts do not have. The sections that are read were complete on the day. Chore jackets that stand only among the overshirts, and the few joggers, are missing, because three requests are made for each garment. The 6 MB product sitemap is not used. Confirmed by a saved live check (npm run check:store --lists) on 2026-12-16.
- Read a product, partial 2026-12-16: Title, brand, price, image and reference (productCode meta) from schema.org and meta tags on one real T-shirt page. No composition on that page; no style code named as such.
- Sizes and colors, partial 2026-12-16: The lists give every size of a piece. The product page draws its size list with a script after it loads, so a pasted link shows none.
- Stock, partial 2026-12-16: The lists give the online stock of each size. The product page draws it with a script after it loads, so a pasted link shows none.
- Garment measurements, partial 2026-12-16: The size guide is one general body chart for the whole range (IT sizes 44-64 against chest, waist, hip, in and cm, marked as an approximate conversion). Read as retailer_generic body ranges in cm. No garment measurements published.
- Sizes are Italian (44, 46, 50 ...) and are kept as the shop writes them. The page lists INT, US and UK equivalents but they are not used to rename sizes.
- Table rows sit inside template tags; the adapter removes the tags before reading them.
- Evidence: one US T-shirt page checked 2026-12-16.
- The category pages are empty as fetched. Their own script asks listing-grid.elementList.json for the products, and robots.txt allows that address.
- Checked 2026-12-17 by ordinary request: <https://www.zegna.com/> gave lists with 23 t-shirt, 41 polo, 60 shirt, 73 knitwear, 104 jacket, 71 trousers, 24 jeans.
- Checked 2026-12-17 by ordinary request: <https://www.zegna.com/> gave lists with 23 t-shirt, 41 polo, 60 shirt, 73 knitwear, 104 jacket, 55 trousers, 24 jeans.
- Checked 2026-12-16 by ordinary request: <https://www.zegna.com/> gave 20 product links.
- Checked 2026-12-16 by ordinary request: <https://www.zegna.com/us-en/ready-to-wear/t-shirts/product.dark-brown-premium-cotton-t-shirt.37722869/> gave title, price, body chart.
- Checked 2026-12-16 by ordinary request: <https://www.zegna.com/us-en/ready-to-wear/t-shirts/product.dark-brown-premium-cotton-t-shirt.37722869/> gave title, price.
- Checked 2026-12-16 by ordinary request: <https://www.zegna.com/us-en/ready-to-wear/t-shirts/product.dark-brown-premium-cotton-t-shirt.37722869/> gave title, price.
- Online service, 2026-12-16: title, 1 size, price, in 1.6 s
