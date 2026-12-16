import type { z } from 'zod';
import type { handoff, handoffInput, handoffPreview } from '@/contract/v1';
import { AI_MEASUREMENT, acceptClaims, readAnswer, type AnswerProduct } from '../ai/answer';
import { writeHandoff, type Provider } from '../ai/handoff';
import type { Db } from '../db/db';
import { camel, insert, touch } from '../db/rows';
import { Problem, gone } from './problem';
import { findProduct, getProduct, type Product } from './products';

interface Row { id: string; provider: Provider; prompt: string; openUrl: string; leftOut: string[]; products: AnswerProduct[]; answer: string | null; createdAt: string }

/** What the answer is checked against later. The request itself is written from the public facts only. */
const asAsked = (p: Product): AnswerProduct => ({
  id: p.id, url: p.canonicalUrl, title: p.title, brand: p.brand, category: p.category, styleCode: p.styleCode, composition: p.composition, hemType: p.hemType, colours: [...new Set(p.variants.map((v) => v.colour).filter(Boolean))], sizes: p.sizes,
  measurements: p.measurements.map(({ size, field, cm }) => ({ size, field, cm })),
});

export async function startHandoff(db: Db, { provider, productIds, question }: z.output<typeof handoffInput>): Promise<z.output<typeof handoff>> {
  const products: AnswerProduct[] = [];
  // Their order matters: a product without an address is named by its place.
  for (const id of new Set(productIds)) products.push(asAsked(await getProduct(db, id)));
  const { prompt, openUrl, leftOut } = writeHandoff(products, question, provider);
  const [row] = await insert<Row>(db, 'ai_handoffs', [{ provider, question, prompt, openUrl, leftOut, products }]);
  return { id: row!.id, provider, prompt, openUrl, leftOut, createdAt: row!.createdAt };
}

async function handoffRow(db: Db, id: string): Promise<Row> {
  const [row] = await db.query('select * from ai_handoffs where id = $1 for update', [id]);
  if (!row) throw gone('request');
  return camel<Row>(row);
}

/** Checks a pasted answer. The text is kept, because accepting reads it again and takes nothing from the client but keys. */
export async function checkAnswer(db: Db, id: string, text: string): Promise<z.output<typeof handoffPreview>> {
  const { products } = await handoffRow(db, id);
  await db.query('update ai_handoffs set answer = $2 where id = $1', [id, text]);
  return { handoffId: id, ...readAnswer(text, products).preview };
}

/** Adds the chosen items beside everything else. They change no score, no price and none of your own corrections. Doing it twice adds nothing. */
export async function acceptItems(db: Db, id: string, keys: string[]): Promise<{ added: number }> {
  const { answer, products } = await handoffRow(db, id);
  if (answer === null) throw new Problem('invalid', 'Paste the answer first.');
  const { inUse: _shownOnly, ...kind } = AI_MEASUREMENT;
  let added = 0;
  for (const c of acceptClaims(answer, products, keys)) {
    // It may have been deleted since the request was written.
    if (!(await findProduct(db, c.productId))) continue;
    if (c.cm !== null && c.size) {
      const [known] = await db.query("select 1 from product_measurements where product_id = $1 and size = $2 and field = $3 and cm = $4 and source_url = $5 and origin = 'ai'", [c.productId, c.size, c.field, c.cm, c.sourceUrl]);
      if (known) continue;
      await insert(db, 'product_measurements', [{ productId: c.productId, size: c.size, field: c.field, cm: c.cm, originalValue: c.originalValue ?? c.cm, originalUnit: c.originalUnit ?? 'cm', ...kind, chosen: false, excerpt: c.quote, sourceUrl: c.sourceUrl }]);
    } else {
      const [known] = await db.query("select 1 from product_evidence where product_id = $1 and field = $2 and value = $3 and source_url = $4 and origin = 'ai'", [c.productId, c.field, c.value, c.sourceUrl]);
      if (known) continue;
      await insert(db, 'product_evidence', [{ productId: c.productId, field: c.field, value: c.value, excerpt: c.quote, sourceUrl: c.sourceUrl, reliability: kind.reliability, origin: 'ai' }]);
    }
    await touch(db, 'products', c.productId);
    added++;
  }
  return { added };
}
