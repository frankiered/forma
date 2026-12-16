import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

// Written once for each build. The new name makes browsers drop the files of the build before.
export const dynamic = 'force-static';
const BUILD = process.env.NODE_ENV === 'production' ? Date.now().toString(36) : 'dev';

export async function GET() {
  const code = await readFile(join(process.cwd(), 'src/components/shell/worker.js'), 'utf8');
  return new Response(code.replace('__BUILD__', BUILD), { headers: { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-cache' } });
}
