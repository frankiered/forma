/**
 * Asks a running Forma for pieces, the way a person would, and shows what came back and why the rest did not.
 *
 *   npx tsx scripts/check-live-search.mts <secrets file> <site address> "navy heavyweight t-shirt" ["another request" ...]
 *
 * It uses an invented account, which is removed at the end. Each request reads a few real shop pages, so use it sparingly.
 */
import { account, check, rest, signIn, withCleanUp } from './live/support';

const ENDED = ['done', 'failed', 'cancelled'];
await withCleanUp(async () => {
  const me = await signIn(await account('search'), 'native');
  for (const text of rest.length ? rest : ['navy heavyweight t-shirt']) {
    const began = performance.now();
    const seconds = () => ((performance.now() - began) / 1000).toFixed(1);
    let found = await me.call('POST /search', { text });
    let shown = 0;
    console.log(`\n"${text}"`);
    while (!ENDED.includes(found.job.status) && performance.now() - began < 120_000) {
      await new Promise((r) => setTimeout(r, 1000));
      found = await me.call('GET /search/:id', {}, found.job.id);
      if (found.live.length > shown) console.log(`      ${seconds()} s: ${found.live.length} pieces`);
      shown = found.live.length;
    }
    const stores = new Map<string, number>();
    for (const h of found.live) stores.set(h.store?.name ?? '?', (stores.get(h.store?.name ?? '?') ?? 0) + 1);
    console.log(`      ${seconds()} s, ${found.job.status}: ${[...stores].map(([name, n]) => `${name} ${n}`).join(', ') || 'nothing'}`);
    for (const h of found.live) console.log(`        ${h.store?.name}: ${h.title}, ${h.currency} ${h.priceFrom}, ${h.match}, ${h.sizesInStock.length} sizes in stock, picture ${h.imageUrl ? 'yes' : 'no'}`);
    for (const u of found.unverified) console.log(`        not shown: ${u.store?.name ?? new URL(u.url).hostname}: ${u.reason}`);
    for (const m of found.messages) console.log(`        "${m}"`);
    console.log(`        links to the stores' own search: ${found.openAtStore.map((o) => o.store.name).join(', ') || 'none'}`);
    if (found.understood.category !== 'tshirt') {
      check(`"${text}" is not a tee, and the answer says so at once`, found.messages.some((m) => m.includes('for nothing else yet')) && found.live.length === 0, found.messages);
      continue;
    }
    check(`"${text}" brings a page of pieces from several stores`, found.live.length >= 8 && stores.size >= 3, { pieces: found.live.length, stores: stores.size });
  }
});
