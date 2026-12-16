// Invented made-to-order shirt. Structure follows schema.org Product data; the table is present only when the page states finished measurements.
const ld = {
  '@context': 'https://schema.org', '@type': 'Product', name: 'Test Poplin Shirt', description: 'Made to order from a 100% cotton poplin.',
  image: 'https://images.example.com/poplin.jpg', offers: { '@type': 'Offer', price: 120, priceCurrency: 'USD', availability: 'https://schema.org/InStock' },
};
const finished = `<table><caption>Finished garment measurements, laid flat, in inches</caption><tr><th>Size</th><th>Chest</th><th>Length</th></tr><tr><td>M</td><td>22</td><td>29</td></tr><tr><td>L</td><td>24</td><td>30</td></tr></table>`;
const unstated = '<table><tr><th>Size</th><th>Chest</th></tr><tr><td>M</td><td>22</td></tr><tr><td>L</td><td>24</td></tr></table>';
export const page = (table: 'finished' | 'unstated' | 'none' = 'none') => `<!doctype html><html><head><script type="application/ld+json">${JSON.stringify(ld)}</script></head><body><h1>Test Poplin Shirt</h1>${table === 'finished' ? finished : table === 'unstated' ? unstated : ''}</body></html>`;
