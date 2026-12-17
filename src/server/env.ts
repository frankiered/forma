import { z } from 'zod';
import { isLocal } from './db/pool';

const address = z.url({ protocol: /^https?$/ }).transform((s) => s.replace(/\/+$/, ''));
const schema = z.object({
  SUPABASE_URL: address,
  SUPABASE_PUBLISHABLE_KEY: z.string().min(20),
  /** For deleting an account, and nothing else. It is never used to answer a person's request for data. */
  SUPABASE_SECRET_KEY: z.string().min(20),
  DATABASE_URL: z.string().regex(/^postgres(ql)?:\/\/.+@.+/, 'This is not a Postgres address'),
  DATABASE_CA: z.string().default('').transform((s) => s.replaceAll('\\n', '\n').trim()),
  FORMA_RETRIEVE_SECRET: z.string().min(32),
  FORMA_SITE_URL: address,
  /** Sent by Vercel with the daily call that renews the stores' lists. Without it nobody can start that round. */
  CRON_SECRET: z.string().min(32).optional(),
  /** Only for a project that still signs its tokens with a shared secret. */
  SUPABASE_JWT_SECRET: z.string().min(32).optional(),
}).refine((e) => !!e.DATABASE_CA || isLocal(e.DATABASE_URL), { path: ['DATABASE_CA'], message: 'Needed to check the certificate of a database on another computer', when: () => true });
export type Env = z.output<typeof schema>;

/** Names what is wrong and never repeats a value, because these values are secrets. */
export function readEnv(source: Record<string, string | undefined>): Env {
  // An empty setting is a missing one.
  const r = schema.safeParse(Object.fromEntries(Object.entries(source).filter(([, v]) => v !== '')));
  if (r.success) return r.data;
  throw new Error(`The server settings are not complete. ${r.error.issues.map((i) => `${i.path.join('.')}: ${i.code === 'custom' ? i.message : 'missing or not valid'}`).join('. ')}.`);
}

let known: Env | undefined;
export const env = (): Env => (known ??= readEnv(process.env));
