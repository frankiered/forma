import { z } from 'zod';
import { keyHeaders } from '../auth/supabase';
import type { PhotoFolder } from './photos';
import { Problem } from './problem';

const signed = z.array(z.object({ path: z.string().nullable(), signedURL: z.string().nullable() }));
const listed = z.array(z.object({ name: z.string() }));
const BATCH = 100;

export interface StoredPhotos extends PhotoFolder {
  /** Empties the folder, also of files that no record mentions. Safe to repeat. */
  empty(): Promise<void>;
}

/** The private bucket, used with the person's own token, so the storage rules in the database decide what is allowed. */
export function supabasePhotos(o: { url: string; publishableKey: string; request: typeof fetch; token: string; ownerId: string }): StoredPhotos {
  const base = `${o.url}/storage/v1`;
  const name = (id: string) => `${o.ownerId}/${z.uuid().parse(id)}.jpg`;
  async function ask(path: string, init: RequestInit & { headers?: Record<string, string> }): Promise<Response> {
    try {
      return await o.request(`${base}${path}`, { ...init, cache: 'no-store', signal: AbortSignal.timeout(15_000), headers: { ...keyHeaders(o.publishableKey), authorization: `Bearer ${o.token}`, ...init.headers } });
    } catch {
      throw down();
    }
  }
  const down = () => new Problem('unavailable', 'Photos cannot be reached right now. Try again in a minute.', { retryAfter: 60 });
  const json = async (path: string, body: object, method = 'POST') => {
    const r = await ask(path, { method, body: JSON.stringify(body), headers: { 'content-type': 'application/json' } });
    if (!r.ok) throw down();
    return r.json() as Promise<unknown>;
  };
  const removeNames = async (names: string[]) => {
    for (let i = 0; i < names.length; i += BATCH) await json('/object/photos', { prefixes: names.slice(i, i + BATCH) }, 'DELETE');
  };
  return {
    async put(id, jpeg) {
      const r = await ask(`/object/photos/${name(id)}`, { method: 'POST', body: jpeg as BodyInit, headers: { 'content-type': 'image/jpeg', 'cache-control': 'max-age=3600', 'x-upsert': 'false' } });
      // A restore may find the same picture still there.
      if (!r.ok && !/duplicate|already exists/i.test(await r.text().catch(() => ''))) throw down();
    },
    async read(id) {
      const r = await ask(`/object/authenticated/photos/${name(id)}`, { method: 'GET' });
      return r.ok ? new Uint8Array(await r.arrayBuffer()) : null;
    },
    async sign(ids, seconds) {
      const out = new Map<string, string>();
      for (const { path, signedURL } of signed.parse(await json('/object/sign/photos', { expiresIn: seconds, paths: ids.map(name) }))) {
        const id = path?.slice(o.ownerId.length + 1, -'.jpg'.length);
        if (id && signedURL) out.set(id, `${base}${signedURL}`);
      }
      return out;
    },
    remove: (ids) => removeNames(ids.map(name)),
    async empty() {
      for (let round = 0; round < 100; round++) {
        const names = listed.parse(await json('/object/list/photos', { prefix: o.ownerId, limit: BATCH, offset: 0 })).map((f) => `${o.ownerId}/${f.name}`);
        if (!names.length) return;
        await removeNames(names);
      }
      throw down();
    },
  };
}
