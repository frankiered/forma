/**
 * Stores the website's settings on Vercel, from the owner's settings file. Values travel through standard input and are never shown.
 *
 *   npx tsx scripts/set-site-settings.mts <settings file> <path to the Vercel program>
 *
 * The folder has to be linked to the project first (`vercel link`). A changed setting counts after the next deployment.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { readEnv } from '../src/server/env';

const [file, vercel] = process.argv.slice(2);
if (!file || !vercel) throw new Error('Name the settings file and the Vercel program.');
const open = new Set(['SUPABASE_URL', 'SUPABASE_PUBLISHABLE_KEY', 'DATABASE_CA', 'FORMA_SITE_URL']);
const settings = Object.fromEntries([...readFileSync(file, 'utf8').matchAll(/^([A-Z_]+)="(.*)"$/gm)].map((m) => [m[1]!, m[2]!]));
// Refuses an incomplete set before anything is sent.
readEnv(settings);
let failed = 0;
for (const [name, value] of Object.entries(settings)) {
  const r = spawnSync(process.execPath, [vercel, 'env', 'add', name, '--environment', 'production', '--force', '--yes', open.has(name) ? '--no-sensitive' : '--sensitive'], { input: value, encoding: 'utf8' });
  if (r.status !== 0) failed++;
  console.log(`${r.status === 0 ? 'ok  ' : 'FAIL'}  ${name}${open.has(name) ? '' : ' (secret)'}`);
}
process.exit(failed ? 1 : 0);
