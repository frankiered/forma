import { z } from 'zod';
import { CATEGORY_IDS, type CategoryId } from '@/domain/categories';
import { MOST_PAGE_TURNS } from './run';
import type { Part, PartResult } from './search';

const say = (status: number, body: unknown, more = {}) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...more } });
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** Takes the same time whatever was sent, because two digests of equal length are compared to the end. */
async function same(a: string, b: string): Promise<boolean> {
  const digest = async (s: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
  const [x, y] = await Promise.all([digest(a), digest(b)]);
  return x.reduce((different, byte, i) => different | (byte ^ y[i]!), 0) === 0;
}

const garment = z.enum(CATEGORY_IDS);
/** Only this function sends parts to itself, so the words of a web search are not checked one by one. */
const partSchema = z.union([
  z.strictObject({ list: z.strictObject({ store: z.string().max(40), garment }) }), z.strictObject({ pages: z.array(z.url({ protocol: /^https$/ }).max(2000)).min(1).max(8) }),
  z.strictObject({ words: z.strictObject({ query: z.looseObject({ category: garment, clear: z.boolean() }), domains: z.array(z.string().max(200)).max(20) }) }),
]);

export interface HandlerOptions {
  secret: string;
  worker: string;
  /** Does the job after the answer has been sent. */
  start(jobId: string): void;
  /** Does one part of a search and answers with what it found. */
  part(part: Part): Promise<PartResult>;
  /** Starts the daily round and does it after the answer has been sent. */
  refresh(garments: CategoryId[], turn: number): void;
  /** Goes on with single pages, without the stores that said no. */
  pages(turn: number, without: string[]): void;
  /** Whether names can be looked up and the queue can be reached. */
  check(): Promise<Record<string, boolean>>;
}

/** POST { jobId } with the header x-forma-secret answers at once. POST { part } answers when that part is done. POST { refresh } starts the daily round, POST { pages } its second half. Only Forma knows the secret. */
export const createHandler = (o: HandlerOptions) => async (request: Request): Promise<Response> => {
  if (request.method !== 'POST') return say(405, { error: 'Use POST.' });
  if (o.secret.length < 32 || !(await same(request.headers.get('x-forma-secret') ?? '', o.secret))) return say(401, { error: 'Not allowed.' });
  if (Number(request.headers.get('content-length') ?? 0) > 20_000) return say(413, { error: 'Too large.' });
  const body = (await request.json().catch(() => null)) as { jobId?: unknown; check?: unknown; part?: unknown; refresh?: unknown; pages?: unknown; turn?: unknown } | null;
  if (body?.check === true) return say(200, await o.check(), { 'x-worker': o.worker });
  if (body?.part !== undefined) {
    const part = partSchema.safeParse(body.part);
    return part.success ? say(200, await o.part(part.data as unknown as Part), { 'x-worker': o.worker }) : say(400, { error: 'That part of a search cannot be read.' });
  }
  if (body?.refresh !== undefined) {
    const garments = z.array(garment).min(1).max(CATEGORY_IDS.length).safeParse(body.refresh);
    // Each turn is a worker of its own. Eight garments take about ten, so a round that needs forty is going nowhere.
    const turn = z.number().int().min(0).max(39).default(0).safeParse(body.turn);
    if (!garments.success || !turn.success) return say(400, { error: 'Name the garments to refresh.' });
    o.refresh(garments.data, turn.data);
    return say(202, { accepted: true });
  }
  if (body?.pages !== undefined) {
    const asked = z.strictObject({ turn: z.number().int().min(0).max(MOST_PAGE_TURNS - 1), without: z.array(z.string().max(40)).max(100) }).safeParse(body.pages);
    if (!asked.success) return say(400, { error: 'Say which minute of the round it is.' });
    o.pages(asked.data.turn, asked.data.without);
    return say(202, { accepted: true });
  }
  if (typeof body?.jobId !== 'string' || !UUID.test(body.jobId)) return say(400, { error: 'Send { "jobId": "<uuid>" }.' });
  o.start(body.jobId);
  return say(202, { accepted: true });
};
