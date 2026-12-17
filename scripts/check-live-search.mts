/**
 * Asks a running Forma for pieces, the way a person would, and shows what came back and why the rest did not.
 *
 *   npx tsx scripts/check-live-search.mts <secrets file> <site address> "navy heavyweight t-shirt" ["another request" ...]
 *
 * It uses an invented account, which is removed at the end. The answer comes from the shared list of what the stores sell. Lists that are old are read again, so use it sparingly.
 */
import { account, check, rest, signIn, withCleanUp } from './live/support';

const ENDED = ['done', 'failed', 'cancelled'];
await withCleanUp(async () => {
  const me = await signIn(await account('search'), 'native');
  for (const text of rest.length ? rest : ['navy heavyweight t-shirt']) {
    const began = performance.now();
    const seconds = () => ((performance.now() - began) / 1000).toFixed(1);
    let found = await me.call('POST /search', { text });
    console.log(`\n"${text}"\n      ${seconds()} s: ${found.live.length} pieces, ${found.job.status}`);
    const first = found.live.length;
    const firstAfter = performance.now() - began;
    while (!ENDED.includes(found.job.status) && performance.now() - began < 120_000) {
      await new Promise((r) => setTimeout(r, 1000));
      found = await me.call('GET /search/:id', {}, found.job.id);
    }
    const stores = new Map<string, number>();
    for (const h of found.live) stores.set(h.store?.name ?? '?', (stores.get(h.store?.name ?? '?') ?? 0) + 1);
    console.log(`      ${seconds()} s, ${found.job.status}: ${[...stores].map(([name, n]) => `${name} ${n}`).join(', ') || 'nothing'}`);
    for (const h of found.live.slice(0, 12)) console.log(`        ${h.store?.name}: ${h.title}, ${h.currency} ${h.priceFrom}, ${h.match}, ${h.availability === 'in_stock' ? `${h.sizesInStock.length} sizes in stock` : h.availability === 'out_of_stock' ? 'SOLD OUT' : 'stock unknown'}, ${h.colours.slice(0, 3).join('/') || 'no color'}, picture ${h.imageUrl ? 'yes' : 'no'}${h.verdict ? `, ${h.verdict}` : ''}`);
    if (found.live.length > 12) console.log(`        and ${found.live.length - 12} more`);
    for (const u of found.unverified) console.log(`        not shown: ${u.store?.name ?? new URL(u.url).hostname}: ${u.reason}`);
    for (const m of found.messages) console.log(`        "${m}"`);
    console.log(`        links to the stores' own search: ${found.openAtStore.map((o) => o.store.name).join(', ') || 'none'}`);
    const named = [...stores.keys()].some((name) => text.toLowerCase().includes(name.toLowerCase()));
    check(`"${text}" brings a page of pieces from ${named ? 'the store it names' : 'several stores'}`, found.live.length >= 8 && (named || stores.size >= 3), { pieces: found.live.length, stores: stores.size });
    check(`"${text}" shows its first pieces within three seconds`, first > 0 && firstAfter < 3000, { pieces: first, seconds: (firstAfter / 1000).toFixed(1) });
  }
});
