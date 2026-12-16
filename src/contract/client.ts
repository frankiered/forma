import type { EndpointName, ErrorBody, Input, Output } from './v1';

export class ApiError extends Error {
  constructor(readonly status: number, readonly code: ErrorBody['error']['code'], message: string, readonly retryAfter?: number, readonly current?: unknown) {
    super(message);
    this.name = 'ApiError';
  }
}
export type Params<N extends EndpointName> = N extends `${string}:id${string}` ? { id: string } : { id?: undefined };
export interface CallOptions { signal?: AbortSignal; key?: string; form?: FormData }

/** Typed calls to the API. The website passes `fetch`; tests pass their own. */
export function createClient(base = '/api/v1', request: typeof fetch = (...a) => fetch(...a)) {
  return async function call<N extends EndpointName>(name: N, input: Input<N>, params: Params<N>, options: CallOptions = {}): Promise<Output<N>> {
    const [method, path] = name.split(' ') as [string, string];
    const query = method === 'GET' || method === 'DELETE';
    const q = query ? new URLSearchParams(Object.entries(input as Record<string, unknown>).filter(([, v]) => v !== undefined).map(([k, v]) => [k, String(v)])).toString() : '';
    let r: Response;
    try {
      r = await request(`${base}${path.replace(':id', encodeURIComponent(params.id ?? ''))}${q ? `?${q}` : ''}`, {
        method, signal: options.signal, credentials: 'same-origin', cache: 'no-store',
        headers: { ...(query || options.form ? {} : { 'content-type': 'application/json' }), ...(options.key ? { 'idempotency-key': options.key } : {}) },
        ...(query ? {} : { body: options.form ?? JSON.stringify(input) }),
      });
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') throw error;
      throw new ApiError(0, 'offline', 'You are offline, or Forma cannot be reached.');
    }
    const body = (await r.json().catch(() => null)) as (Output<N> & Partial<ErrorBody>) | null;
    if (!r.ok || !body) throw new ApiError(r.status, body?.error?.code ?? 'failed', body?.error?.message ?? 'Something went wrong. Try again.', body?.error?.retryAfter, body?.error?.current);
    return body;
  };
}
