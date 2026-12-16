export type ProblemCode = 'unsafe_url' | 'offline' | 'blocked' | 'robots' | 'not_found' | 'too_large' | 'timeout' | 'bad_type' | 'bad_redirect' | 'rate_limited' | 'bad_status' | 'network';
export class FetchProblem extends Error {
  constructor(readonly code: ProblemCode, message: string) {
    super(message);
    this.name = 'FetchProblem';
  }
}

export interface FetchResult { url: string; status: number; contentType: string; text: string; bytes: Uint8Array; fetchedAt: string }
export interface GetOptions {
  headers?: Record<string, string>;
  /** Accepted content types. Defaults to readable pages and data. */
  types?: RegExp;
  maxBytes?: number;
  /** API endpoints that you hold a key for are not crawled, so robots rules do not apply. */
  api?: boolean;
  fresh?: boolean;
}
export interface Net { get(url: string, options?: GetOptions): Promise<FetchResult> }
