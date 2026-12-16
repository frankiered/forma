import { categoryField } from '@/domain/categories';
import { host } from '@/domain/words';
import { storeFor } from '@/retailers';
import type { Db } from '../db/db';
import { change, insert, touch } from '../db/rows';
import type { Listing } from '../matching/same';
import { shareMeasurements, type SharedMeasurement } from '../matching/share';
import { getProduct, type Product } from './products';
import { refreshSaved } from './saved';
import { asParsed } from './search';

const shopAt = (url: string): string => (URL.canParse(url) ? storeFor(new URL(url))?.name ?? host(url) : '');
const listing = (p: Product): Listing => ({
  ...asParsed(p), id: p.id, notes: p.importNotes.notes,
  measurements: p.measurements.map((m) => ({ ...m, store: shopAt(m.sourceUrl) })),
});
/** A copy is stored like any number from a page, with the address it really came from. */
const copy = (db: Db, to: string, list: SharedMeasurement[]) => insert(db, 'product_measurements', list.map(({ store: _named, ...m }) => ({ productId: to, ...m, origin: 'import' })));

/**
 * When the same garment is sold by two shops, what one of them publishes about its size also holds for the other.
 * Runs after a page was read. What was copied from an earlier reading of it is taken back first, so a correction arrives everywhere.
 */
export async function shareWithSame(db: Db, id: string): Promise<void> {
  let mine = await getProduct(db, id);
  if (!mine.canonicalUrl) return;
  const before = await db.query<{ id: string }>("delete from product_measurements where origin = 'import' and not chosen and source_url = $1 and product_id <> $2 returning product_id as id", [mine.canonicalUrl, id]);
  const plain = (column: string) => `regexp_replace(lower(${column}), '[^a-z0-9]', '', 'g')`;
  const others = await db.query<{ id: string }>(`select p.id from products p join products me on me.id = $1 where p.id <> me.id and (
      (me.style_code <> '' and p.style_code <> '' and ${plain('p.brand')} = ${plain('me.brand')})
      or exists (select 1 from product_variants v join product_variants w on ltrim(w.gtin, '0') = ltrim(v.gtin, '0') where v.product_id = p.id and w.product_id = me.id and v.gtin <> '')
    ) order by p.seq limit 40`, [id]);

  const notes: string[] = [];
  const called = (x: { size: string; field: string }) => `${(categoryField(mine.category, x.field)?.label ?? x.field).toLowerCase()} in size ${x.size}`;
  const changed = new Set(before.map((r) => r.id));
  for (const { id: otherId } of others) {
    const other = await getProduct(db, otherId);
    const incoming = shareMeasurements(listing(other), listing(mine));
    if (incoming.copied.length) {
      await copy(db, id, incoming.copied);
      notes.push(...[...new Set(incoming.copied.map((m) => m.store))].map((shop) => `Some measurements come from the page of the same garment at ${shop}.`));
      mine = await getProduct(db, id);
    }
    for (const m of incoming.supporting) notes.push(`A used piece of this garment at ${m.store} measures ${m.cm} cm for the ${called(m)}. This is shown only, not scored.`);
    for (const c of incoming.conflicts) notes.push(`Shops disagree about the ${called(c)}: ${c.values.map((v) => `${v.cm} cm (${v.store})`).join(', ')}.`);

    const outgoing = shareMeasurements(listing(mine), listing(other));
    if (outgoing.copied.length) {
      await copy(db, otherId, outgoing.copied);
      changed.add(otherId);
    }
  }
  for (const other of changed) {
    await touch(db, 'products', other);
    await refreshSaved(db, other);
  }
  if (notes.length) await change(db, 'products', id, { importNotes: { ...mine.importNotes, notes: [...new Set([...mine.importNotes.notes, ...notes])].slice(0, 60) } });
}
