import { automaticAllowed, type Entitlement } from './gate';
import type { Provider } from './handoff';
import { SERVICES, type ProblemCode } from './services';

const SAY: Record<Exclude<ProblemCode, 'locked'>, (name: string) => string> = {
  key: (n) => `${n} did not accept the key. It may have expired.`, quota: (n) => `The free use of ${n} is used up.`, refused: (n) => `${n} did not want to answer this request.`, rate_limited: (n) => `${n} asked for fewer requests. Try again later.`,
  overloaded: (n) => `${n} is too busy right now. Try again later.`, timeout: (n) => `${n} took too long to answer.`, cancelled: () => 'The request was stopped.', incomplete: (n) => `The answer from ${n} was cut short, so it was not used.`,
  network: (n) => `${n} could not be reached.`, failed: (n) => `${n} had a problem with this request.`,
};

/** Says what went wrong in plain words. It never holds the key or anything the service wrote. */
export class AssistantProblem extends Error {
  override name = 'AssistantProblem';
  constructor(readonly code: ProblemCode, message: string, readonly retryAfter?: number) { super(message); }
}

export interface AskOptions { key: () => string; request: typeof fetch; signal?: AbortSignal; timeoutMs?: number; records?: readonly Entitlement[] }
const MAX_TURNS = 4;

/**
 * Sends a request to a provider. Runs on the server only. The gate comes first: while it is closed the key is not read and nothing is sent.
 * The answer is untrusted text for `readAnswer`.
 */
export async function askAssistant(provider: Provider, prompt: string, { key, request, signal, timeoutMs = 180_000, records }: AskOptions): Promise<string> {
  const gate = automaticAllowed(provider, records);
  if (!gate.allowed) throw new AssistantProblem('locked', gate.reason);

  const service = SERVICES[provider];
  const problem = (code: Exclude<ProblemCode, 'locked'>, retryAfter?: number) => new AssistantProblem(code, SAY[code](service.name), retryAfter);
  if (signal?.aborted) throw problem('cancelled');
  const limit = AbortSignal.timeout(timeoutMs);
  const stop = signal ? AbortSignal.any([signal, limit]) : limit;
  const stopped = new Promise<never>((_, fail) => stop.addEventListener('abort', () => fail(new Error('stopped')), { once: true }));
  stopped.catch(() => undefined);

  const headers = service.headers(key());
  let body = service.body(prompt);
  let text = '';
  for (let turn = 0; turn < MAX_TURNS; turn++) {
    let response: Response;
    let raw: string;
    try {
      response = await Promise.race([request(service.url, { method: 'POST', headers, body: JSON.stringify(body), signal: stop }), stopped]);
      raw = await Promise.race([response.text(), stopped]);
    } catch {
      throw problem(signal?.aborted ? 'cancelled' : limit.aborted ? 'timeout' : 'network');
    }
    let answer: unknown = null;
    try {
      answer = JSON.parse(raw);
    } catch { /* not JSON, so it is handled as an answer without content */ }
    if (!response.ok) {
      const wait = Number(response.headers.get('retry-after') ?? NaN);
      const retryAfter = Number.isFinite(wait) && wait >= 0 ? wait : undefined;
      throw problem(service.problem(response.status, answer, retryAfter) as Exclude<ProblemCode, 'locked'>, retryAfter);
    }
    const reading = service.read(answer, body);
    if ('problem' in reading) throw problem(reading.problem as Exclude<ProblemCode, 'locked'>);
    text += reading.text;
    if (!reading.next) {
      if (!text.trim()) throw problem('failed');
      return text;
    }
    body = reading.next;
  }
  throw problem('incomplete');
}
