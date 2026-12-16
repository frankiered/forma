import { z } from 'zod';
import type { Provider } from './handoff';

export type ProblemCode = 'locked' | 'key' | 'quota' | 'refused' | 'rate_limited' | 'overloaded' | 'timeout' | 'cancelled' | 'incomplete' | 'network' | 'failed';
type Body = Record<string, unknown>;
/** `next` is the body of a follow-up request when the service paused in the middle. */
export type Reading = { text: string; next?: Body } | { problem: ProblemCode };
export interface Service {
  name: string; url: string;
  headers(key: string): Record<string, string>;
  body(prompt: string): Body;
  read(answer: unknown, sent: Body): Reading;
  problem(status: number, answer: unknown, retryAfter: number | undefined): ProblemCode;
}
const MAX_SEARCHES = 5;
const MAX_TOKENS = 16_000;

const claudeAnswer = z.object({ stop_reason: z.string().nullable(), content: z.array(z.looseObject({ type: z.string(), text: z.string().optional() })) });
const claudeError = z.object({ error: z.object({ type: z.string(), message: z.string().catch(''), details: z.object({ error_code: z.string().optional() }).nullish().catch(null) }) });
const NO_CREDIT = /credit balance is too low|reached your specified (workspace )?API usage limits/i;

/** Messages API, https://platform.claude.com/docs/en/api/errors and the tool and fallback pages (read 2026-12-16). */
const anthropic: Service = {
  name: 'Claude', url: 'https://api.anthropic.com/v1/messages',
  headers: (key) => ({ 'x-api-key': key, 'anthropic-version': '2026-10-21', 'anthropic-beta': 'server-side-fallback-2026-07-01', 'content-type': 'application/json' }),
  body: (prompt) => ({
    model: 'claude-opus-5-5', max_tokens: MAX_TOKENS, output_config: { effort: 'medium' }, fallbacks: 'default',
    tools: [{ type: 'web_search_20260318', name: 'web_search', max_uses: MAX_SEARCHES }], messages: [{ role: 'user', content: prompt }],
  }),
  read(answer, sent) {
    const r = claudeAnswer.safeParse(answer);
    if (!r.success) return { problem: 'failed' };
    const { stop_reason: stop } = r.data;
    if (stop === 'refusal') return { problem: 'refused' };
    if (stop === 'max_tokens' || stop === 'model_context_window_exceeded') return { problem: 'incomplete' };
    const text = r.data.content.filter((b) => b.type === 'text').map((b) => b.text ?? '').join('');
    // Content goes back exactly as it came, with its thinking blocks, or the service refuses it.
    if (stop === 'pause_turn') return { text, next: { ...sent, messages: [...(sent.messages as unknown[]), { role: 'assistant', content: (answer as { content: unknown }).content }] } };
    return { text };
  },
  problem(status, answer, retryAfter) {
    const error = claudeError.safeParse(answer).data?.error;
    if (status === 401 || status === 403) return 'key';
    if (status === 402 || (status === 400 && NO_CREDIT.test(error?.message ?? ''))) return 'quota';
    // A spending limit also answers 429. Waiting does not help then.
    if (status === 429) return error?.details?.error_code === 'enforced_spend_limit_reached' || retryAfter === undefined ? 'quota' : 'rate_limited';
    if (status === 504 || error?.type === 'timeout_error') return 'timeout';
    return status === 529 || error?.type === 'overloaded_error' ? 'overloaded' : 'failed';
  },
};

const gptAnswer = z.object({
  status: z.string(), incomplete_details: z.object({ reason: z.string() }).nullish(),
  output: z.array(z.looseObject({ type: z.string(), content: z.array(z.looseObject({ type: z.string(), text: z.string().optional() })).optional().catch([]) })),
});
const gptError = z.object({ error: z.object({ type: z.string().nullish(), code: z.string().nullish() }) });

/** Responses API, https://developers.openai.com/api/reference/resources/responses/methods/create (read 2026-12-16). */
const openai: Service = {
  name: 'ChatGPT', url: 'https://api.openai.com/v1/responses',
  headers: (key) => ({ authorization: `Bearer ${key}`, 'content-type': 'application/json' }),
  // Answers are kept for at least 30 days unless `store` is false.
  body: (prompt) => ({ model: 'gpt-6.3-astra', input: prompt, tools: [{ type: 'web_search' }], max_tool_calls: MAX_SEARCHES, max_output_tokens: MAX_TOKENS, store: false }),
  read(answer) {
    const r = gptAnswer.safeParse(answer);
    if (!r.success) return { problem: 'failed' };
    const parts = r.data.output.filter((o) => o.type === 'message').flatMap((o) => o.content ?? []);
    if (parts.some((p) => p.type === 'refusal') || r.data.incomplete_details?.reason === 'content_filter') return { problem: 'refused' };
    if (r.data.status !== 'completed') return { problem: r.data.status === 'incomplete' ? 'incomplete' : 'failed' };
    return { text: parts.filter((p) => p.type === 'output_text').map((p) => p.text ?? '').join('') };
  },
  problem(status, answer) {
    const error = gptError.safeParse(answer).data?.error;
    if (status === 401 || status === 403) return 'key';
    if (status === 429) return /insufficient_quota|credit_balance|spend_limit|usage_limit/.test(`${error?.type} ${error?.code}`) ? 'quota' : 'rate_limited';
    if (status === 504) return 'timeout';
    return status === 503 || error?.code === 'server_is_overloaded' ? 'overloaded' : 'failed';
  },
};

export const SERVICES: Record<Provider, Service> = { anthropic, openai };
