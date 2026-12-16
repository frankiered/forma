/// <reference types="vite/client" />
import { randomUUID } from 'node:crypto';
import { vi } from 'vitest';
import { ENDPOINTS, type EndpointName, type ErrorBody, type Input, type Output } from '@/contract/v1';
import { readEnv } from '@/server/env';
import { createDeps, replaceDeps } from '@/server/services/deps';
import type { ParsedProduct } from '@/server/import/types';
import { openTestDatabase, type TestDatabase } from '../../services/support/database';
import { page } from '../../services/support/things';
import { PUBLISHABLE, RETRIEVE_SECRET, SECRET, SUPABASE, fakeSupabase, type FakeSupabase, type SignedIn } from './supabase';

/** What Next runs once an answer has been sent. */
const afterwards: Promise<unknown>[] = [];
vi.mock('next/server', () => ({ after: (work: () => Promise<unknown>) => void afterwards.push(work()) }));

export const SITE = 'https://forma.example.test';
const files = import.meta.glob<Record<string, (r: Request, c: { params: Promise<Record<string, string>> }) => Promise<Response>>>('../../../../src/app/api/v1/**/route.ts');
const fileFor = (path: string) => `../../../../src/app/api/v1${path.replace(':id', '[id]')}/route.ts`;
/** Calls in the contract that have no file yet. */
export const missing = (Object.keys(ENDPOINTS) as EndpointName[]).filter((name) => !files[fileFor(name.split(' ')[1]!)]);
export const routeFiles = Object.keys(files);

export interface Options {
  as?: SignedIn | null; by?: 'bearer' | 'cookie'; id?: string; headers?: Record<string, string>; key?: string; form?: FormData; raw?: BodyInit;
}
export interface Answer<N extends EndpointName> { status: number; body: Output<N>; error: ErrorBody['error']; headers: Headers; cookies: string[] }
export interface App {
  database: TestDatabase; supabase: FakeSupabase;
  call<N extends EndpointName>(name: N, input: Input<N>, o?: Options): Promise<Answer<N>>;
  /** The same, and fails unless it worked. */
  ok<N extends EndpointName>(name: N, input: Input<N>, o?: Options): Promise<Output<N>>;
  /** Plays the edge function for one job. */
  read(jobId: string, product?: Partial<ParsedProduct>, chosen?: { colour: string; size: string } | null): Promise<void>;
  finishJob(jobId: string, result: object): Promise<void>;
  /** Imports a page and answers the id of the product. */
  product(as: SignedIn, over?: Partial<ParsedProduct>, chosen?: { colour: string; size: string } | null): Promise<string>;
  settle(): Promise<void>;
  close(): Promise<void>;
}

export async function openApp(): Promise<App> {
  const database = await openTestDatabase();
  const supabase = fakeSupabase(database);
  const env = readEnv({ SUPABASE_URL: SUPABASE, SUPABASE_PUBLISHABLE_KEY: PUBLISHABLE, SUPABASE_SECRET_KEY: SECRET, DATABASE_URL: 'postgresql://api_login:none@localhost:1/postgres', FORMA_RETRIEVE_SECRET: RETRIEVE_SECRET, FORMA_SITE_URL: SITE });
  replaceDeps(createDeps(env, database, supabase.request, true));

  const settle = async () => { while (afterwards.length) await afterwards.shift(); };
  const call: App['call'] = async (name, input, o = {}) => {
    const [method, path] = name.split(' ') as [string, string];
    const query = method === 'GET' || method === 'DELETE';
    const url = new URL(`${SITE}/api/v1${path.replace(':id', encodeURIComponent(o.id ?? ''))}`);
    if (query) for (const [k, v] of Object.entries(input as object)) if (v !== undefined) url.searchParams.set(k, String(v));
    const headers = new Headers({ host: new URL(SITE).host, ...(query || o.form ? {} : { 'content-type': 'application/json' }) });
    if (o.as && o.by === 'cookie') {
      headers.set('cookie', `theme=dark; __Host-access=${o.as.accessToken}; __Host-refresh=${o.as.refreshToken}`);
      headers.set('origin', SITE);
    } else if (o.as) headers.set('authorization', `Bearer ${o.as.accessToken}`);
    if (o.key) headers.set('idempotency-key', o.key);
    for (const [k, v] of Object.entries(o.headers ?? {})) if (v) headers.set(k, v); else headers.delete(k);
    const handler = (await files[fileFor(path)]!())[method]!;
    const r = await handler(new Request(url, { method, headers, ...(query ? {} : { body: o.raw ?? o.form ?? JSON.stringify(input), duplex: 'half' }) }), { params: Promise.resolve<Record<string, string>>(o.id === undefined ? {} : { id: o.id }) });
    await settle();
    const body = await r.json();
    return { status: r.status, body, error: body.error, headers: r.headers, cookies: r.headers.getSetCookie() };
  };
  const rpc = (text: string, params: unknown[]) => database.as('service_role', null, async (db) => (await db.query<{ r: unknown }>(`select ${text} as r`, params))[0]!.r);
  const finishJob = async (id: string, result: object) => {
    const job = (await rpc("public.claim_job($1, 'edge')", [id])) as { lease: string } | null;
    if (!job) throw new Error('That job was not waiting for a reader.');
    await rpc('public.complete_job($1, $2, $3::jsonb)', [id, job.lease, JSON.stringify(result)]);
  };
  const ok: App['ok'] = async (name, input, o) => {
    const r = await call(name, input, o);
    if (r.status !== 200) throw new Error(`${name} answered ${r.status}: ${JSON.stringify(r.error)}`);
    return r.body;
  };
  const readPage: App['read'] = (id, product = {}, chosen = null) => finishJob(id, { product: page({ fetchedAt: new Date().toISOString(), ...product }), chosen });
  return {
    database, supabase, call, settle, finishJob, ok, read: readPage,
    async product(as, over = {}, chosen = null) {
      const url = over.url ?? `https://shop.example/tee-${randomUUID()}`;
      const job = await ok('POST /imports', { url }, { as });
      await readPage(job.id, { ...over, url }, chosen);
      const done = await ok('GET /jobs/:id', {}, { as, id: job.id });
      if (!done.productId) throw new Error(`The page was not turned into a product: ${done.message}`);
      return done.productId;
    },
    close: async () => {
      replaceDeps(undefined);
      await database.close();
    },
  };
}
