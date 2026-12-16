import { describe, expect, test, vi } from 'vitest';
import { aiProvider } from '@/contract/v1';
import { askAssistant, AssistantProblem } from '@/server/ai/assistants';
import { automaticAllowed, ENTITLEMENTS, listProviders, type Entitlement } from '@/server/ai/gate';

const PROVIDERS = ['anthropic', 'openai'] as const;
type Provider = (typeof PROVIDERS)[number];
/** Stand-in records. No such document exists today, so these are only for proving how the code behaves behind the gate. */
const record = (provider: Provider, over: Partial<Entitlement> = {}): Entitlement => {
  const site = provider === 'anthropic' ? 'https://platform.claude.com' : 'https://developers.openai.com';
  return { provider, free: { document: `${site}/stand-in-free`, checkedAt: '2026-12-16' }, zeroLimit: { document: `${site}/stand-in-limit`, checkedAt: '2026-12-16' }, ...over };
};
const open = PROVIDERS.map((p) => record(p));
const SECRET = 'stand-in-key-value';

describe('the gate', () => {
  test('is closed today for both, with a reason', () => {
    expect(ENTITLEMENTS).toEqual([]);
    for (const p of PROVIDERS) {
      const { allowed, reason } = automaticAllowed(p);
      expect(allowed).toBe(false);
      expect(reason.length).toBeGreaterThan(40);
    }
  });
  test('needs both a free entitlement and a spending limit of zero, each with an official document and a date', () => {
    expect(automaticAllowed('anthropic', [record('anthropic')]).allowed).toBe(true);
    const bad: unknown[] = [
      record('openai'), record('anthropic', { free: undefined }), record('anthropic', { zeroLimit: undefined }),
      record('anthropic', { free: { document: 'https://blog.example/free-claude', checkedAt: '2026-12-16' } }), record('anthropic', { free: { document: 'https://claude.com.evil.example/x', checkedAt: '2026-12-16' } }),
      record('anthropic', { zeroLimit: { document: 'http://platform.claude.com/x', checkedAt: '2026-12-16' } }), record('anthropic', { zeroLimit: { document: 'https://developers.openai.com/x', checkedAt: '2026-12-16' } }),
      record('anthropic', { free: { document: 'https://platform.claude.com/x', checkedAt: '' } }), {}, null, 'yes',
    ];
    for (const b of bad) expect(automaticAllowed('anthropic', [b as Entitlement]).allowed, JSON.stringify(b)).toBe(false);
  });
  test('the list for the app is honest and links to the official page', () => {
    const list = listProviders();
    expect(list.map((p) => aiProvider.parse(p))).toEqual(list);
    expect(list.map((p) => p.name)).toEqual(['Claude', 'ChatGPT']);
    for (const p of list) expect(p.automatic.available).toBe(false);
    expect(list[0]!.automatic.reason).toMatch(/API key/);
    expect(new URL(list[0]!.automatic.readMore).hostname).toBe('code.claude.com');
    expect(list[1]!.automatic.reason).toMatch(/waitlist/);
    expect(new URL(list[1]!.automatic.readMore).hostname).toBe('developers.openai.com');
  });
});

describe('while the gate is closed', () => {
  test.each(PROVIDERS)('%s: no key is read and no request is made', async (provider) => {
    const key = vi.fn(() => SECRET);
    const request = vi.fn<typeof fetch>();
    for (const records of [undefined, [], [record(provider, { zeroLimit: undefined })]]) {
      await expect(askAssistant(provider, 'hello', { key, request, records })).rejects.toMatchObject({ name: 'AssistantProblem', code: 'locked' });
    }
    expect(key).not.toHaveBeenCalled();
    expect(request).not.toHaveBeenCalled();
  });
});

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers });
const claude = (text: string, over: object = {}) => ({ type: 'message', role: 'assistant', stop_reason: 'end_turn', content: [{ type: 'thinking', thinking: '', signature: 'abc' }, { type: 'server_tool_use', id: 's1', name: 'web_search', input: {} }, { type: 'text', text }], ...over });
const chatgpt = (text: string, over: object = {}) => ({ status: 'completed', error: null, incomplete_details: null, output: [{ type: 'web_search_call', status: 'completed' }, { type: 'message', role: 'assistant', content: [{ type: 'output_text', text }] }], ...over });

