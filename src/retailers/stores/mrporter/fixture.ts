// Invented page in the shape of schema.org Product data plus visible text. Not a copy of any real page.
const ld = {
  '@context': 'https://schema.org', '@type': 'Product', name: 'Navy Crew T-shirt', brand: { '@type': 'Brand', name: 'Alphamaker' },
  description: 'Cotton jersey T-shirt. 100% cotton.', image: 'https://img.example.com/a.jpg',
  offers: [
    { '@type': 'Offer', price: '95.00', priceCurrency: 'USD', availability: 'https://schema.org/InStock', size: 'S' },
    { '@type': 'Offer', price: '95.00', priceCurrency: 'USD', availability: 'https://schema.org/OutOfStock', size: 'M' },
  ],
  color: 'Navy', size: ['S', 'M'],
};

export const page = `<html><head><title>Alphamaker Navy Crew T-shirt</title><meta property="og:site_name" content="MR PORTER"/></head><body>
<script type="application/ld+json">${JSON.stringify(ld)}</script>
<h1>Navy Crew T-shirt</h1><p>Model is 187cm and wears a size M.</p>
<p>MR PORTER item number: 55501234</p><p>Designer style ID: AM-TEE-01</p>
<h3>Garment measurements</h3>
<table><tr><th>Size</th><th>S</th><th>M</th></tr><tr><td>Pit to pit (cm)</td><td>51</td><td>53</td></tr><tr><td>Length (cm)</td><td>70</td><td>72</td></tr></table>
</body></html>`;

export const bare = `<html><head><meta property="og:site_name" content="MR PORTER"/></head><body><p>Not a product.</p></body></html>`;
