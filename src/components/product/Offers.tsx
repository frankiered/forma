import type { Product } from '@/contract/v1';
import { host, money, STOCK } from '@/domain/words';
import { readAt } from '@/lib/when';

/** Colors and sizes on sale, grouped so that equal offers are said once. */
export function Offers({ product: p }: { product: Product }) {
  if (!p.variants.length) return <p className="soft">No offers are known. {p.url ? 'Read the page again to look for them.' : 'This piece was typed in by hand.'}</p>;
  const groups = new Map<string, Product['variants']>();
  for (const v of p.variants) {
    const key = [v.colour, v.price, v.currency, v.url].join('|');
    groups.set(key, [...(groups.get(key) ?? []), v]);
  }
  return (
    <ul className="lines">{[...groups].map(([key, offers]) => {
      const first = offers[0]!;
      const of = (a: keyof typeof STOCK) => offers.filter((v) => v.availability === a).map((v) => v.size || 'one size').join(', ');
      return (
        <li key={key}>
          <span className="what">
            {first.colour || 'Color not named'}, <span className="figures">{money(first.price, first.currency)}</span><br />
            <span className="small">{(['in_stock', 'out_of_stock', 'unknown'] as const).filter(of).map((a) => `${STOCK[a]}: ${of(a)}. `)}{readAt(first.checkedAt)}.{first.note && ` ${first.note}`}</span>
          </span>
          {host(first.url) && <a className="small" href={first.url} target="_blank" rel="noopener noreferrer">{host(first.url)}</a>}
        </li>
      );
    })}</ul>
  );
}
