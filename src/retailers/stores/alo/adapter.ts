import { compositionFrom, excerptOf, COMPOSITION, plain } from '@/server/import/facts';
import { shopifyStore } from '@/retailers/shopify';
import type { StoreAdapter } from '@/retailers/contract';

const base = shopifyStore({ id: 'alo', label: 'Alo', host: 'aloyoga.com' });

/** The page keeps its fabric line in a small data object, as `"fabrication":"...\n94% Polyester, 6% Elastane\n..."`. */
function fabricLine(page: string): string {
  const raw = /"fabrication":("(?:[^"\\]|\\.)*")/.exec(page)?.[1];
  if (!raw) return '';
  try {
    return String(JSON.parse(raw));
  } catch {
    return '';
  }
}

const alo: StoreAdapter = {
  ...base,
  parse(sources, url, fetchedAt) {
    const product = base.parse(sources, url, fetchedAt);
    if (product.composition) return product;
    const line = fabricLine(sources.find((s) => s.kind === 'page')?.text ?? '');
    const composition = compositionFrom(line);
    if (!composition) return product;
    return { ...product, composition, evidence: [...product.evidence, { field: 'composition', value: composition, excerpt: plain(excerptOf(line, COMPOSITION) || composition, 300), reliability: 'retailer_product' }] };
  },
};

export default alo;