async function ask(provider: Provider, answers: (Response | Error)[], options: { signal?: AbortSignal; timeoutMs?: number } = {}) {
  const calls: { url: string; headers: Headers; body: Record<string, unknown> }[] = [];
  const request = (async (url: string, init: RequestInit) => {
    calls.push({ url, headers: new Headers(init.headers), body: JSON.parse(init.body as string) as Record<string, unknown> });
    const next = answers.shift();
    if (!next) return new Promise<Response>(() => undefined);
    if (next instanceof Error) throw next;
    return next;
  }) as typeof fetch;
  const result = askAssistant(provider, 'Find the facts', { key: () => SECRET, request, records: open, ...options });
  const settled = await result.then((text) => ({ text, problem: null }), (problem: unknown) => ({ text: null, problem: problem as AssistantProblem }));
  return { ...settled, calls };
}

describe('Claude, behind a stand-in record', () => {
  test('request and answer', async () => {
    const r = await ask('anthropic', [json(claude('the answer'))]);
    expect(r.text).toBe('the answer');
    expect(r.calls).toHaveLength(1);
    const { url, headers, body } = r.calls[0]!;
    expect(url).toBe('https://api.anthropic.com/v1/messages');
    expect(headers.get('x-api-key')).toBe(SECRET);
    expect(headers.get('anthropic-version')).toBe('2026-10-21');
    expect(headers.get('anthropic-beta')).toBe('server-side-fallback-2026-07-01');
    expect(body).toMatchObject({ model: 'claude-opus-5-5', fallbacks: 'default', output_config: { effort: 'medium' }, messages: [{ role: 'user', content: 'Find the facts' }] });
    expect(body.max_tokens).toBeGreaterThan(1000);
    expect(body.tools).toEqual([{ type: 'web_search_20260318', name: 'web_search', max_uses: 5 }]);
    for (const gone of ['temperature', 'top_p', 'top_k', 'thinking', 'tool_choice']) expect(body).not.toHaveProperty(gone);
  });
  test('a paused turn goes on with the same content and tools, but not forever', async () => {
    const paused = claude('part ', { stop_reason: 'pause_turn' });
    const r = await ask('anthropic', [json(paused), json(claude('done'))]);
    expect(r.text).toBe('part done');
    expect(r.calls[1]!.body.messages).toEqual([{ role: 'user', content: 'Find the facts' }, { role: 'assistant', content: paused.content }]);
    expect(r.calls[1]!.body.tools).toEqual(r.calls[0]!.body.tools);
    const endless = await ask('anthropic', Array.from({ length: 9 }, () => json(paused)));
    expect(endless.problem).toMatchObject({ code: 'incomplete' });
    expect(endless.calls.length).toBeLessThanOrEqual(4);
  });
  test.each([
    [claude('', { stop_reason: 'refusal', content: [], stop_details: { category: 'cyber' } }), 'refused'],
    [claude('half', { stop_reason: 'max_tokens' }), 'incomplete'],
    [claude('half', { stop_reason: 'model_context_window_exceeded' }), 'incomplete'],
    [claude('', { content: [] }), 'failed'], [{ nonsense: true }, 'failed'], [null, 'failed'],
  ])('an answer that is no answer: %#', async (body, code) => expect((await ask('anthropic', [json(body)])).problem).toMatchObject({ code }));
  const error = (type: string, message = 'x', details?: object) => ({ type: 'error', error: { type, message, ...(details ? { details } : {}) } });
  test.each([
    [401, error('authentication_error'), {}, 'key'], [403, error('permission_error'), {}, 'key'], [402, error('billing_error'), {}, 'quota'],
    [400, error('invalid_request_error', 'Your credit balance is too low to access the API.'), {}, 'quota'],
    [400, error('invalid_request_error', 'You have reached your specified API usage limits.'), {}, 'quota'],
    [400, error('invalid_request_error', 'You have reached your specified workspace API usage limits.'), {}, 'quota'],
    [400, error('invalid_request_error', 'messages: required'), {}, 'failed'],
    [429, error('rate_limit_error', 'x', { error_code: 'enforced_spend_limit_reached' }), { 'retry-after': '30' }, 'quota'],
    [429, error('rate_limit_error'), { 'retry-after': '30' }, 'rate_limited'],
    [429, error('rate_limit_error'), {}, 'quota'],
    [504, error('timeout_error'), {}, 'timeout'], [529, error('overloaded_error'), {}, 'overloaded'], [503, error('overloaded_error'), {}, 'overloaded'], [500, error('api_error'), {}, 'failed'],
  ] as const)('status %i %j', async (status, body, headers, code) => {
    const { problem } = await ask('anthropic', [json(body, status, headers)]);
    expect(problem).toMatchObject({ code });
    if (code === 'rate_limited') expect(problem!.retryAfter).toBe(30);
  });
});

