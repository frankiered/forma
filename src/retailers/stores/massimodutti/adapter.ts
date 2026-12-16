import * as cheerio from 'cheerio';
import type { StoreAdapter } from '@/retailers/contract';
import { assemble, onHost, sizesOf, visibleText, withoutQuery } from '@/retailers/shared';
import { parseChart } from '@/server/import/chart';
import { plain, titleCase } from '@/server/import/facts';
import { linkedProduct } from '@/server/import/jsonld';

const massimoDutti: StoreAdapter = {
  id: 'massimodutti', label: 'Massimo Dutti', matches: onHost('massimodutti.com'), canonical: withoutQuery,
  browser: {
    ready: 'script[type="application/ld+json"]', openPanel: 'size-guide-drawer-wrapper button', panel: '.size-guide-table__row', centimetres: 'equivalence button:has-text("cm")', sizeButtons: '.size-guide-sizes [role="radio"]',
  },
  parse(sources, url, fetchedAt) {
    const $ = cheerio.load(sources[0]?.text ?? '');
    const linked = linkedProduct($, url);
    const variants = linked?.variants ?? [];
    const text = visibleText($);
    const notes: string[] = [];

    // The page and its own data can disagree about stock. Neither side is believed then.
    if (/^(out of stock|sold out)/im.test(text)) {
      const shown = titleCase(/^colou?r\s*:?\s*([^\n]+)$|^colou?r\s*:?\n([^\n]+)/im.exec(text)?.slice(1).find(Boolean) ?? '');
      const affected = variants.filter((v) => v.availability !== 'out_of_stock' && (!variants.some((x) => x.colour === shown) || v.colour === shown));
      for (const v of affected) Object.assign(v, { availability: 'unknown', note: 'The page says out of stock, but its data says in stock.' });
      if (affected.length) notes.push(`The page and its data disagree about stock${shown ? ` for ${shown}` : ''}, so stock is shown as unknown.`);
    }

    const charts = sources.flatMap((s) => {
      const $$ = cheerio.load(s.text);
      const rows = $$('.size-guide-table__row').toArray().map((r) => [$$(r).find('.size-guide-table__label').text().trim(), $$(r).find('.size-guide-table__cell').text().replace(/\s+/g, ' ').trim()]);
      const size = $$('.size-guide-sizes [role="radio"][aria-checked="true"]').text().trim();
      if (!rows.length || !size) return [];
      const statement = /[^.\n]*contours?[^.\n]*\.?/i.exec(visibleText($$))?.[0] ?? '';
      return [parseChart([['Measurement', size], ...rows as string[][]], { context: `Garment measurements. ${statement}`, knownSizes: sizesOf(variants), reliability: 'retailer_product' })];
    });
    if (!charts.length) notes.push('The size guide was not open on this page, so there are no garment measurements. Open the size guide on the page and read it again.');
    const fit = /^this item [^\n]*(fit|length)[^\n]*$/im.exec(text)?.[0] ?? '';
    const described = text.split('\n').find((l) => /^t-?shirt|made (of|from|with)/i.test(l) && l.length > 20) ?? '';
    const reference = /^ref\.?\s*([\d/]+)/im.exec(text)?.[1] ?? '';
    return assemble({ retailer: 'massimodutti', url, title: linked?.name || plain($('h1').first().text()), brand: 'Massimo Dutti', reference, imageUrl: linked?.image ?? null, variants, fetchedAt, notes, fitText: plain(`${fit} ${described}`, 400) }, `${linked?.name ?? ''}. ${described} ${fit}`, charts);
  },
};

export default massimoDutti;
