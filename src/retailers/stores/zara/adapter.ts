import * as cheerio from 'cheerio';
import type { StoreAdapter } from '@/retailers/contract';
import { assemble, onHost, rowsOf, sizesOf, withoutQuery } from '@/retailers/shared';
import { parseChart } from '@/server/import/chart';
import { plain } from '@/server/import/facts';
import { linkedProduct } from '@/server/import/jsonld';

const zara: StoreAdapter = {
  id: 'zara', label: 'Zara', matches: onHost('zara.com'), canonical: withoutQuery,
  browser: {
    ready: 'script[type="application/ld+json"]', openPanel: 'button[data-qa-action*="size-guide"]', panel: 'table[class*="measure-size-guide"]', centimetres: '#size-guide-unit-cm',
  },
  parse(sources, url, fetchedAt) {
    const $ = cheerio.load(sources[0]?.text ?? '');
    const linked = linkedProduct($, url);
    const variants = linked?.variants ?? [];
    const charts = $('table[class*="measure-size-guide"]').toArray().map((table) => {
      const guide = $(table).closest('[class*="size-guide"]:has(h1), .zrc-size-guide').first();
      const unit = /^cm$/i.test($('#size-guide-unit-cm[aria-current="true"]').text().trim()) ? 'cm' : $('#size-guide-unit-in[aria-current="true"]').length ? 'in' : undefined;
      return parseChart(rowsOf($, table), { unit, context: guide.find('h1,p').toArray().map((e) => $(e).text()).join('. '), knownSizes: sizesOf(variants), reliability: 'retailer_product' });
    });
    const notes = charts.some((c) => c.measurements.length) ? [] : ['The size guide was not open on this page, so there are no garment measurements. Open the size guide on the page and read it again.'];
    return assemble({ retailer: 'zara', notes, url, title: linked?.name || plain($('h1').first().text()), brand: linked?.brand || 'Zara', composition: linked?.composition, imageUrl: linked?.image ?? null, variants, fetchedAt, fitText: linked?.description ?? '' }, linked?.description ?? '', charts);
  },
};

export default zara;