describe('ChatGPT, behind a stand-in record', () => {
  test('request and answer', async () => {
    const r = await ask('openai', [json(chatgpt('the answer'))]);
    expect(r.text).toBe('the answer');
    const { url, headers, body } = r.calls[0]!;
    expect(url).toBe('https://api.openai.com/v1/responses');
    expect(headers.get('authorization')).toBe(`Bearer ${SECRET}`);
    // Answers are kept for at least 30 days unless `store` is false.
    expect(body).toMatchObject({ model: 'gpt-6.3-astra', input: 'Find the facts', tools: [{ type: 'web_search' }], store: false });
    expect(body.max_output_tokens).toBeGreaterThan(1000);
    expect(body.max_tool_calls).toBe(5);
  });
  test.each([
    [chatgpt('', { output: [{ type: 'message', content: [{ type: 'refusal', refusal: 'no' }] }] }), 'refused'],
    [chatgpt('half', { status: 'incomplete', incomplete_details: { reason: 'max_output_tokens' } }), 'incomplete'],
    [chatgpt('', { status: 'incomplete', incomplete_details: { reason: 'content_filter' } }), 'refused'],
    [chatgpt('', { status: 'failed', error: { code: 'server_error', message: 'x' } }), 'failed'],
    [chatgpt('', { output: [] }), 'failed'], [{}, 'failed'], [[], 'failed'],
  ])('an answer that is no answer: %#', async (body, code) => expect((await ask('openai', [json(body)])).problem).toMatchObject({ code }));
  const error = (code: string | null, type = 'x') => ({ error: { message: 'x', type, param: null, code } });
  test.each([
    [401, error('invalid_api_key'), {}, 'key'], [403, error(null), {}, 'key'], [429, error(null, 'insufficient_quota'), {}, 'quota'],
    [429, error('credit_balance_exhausted'), {}, 'quota'], [429, error('organization_spend_limit_exceeded'), {}, 'quota'], [429, error('project_spend_limit_exceeded'), {}, 'quota'], [429, error('api_key_spend_limit_exceeded'), {}, 'quota'], [429, error('organization_usage_limit_exceeded'), {}, 'quota'],
    [429, error('rate_limit_exceeded'), { 'retry-after': '12' }, 'rate_limited'], [429, error('slow_down'), {}, 'rate_limited'], [503, error('server_is_overloaded'), {}, 'overloaded'], [500, error('server_error'), {}, 'failed'], [400, error('invalid_request'), {}, 'failed'],
  ] as const)('status %i %j', async (status, body, headers, code) => {
    const { problem } = await ask('openai', [json(body, status, headers)]);
    expect(problem).toMatchObject({ code });
    if (status === 429 && 'retry-after' in headers) expect(problem!.retryAfter).toBe(12);
  });
});

describe('both', () => {
  test.each(PROVIDERS)('%s: a slow answer, a cancelled one, and no network are told apart', async (provider) => {
    expect((await ask(provider, [], { timeoutMs: 20 })).problem).toMatchObject({ code: 'timeout' });
    const stop = new AbortController();
    setTimeout(() => stop.abort(), 10);
    expect((await ask(provider, [], { signal: stop.signal })).problem).toMatchObject({ code: 'cancelled' });
    const before = await ask(provider, [json({})], { signal: AbortSignal.abort() });
    expect(before.problem).toMatchObject({ code: 'cancelled' });
    expect(before.calls).toEqual([]);
    expect((await ask(provider, [new TypeError(`fetch failed ${SECRET}`)])).problem).toMatchObject({ code: 'network' });
  });
  test.each(PROVIDERS)('%s: a problem never shows the key or what the service wrote', async (provider) => {
    const loud = { error: { type: 'x', code: 'x', message: `bad key ${SECRET} planted-detail` } };
    for (const answer of [json(loud, 401), json(loud, 500), new Response('<html>planted-detail</html>', { status: 502 }), new Response('planted-detail'), new Error(`${SECRET} planted-detail`)]) {
      const { problem } = await ask(provider, [answer]);
      expect(problem).toBeInstanceOf(AssistantProblem);
      expect(`${problem!.message} ${JSON.stringify(problem)} ${String(problem!.cause ?? '')}`).not.toMatch(/stand-in-key|planted/);
    }
  });
});
