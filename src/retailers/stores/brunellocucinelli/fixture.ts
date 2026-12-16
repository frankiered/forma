// Invented product page for a shop that refuses ordinary requests. Only the standard data a page carries: schema.org and meta tags.
export const page = (offers = '"offers":{"@type":"Offer","price":"650","priceCurrency":"USD","availability":"https://schema.org/InStock"}') => `<!DOCTYPE html><html><head>
<meta property="og:title" content="Test Cotton Jersey T-shirt"/><meta property="og:image" content="https://img.example.test/bc.jpg"/>
<script type="application/ld+json">{"@context":"https://schema.org","@type":"Product","name":"Test Cotton Jersey T-shirt","brand":{"@type":"Brand","name":"Brunello Cucinelli"},
"color":"Sand","size":["46","48","50"],"description":"A crew neck T-shirt in 100% cotton.","image":["https://img.example.test/bc.jpg"],"sku":"MT0000001"${offers ? `,${offers}` : ''}}</script>
</head><body><h1>Test Cotton Jersey T-shirt</h1></body></html>`;
