// Fails if anything personal or secret is in a file that could be committed, or in the website's public bundle.
// The private seed is read only to know what to look for. Nothing it holds is printed.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';

const FORBIDDEN = /(^|\/)(proxies\.txt|Claude-Code-[^/]*\.md|\.env(?!\.example$)[^/]*|seed\.json|supabase\.json|[^/]*\.(sqlite|db|pem|p8|p12|mobileprovision))$/i;
const SECRETS = [/\bsb_secret_[A-Za-z0-9_-]{10,}/, /\bsbp_[a-f0-9]{20,}/, /\beyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}/, /\bgh[pousr]_[A-Za-z0-9]{30,}/, /\bsk-(ant-)?[A-Za-z0-9_-]{24,}/, /-----BEGIN [A-Z ]*PRIVATE KEY-----/, /postgres(ql)?:\/\/[^\s:@]+:(?!\[?(password|secret|\$|<|YOUR))[^\s@]{8,}@/i];
const TEXT = /\.(ts|tsx|js|mjs|cjs|json|md|css|html|txt|sql|py|swift|plist|yml|yaml|toml|xcconfig|pbxproj|xcscheme|strings|svg|webmanifest)$|Dockerfile/i;

const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { encoding: 'utf8' }).split('\n').filter(Boolean);
const walk = (dir) => (existsSync(dir) ? readdirSync(dir).flatMap((n) => (statSync(path.join(dir, n)).isDirectory() ? walk(path.join(dir, n)) : [path.join(dir, n)])) : []);
const bundle = walk('.next/static');
const problems = files.filter((f) => FORBIDDEN.test(f)).map((f) => `${f}: this file must never be committed`);

// Runs of personal numbers and distinctive phrases, taken from the private seed when this computer has it.
const seedFile = process.env.FORMA_PRIVATE_SEED ?? '../private/seed.json';
const phrases = [];
const runs = [];
if (existsSync(seedFile)) {
  const seed = JSON.parse(readFileSync(seedFile, 'utf8'));
  const numbers = (v) => (typeof v === 'number' ? [v] : v && typeof v === 'object' ? Object.values(v).flatMap(numbers) : []);
  const groups = [seed.body?.values, seed.body?.pairs, seed.body?.context, ...(seed.garments ?? []).map((g) => g.measurements), seed.calibration?.bands?.low, seed.calibration?.bands?.medium];
  for (const g of groups) {
    const list = numbers(g);
    for (let i = 0; i + 4 <= list.length; i++) runs.push(list.slice(i, i + 4));
  }
  for (const g of seed.garments ?? []) for (const t of [g.name, g.reference, g.notes]) if (typeof t === 'string' && t.length > 14) phrases.push(t.toLowerCase());
  for (const t of [seed.body?.notes, seed.profile?.styleGoal]) if (typeof t === 'string' && t.length > 20) phrases.push(t.toLowerCase());
}
const owner = (process.env.FORMA_OWNER_EMAIL ?? '').toLowerCase();

for (const file of [...files, ...bundle]) {
  if (!TEXT.test(file) || !existsSync(file) || statSync(file).size > 8_000_000) continue;
  const content = readFileSync(file, 'utf8');
  const lower = content.toLowerCase();
  if (SECRETS.some((re) => re.test(content))) problems.push(`${file}: looks like it holds a secret`);
  if (phrases.some((p) => lower.includes(p))) problems.push(`${file}: holds a private phrase`);
  if (owner && lower.includes(owner)) problems.push(`${file}: holds the owner's address`);
  if (runs.length) {
    const found = (content.match(/\d+(?:\.\d+)?/g) ?? []).map(Number);
    const places = new Map();
    found.forEach((n, i) => (places.has(n) ? places.get(n).push(i) : places.set(n, [i])));
    if (runs.some((r) => (places.get(r[0]) ?? []).some((i) => r.every((n, k) => found[i + k] === n)))) problems.push(`${file}: holds a run of private numbers`);
  }
}
console.log(`Checked ${files.length} source files and ${bundle.length} bundle files against ${phrases.length} phrases and ${runs.length} number runs.`);
if (problems.length) {
  console.error([...new Set(problems)].join('\n'));
  process.exit(1);
}
console.log('Nothing private found.');
