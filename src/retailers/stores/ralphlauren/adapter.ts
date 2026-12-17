import * as cheerio from 'cheerio';
import type { StoreAdapter } from '@/retailers/contract';
import { assemble, onHost, sizesOf, tableCharts, withoutQuery } from '@/retailers/shared';
import { plain } from '@/server/import/facts';
import { linkedProduct } from '@/server/import/jsonld';

/** Ralph Lauren names its fits. The name is fit text; it says nothing about how many centimeters. */
const FIT = /\b(?:classic|custom slim|custom|slim|relaxed|regular|big|tall|athletic)(?: fit)\b/i;

/**
 * The shop refuses automated requests, so this reads only the page a person already has open, through its standard product data.
 */
const ralphlauren: StoreAdapter = {
  id: 'ralphlauren', label: 'Ralph Lauren', matches: onHost('ralphlauren.com'), canonical: withoutQuery,
  parse(sources, url, fetchedAt) {
    const $ = cheerio.load(sources[0]?.text ?? '');
    const linked = linkedProduct($, url);
    const variants = linked?.variants ?? [];
    const title = linked?.name ?? '';
    const fit = FIT.exec(`${title}. ${linked?.description ?? ''}`)?.[0] ?? '';
    return assemble({
      retailer: 'ralphlauren', url, title, brand: linked?.brand || (linked ? 'Ralph Lauren' : ''), variants, fetchedAt, composition: linked?.composition || undefined,
      fitText: plain(fit.replace(/\b\w/g, (c) => c.toUpperCase()).replace(/\bfit\b/i, 'Fit'), 100), imageUrl: linked?.image ?? null,
    }, linked?.description ?? '', tableCharts($, sizesOf(variants), title));
  },
};

export default ralphlauren;
