import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';

const read = (file: string) => readFileSync(file, 'utf8');
const lines = read('.dockerignore').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
/** Docker's own rule: the last line that matches a path, or a folder above it, decides. */
function sent(file: string): boolean {
  let out = true;
  for (const l of lines) {
    const keep = l.startsWith('!');
    const source = (keep ? l.slice(1) : l).replace(/[.+^$()|[\]{}]/g, '\\$&').replace(/\*\*\//g, '\u0001').replace(/\*/g, '[^/]*').replace(/\u0001/g, '(.*/)?');
    if (new RegExp(`^${source}(/.*)?$`).test(file)) out = keep;
  }
  return out;
}

describe('what goes into the image', () => {
  test.each(['proxies.txt', 'worker/proxies.txt', 'worker/forma_worker/proxies.txt', '.env', '.env.local', 'src/.env.production', 'Claude-Code-plan.md', 'src/Claude-Code-notes.md', 'data/frankiefit.sqlite', 'src/data/x.json', 'private/seed.json', 'src/private/seed.json',
    'worker/.cache/www.shop.com/a.json', 'worker/.queue/requests.jsonl', 'worker/tests/test_main.py', 'reference/phase1/server/db.ts', 'supabase/config.toml', 'supabase/functions/retrieve/dist/supabase/config.toml', 'docs/API.md', '.git/config', 'node_modules/x/index.js'])('%s stays out', (file) => expect(sent(file)).toBe(false));
  test.each(['package.json', 'package-lock.json', 'src/retailers/index.ts', 'src/retailers/stores/zara/manifest.json', 'scripts/edge/parse-cli.ts', 'supabase/functions/retrieve/read.ts', 'worker/requirements.txt', 'worker/forma_worker/serve.py'])('%s goes in', (file) => expect(sent(file)).toBe(true));
  test('it does not run as root, and has a health check', () => {
    const docker = read('Dockerfile');
    expect(docker.lastIndexOf('USER worker')).toBeGreaterThan(docker.lastIndexOf('RUN '));
    expect(docker).toContain('HEALTHCHECK');
    expect(docker).not.toMatch(/FORMA_WORKER_KEY|FORMA_PROXIES_FILE/);
  });
});

describe('the workflow', () => {
  const flow = read('.github/workflows/web.yml');
  test('may only read, uses no secrets, and stops in time', () => {
    expect(flow).toMatch(/^permissions:\n {2}contents: read\n/m);
    expect(flow.match(/permissions:/g)).toHaveLength(1);
    expect(flow).not.toMatch(/secrets\.|pull_request_target|deploy /);
    expect(flow.match(/timeout-minutes: 6/g)).toHaveLength(flow.match(/runs-on:/g)!.length);
    expect(flow).not.toMatch(/macos|windows/);
  });
});
