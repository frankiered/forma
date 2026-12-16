const say = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** Takes the same time whatever was sent, because two digests of equal length are compared to the end. */
async function same(a: string, b: string): Promise<boolean> {
  const digest = async (s: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
  const [x, y] = await Promise.all([digest(a), digest(b)]);
  return x.reduce((different, byte, i) => different | (byte ^ y[i]!), 0) === 0;
}

export interface HandlerOptions {
  secret: string;
  /** Does the job after the answer has been sent. */
  start(jobId: string): void;
  /** Whether names can be looked up and the queue can be reached. */
  check(): Promise<Record<string, boolean>>;
}

/** POST { jobId } with the header x-forma-secret. Answers at once. Only Forma's API knows the secret. */
export const createHandler = (o: HandlerOptions) => async (request: Request): Promise<Response> => {
  if (request.method !== 'POST') return say(405, { error: 'Use POST.' });
  if (o.secret.length < 32 || !(await same(request.headers.get('x-forma-secret') ?? '', o.secret))) return say(401, { error: 'Not allowed.' });
  if (Number(request.headers.get('content-length') ?? 0) > 2000) return say(413, { error: 'Too large.' });
  const body = (await request.json().catch(() => null)) as { jobId?: unknown; check?: unknown } | null;
  if (body?.check === true) return say(200, await o.check());
  if (typeof body?.jobId !== 'string' || !UUID.test(body.jobId)) return say(400, { error: 'Send { "jobId": "<uuid>" }.' });
  o.start(body.jobId);
  return say(202, { accepted: true });
};
