import type { ErrorBody } from '@/contract/v1';

export type ProblemCode = ErrorBody['error']['code'];
export const STATUS: Record<ProblemCode, number> = {
  signed_out: 401, forbidden: 403, not_found: 404, invalid: 400, conflict: 409, too_large: 413, rate_limited: 429, offline: 503, unavailable: 503, failed: 500,
};

/** Something the person can be told. Anything else that goes wrong is hidden behind a general sentence. */
export class Problem extends Error {
  constructor(readonly code: ProblemCode, message: string, readonly more: { retryAfter?: number; current?: unknown } = {}) {
    super(message);
    this.name = 'Problem';
  }
}
export const gone = (what: string): Problem => new Problem('not_found', `That ${what} no longer exists.`);
export const signedOut = (): Problem => new Problem('signed_out', 'You are signed out. Sign in again.');
