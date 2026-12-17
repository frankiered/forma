/**
 * Opens a few pieces of every store's list on their own pages and compares the price, the currency and the colors. A list that answers with
 * another country's prices looks fine by itself, and this is how it is found.
 *
 *   npx tsx scripts/check-live-prices.mts <secrets file> [pieces for each store] [store id ...]
 *
 * It reads that many real pages at every store, so use it after a store's reader changed. What it reads is kept for everyone.
 */
import { readFileSync } from 'node:fs';
import pg from 'pg';
import type { ListedPiece } from '../src/retailers/contract';
import type { ParsedProduct } from '../src/server/import/types';
import { connection } from '../src/server/db/pool';

const [path, many = '2', ...only] = process.argv.slice(2);
const s = JSON.parse(readFileSync(path!, 'utf8')) as { url: string; ref: string; dbPassword: string; poolerHost: string; ca: string; retrieveSecret: string };
const db = new pg.Client(connection(`postgresql://postgres.${s.ref}:${encodeURIComponent(s.dbPassword)}@${s.poolerHost}:5432/postgres`, readFileSync(s.ca, 'utf8')));
await db.connect();
const stores = (await db.query<{ store: string }>('select distinct store from shops.pieces order by store')).rows.map((r) => r.store).filter((x) => !only.length || only.includes(x));
const prices = (v: { price: number | null }[]) => [...new Set(v.flatMap((x) => (x.price === null ? [] : [x.price])))].sort((a, b) => a - b);
let wrong = 0;
const work = async (): Promise<void> => {
  for (let store = stores.shift(); store; store = stores.shift()) {
    const { rows } = await db.query<{ url: string; piece: ListedPiece }>("select url, piece from shops.pieces where store = $1 and price is not null and piece->'variants' @> '[{\"availability\": \"in_stock\"}]' order by md5(url) limit $2", [store, Number(many)]);
    const pick = rows.length ? rows : (await db.query<{ url: string; piece: ListedPiece }>('select url, piece from shops.pieces where store = $1 and price is not null order by md5(url) limit $2', [store, Number(many)])).rows;
    await fetch(`${s.url}/functions/v1/read-part`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-forma-secret': s.retrieveSecret }, body: JSON.stringify({ part: { pages: pick.map((r) => r.url) } }) }).then((r) => r.text());
    for (const { url, piece } of pick) {
      const page = (await db.query<{ page: ParsedProduct | null }>('select page from shops.pieces where url = $1', [url])).rows[0]?.page;
      const [listed, shown] = [prices(piece.variants), prices(page?.variants ?? [])];
      const currency = page?.variants.find((v) => v.price !== null)?.currency ?? page?.currency ?? '';
      // A page may know more colors than the list. One price in common, in the same money, is what matters.
      const verdict = !page ? 'not read ' : !shown.length ? 'no price ' : currency === piece.currency && listed.some((p) => shown.includes(p)) ? 'same     ' : 'DIFFERENT';
      if (verdict === 'DIFFERENT') wrong++;
      console.log(`${store.padEnd(15)} ${verdict} list ${piece.currency} ${listed.slice(0, 3).join('/')}  page ${currency} ${shown.slice(0, 3).join('/') || '-'}  ${page && page.category !== piece.category ? `(page says ${page.category ?? 'nothing'}, list says ${piece.category}) ` : ''}${piece.title.slice(0, 50)}  ${url.slice(0, 110)}`);
    }
  }
};
await Promise.all(Array.from({ length: 5 }, work));
await db.end();
console.log(wrong ? `${wrong} prices differ` : 'No price differs');
process.exit(wrong ? 1 : 0);
