/** The few parts of Supabase's Edge Runtime that this function uses. Enough to check types without Deno. */
declare const Deno: {
  env: { get(name: string): string | undefined };
  resolveDns(name: string, type: 'A' | 'AAAA'): Promise<string[]>;
  serve(handler: (request: Request) => Response | Promise<Response>): unknown;
};
/** Keeps the function alive after it has answered. */
declare const EdgeRuntime: { waitUntil(work: Promise<unknown>): void } | undefined;
