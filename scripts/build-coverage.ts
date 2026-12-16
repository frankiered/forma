// Writes RETAILER-COVERAGE.md. With --check it only fails when a store claims something no saved check supports.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { STORE_MANIFESTS } from '@/retailers';
import { coverageReport, disputes, type CloudRead, type EvidenceCheck } from '@/retailers/coverage';

const stores = STORE_MANIFESTS.map((manifest) => {
  const file = `src/retailers/stores/${manifest.id}/evidence.json`;
  return { manifest, checks: existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as { checks: EvidenceCheck[] }).checks : [] };
});
const wrong = stores.flatMap((s) => disputes(s.manifest, s.checks));
if (!process.argv.includes('--check')) writeFileSync('RETAILER-COVERAGE.md', coverageReport(stores, new Date().toISOString().slice(0, 10), JSON.parse(readFileSync('src/retailers/cloud-reads.json', 'utf8')) as CloudRead[]));
console.log(`${stores.length} stores, ${stores.filter((s) => s.checks.some((c) => c.ok)).length} with a good live check`);
if (wrong.length) { console.error(wrong.join('\n')); process.exitCode = 1; }
