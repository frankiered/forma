import type { CategoryId } from '@/domain/categories';
import type { StoreAdapter } from '@/retailers/contract';
import { shopifyStore } from '@/retailers/shopify';
import { plain } from '@/server/import/facts';

const STYLE = '(?:classic|active|fleece|french terry|quarter zip|full zip|waffle|stretch|straight|slim|dressy|short sleeve|long sleeve|comfort|commuter|lightweight|chino|twill|bomber|puffer|polo|crew|v[- ]neck|henley|training|2[- ]in[- ]1|\\d+")';
/** Titles read "Heather Navy Classic Polo": the color, then the name of the style. A title that starts with the style says no color, and a pack has several. */
const COLOUR = new RegExp(`^(?:\\d+"\\s+)?(?!${STYLE}(?![\\w]))([a-z][a-z &/-]*?)(?:\\s+\\d+)?\\s+(?=${STYLE}(?![\\w]))`, 'i');
const colourOf = (title: string) => (/\bpacks?\b/i.test(title) ? '' : COLOUR.exec(title)?.[1] ?? '');

/** The shop's own types, because it calls a tee "Short Sleeve Crew", and a "Comfort Knit Shirt" is a shirt rather than a sweater. */
function garmentOf(type: string): CategoryId | null {
  if (/^(short|long) sleeve (crew|v-neck)/i.test(type)) return 'tshirt';
  return /^(short|long) sleeve shirts?$/i.test(type) ? 'shirt' : null;
}

const base = shopifyStore({
  id: 'trueclassic', label: 'True Classic', host: 'trueclassictees.com', brand: 'True Classic', charts: () => [],
  colourFrom: (product) => colourOf(plain(product.title)),
  lists: {
    at: 'www.trueclassictees.com', currency: 'USD',
    // Mostly the shop's "singles", so that its thousands of packs do not crowd out the pieces themselves.
    collections: {
      tshirt: ['crew-neck-singles', 'v-neck-singles', 'long-sleeve-crew-neck-singles'], polo: ['polo-singles', 'mens-sweaters'], shirt: ['mens-shirts-button-up-shirts'],
      knitwear: ['mens-sweaters', 'mens-hoodies-sweatshirts'], jacket: ['mens-jackets', 'new-mens-jackets'], trousers: ['mens-pants', 'joggers-1'], jeans: ['mens-jeans-1'], shorts: ['shorts-1', 'mens-active-shorts-1'],
    },
    kind: (product) => garmentOf(plain(product.product_type)),
  },
});

const typeOf = (file: string): string => {
  try { return plain((JSON.parse(file) as Record<string, unknown>).type); } catch { return ''; }
};

const trueClassic: StoreAdapter = {
  ...base,
  parse(sources, url, fetchedAt) {
    const raw = base.parse(sources, url, fetchedAt);
    const garment = garmentOf(typeOf(sources.find((s) => s.kind === 'data')?.text ?? ''));
    const p = garment ? { ...raw, category: garment, notes: raw.notes.filter((n) => !/not clear/.test(n)) } : raw;
    const notes = [...p.notes];
    if (/\b\d+[- ]?pack\b/i.test(p.title)) notes.push('This is a multi-pack, not a single tee. The price is for the whole pack as listed.');
    // The size tiles recommend a size from body weight and height. They hold no chest or garment number.
    if (/size-chart-modal-tiles/.test(sources.find((s) => s.kind === 'page')?.text ?? '')) notes.push('The shop\'s size guide recommends a size from body weight and height, with no chest or garment measurements, so no chart was used.');
    return { ...p, notes };
  },
};
export default trueClassic;
