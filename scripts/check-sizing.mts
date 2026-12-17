/** Checks the size charts in `src/sizing/charts`. `npx tsx scripts/check-sizing.mts [file ...]` */
import { readFileSync, readdirSync } from 'node:fs';
import { parseChartFile } from '../src/sizing/charts.schema';

const all = process.argv.slice(2).length ? process.argv.slice(2) : readdirSync('src/sizing/charts').filter((f) => f.endsWith('.json')).map((f) => `src/sizing/charts/${f}`);
let bad = 0;
for (const file of all) {
  try {
    const charts = parseChartFile(JSON.parse(readFileSync(file, 'utf8')));
    console.log(`ok    ${file}: ${charts.length} charts, ${charts.map((c) => `${c.of} ${c.garments.join('+')}${c.fit ? ` (${c.fit.join(', ')})` : ''} ${c.sizes.length} sizes`).join('; ')}`);
  } catch (e) {
    bad++;
    const issues = (e as { issues?: { path: (string | number)[]; message: string }[] }).issues;
    console.log(`FAIL  ${file}: ${issues ? issues.slice(0, 12).map((i) => `${i.path.join('.')} ${i.message}`).join('\n        ') : String(e)}`);
  }
}
process.exitCode = bad ? 1 : 0;
