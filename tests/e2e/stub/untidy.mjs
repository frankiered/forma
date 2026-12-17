/** Pieces as untidy as real shops publish them. An address that starts with "untidy" gets these first. All invented. */
const LENGTHS = ['Regular', 'Long'];
const SIZES = ['XS Regular', ...['S', 'M', 'L', 'XL', 'XXL'].flatMap((s) => LENGTHS.map((l) => `${s} ${l}`)), 'M', 'XXXL', '4XL Big and Tall'];
const SHADES = ['Navy', 'Ecru', 'Charcoal', 'Olive', 'Stone', 'Camel', 'Pale blue', 'Black'];
const COLOURS = SHADES.flatMap((s) => [`${s} garment-dyed pigment wash`, `${s} heather / contrast stitch`, `${s} (online exclusive)`]);
const spread = (from, step) => SIZES.map((_, i) => from + i * step);

export const UNTIDY = {
  everything: {
    title: 'Premium-Weight Relaxed Crew | Heavyweight Organic Cotton T-Shirt | Garment-Dyed | New Season | Men’s Essentials',
    brand: '', shop: 'prova', composition: 'Body: 94% organic cotton, 6% elastane. Rib: 97% cotton, 3% elastane. Excludes trims and the hanging loop', stretch: 'low', hemType: 'straight',
    colours: COLOURS, price: 1249.5, currency: 'EUR', pictures: ['navy-tee', 'navy-tee-neck', 'navy-tee-cloth', 'ecru-tee', 'ecru-tee-cloth', 'black-tee', 'olive-tee', 'grey-tee', 'charcoal-tee'],
    fitText: 'Baumwollstretchmischgewebe-Rundhalsausschnitt-Kurzarmshirt. Model is 1.88 m and wears M Regular. Relaxed through the chest, easy through the body, true to size unless you are between two sizes.', country: 'Portugal', sizes: SIZES, sold: ['M Long', 'XXXL'],
    cm: { shoulder: spread(41, 1), chest: spread(48, 1.5), waist: spread(45, 1.5), hem: spread(46, 1.5), frontLength: spread(62, 1), sleeveLength: spread(19, 0.5), sleeveOpening: spread(16, 0.5), collar: spread(20, 0.5) },
    notes: Array.from({ length: 40 }, (_, i) => `The size guide names a row “Point ${i + 1} to seam”, which Forma does not know, so it was left alone.`),
  },
  bare: { title: 'Tee', brand: '', shop: null, composition: '', stretch: 'unknown', hemType: 'unknown', colours: [], price: null, pictures: [], fitText: '', country: '', sizes: [], sold: [], cm: {} },
  broken: {
    title: 'Pocket tee whose picture has moved', brand: 'The Extraordinarily Long Named Shirtmakers Company of Invented Places', shop: 'finta', composition: '100% cotton', stretch: 'none', hemType: 'split', colours: ['White'], price: 128000, currency: 'JPY', pictures: ['no-such-picture'],
    fitText: '', country: 'Japan', sizes: ['1', '2', '3'], sold: ['1', '2', '3'], cm: { chest: [50, 53, 56] },
  },
};
export const LONG_NOTE = 'Ask whether the shop takes it back after a wash, because the last one shrank by two centimeters in length, and look at https://bottega-prova.example/a/very/long/address/that/never/ends/and/has/no/spaces/in/it/at/all before ordering. Twice.';
