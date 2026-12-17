import { CATEGORIES, type CategoryId } from '@/domain/categories';
import { CAPABILITIES, type Capability, type CapabilityStatus, type StoreManifest } from './contract';

/** One live check, as `npm run check:store` saved it. */
export interface EvidenceCheck {
  url: string; at: string; method: string; ok: boolean; code?: string; message?: string; title?: string; composition?: string; sizes?: string[]; prices?: (number | null)[]; stockKnown?: boolean;
  measurements?: string[]; bodyChartSizes?: string[]; notes?: string[]; discovered?: string[]; listed?: Record<string, number>;
}
/** One page that the deployed service read by itself, as `scripts/check-live-retrieve.mts` saved it. A shop may answer a data center differently. */
export interface CloudRead { store: string; url: string; at: string; status?: string; code?: string; seconds: number; title?: string; composition?: string; sizes?: number; priced?: boolean; stock?: boolean; measurements?: number }
export interface StoreEvidence { manifest: StoreManifest; checks: EvidenceCheck[] }

const SHOWN: Record<Capability, (c: EvidenceCheck) => boolean> = {
  discovery: (c) => !!c.discovered?.length || Object.values(c.listed ?? {}).some((n) => n > 0),
  import: (c) => !!c.title,
  sizes: (c) => !!c.sizes?.length,
  availability: (c) => c.stockKnown === true,
  measurements: (c) => !!c.measurements?.length,
};
const WORDS: Record<Capability, string> = { discovery: 'Find products', import: 'Read a product', sizes: 'Sizes and colors', availability: 'Stock', measurements: 'Garment measurements' };
const STATUSES: CapabilityStatus[] = ['verified', 'partial', 'blocked', 'unavailable', 'untested'];

/** Claims of "verified" that no saved check on a real page supports. */
export const disputes = (manifest: StoreManifest, checks: EvidenceCheck[]): string[] =>
  CAPABILITIES.filter((c) => manifest.capabilities[c].status === 'verified' && !checks.some((k) => k.ok && SHOWN[c](k))).map((c) => `${manifest.id} says ${c} is verified, but no check shows it`);

const cell = (text: string) => text.replace(/\s+/g, ' ').replace(/\|/g, '\\|').trim();
const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
function recovered(c: EvidenceCheck): string {
  if (c.listed && c.ok) return `lists with ${Object.entries(c.listed).map(([garment, n]) => `${n} ${CATEGORIES[garment as CategoryId]?.label.toLowerCase() ?? garment}`).join(', ')}`;
  if (c.discovered) return c.ok ? `${count(c.discovered.length, 'product link')}` : `refused (${c.code ?? 'failed'})`;
  if (!c.ok) return `refused (${c.code ?? 'failed'})`;
  const parts = [c.title && 'title', c.composition && 'fabric', c.sizes?.length && count(c.sizes.length, 'size'), c.prices?.some((p) => p !== null) && 'price', c.stockKnown && 'stock', c.measurements?.length && count(c.measurements.length, 'measurement'), c.bodyChartSizes?.length && 'body chart'];
  return parts.filter(Boolean).join(', ') || 'nothing useful';
}

function readOnline(c: CloudRead): string {
  const parts = c.status === 'done' && c.title ? ['title', c.composition && 'fabric', c.sizes && count(c.sizes, 'size'), c.priced && 'price', c.stock && 'stock', c.measurements && count(c.measurements, 'measurement'), `in ${c.seconds} s`] : [`nothing (${c.code ?? c.status ?? 'no answer'})`];
  return `- Online service, ${c.at.slice(0, 10)}: ${parts.filter(Boolean).join(', ')}`;
}

export function coverageReport(stores: StoreEvidence[], today: string, cloud: CloudRead[] = []): string {
  const total = (c: Capability, s: CapabilityStatus) => stores.filter((x) => x.manifest.capabilities[c].status === s).length;
  const rows = [...stores].sort((a, b) => a.manifest.name.localeCompare(b.manifest.name, 'en'));
  return `# Store coverage

Generated on ${today} by \`npm run coverage\` from each store's record and saved live checks. Counts are out of ${stores.length}.

- **Verified:** a real page gave the right answer on the date shown.
- **Partial:** works with the gap that is named.
- **Blocked:** the store refuses automated reading. Forma does not work around that. The page you have open can still be sent to it.
- **Unavailable:** the store does not publish it.
- **Untested:** never seen on a real page, whatever the tests with invented pages say.

| | Verified | Partial | Blocked | Unavailable | Untested |
|---|---|---|---|---|---|
${CAPABILITIES.map((c) => `| ${WORDS[c]} | ${STATUSES.map((s) => total(c, s)).join(' | ')} |`).join('\n')}

${cloud.length ? `The online service itself read a product page at ${cloud.filter((c) => c.status === 'done').length} of the ${cloud.length} stores where it was tried. The other checks were made from a computer at home.
` : ''}
## By store

| Store | ${CAPABILITIES.map((c) => WORDS[c]).join(' | ')} |
|---|${CAPABILITIES.map(() => '---|').join('')}
${rows.map(({ manifest: m }) => `| ${cell(m.name)} | ${CAPABILITIES.map((c) => m.capabilities[c].status).join(' | ')} |`).join('\n')}

## Gaps and evidence

${rows.map(({ manifest: m, checks }) => [
    `### ${cell(m.name)}`, '',
    ...CAPABILITIES.filter((c) => m.capabilities[c].note).map((c) => `- ${WORDS[c]}, ${m.capabilities[c].status}${m.capabilities[c].checkedAt ? ` ${m.capabilities[c].checkedAt!.slice(0, 10)}` : ''}: ${cell(m.capabilities[c].note)}`),
    ...m.notes.map((n) => `- ${cell(n)}`),
    ...checks.map((c) => `- Checked ${c.at.slice(0, 10)} by ${c.method === 'http' ? 'ordinary request' : c.method}: <${c.url}> gave ${recovered(c)}.`),
    ...cloud.filter((c) => c.store === m.id).map(readOnline),
    ...(checks.length ? [] : ['- No live check is saved.']),
  ].join('\n')).join('\n\n')}
`;
}
