// Bundles the edge function, every store adapter and cheerio into one file that the Supabase CLI can deploy without Docker.
// node scripts/edge/build.mjs
import { mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const from = path.join(root, 'supabase/functions/retrieve');

/** Writes a project folder of its own, so the CLI finds one function, its settings, and nothing else to upload. */
export async function bundle(out = path.join(from, 'dist')) {
  const project = path.join(out, 'supabase');
  const outfile = path.join(project, 'functions/retrieve/index.ts');
  rmSync(project, { recursive: true, force: true });
  mkdirSync(path.dirname(outfile), { recursive: true });
  const r = await build({
    entryPoints: [path.join(from, 'index.ts')], outfile, bundle: true, format: 'esm', platform: 'neutral', target: 'es2022', charset: 'utf8', legalComments: 'none', minifySyntax: true, minifyWhitespace: true,
    // The browser build of cheerio has no Node modules in it.
    conditions: ['browser'], mainFields: ['browser', 'module', 'main'], alias: { '@': path.join(root, 'src') }, tsconfigRaw: '{}', banner: { js: '// @ts-nocheck Built by scripts/edge/build.mjs. Do not edit.' }, metafile: true, logLevel: 'error',
  });
  const outside = Object.values(r.metafile.outputs).flatMap((o) => o.imports).filter((i) => i.external);
  if (outside.length) throw new Error(`The bundle still imports ${outside.map((i) => i.path).join(', ')}`);
  writeFileSync(path.join(project, 'config.toml'), '# Built by scripts/edge/build.mjs. The function checks its own secret, so Supabase must not ask for a sign-in.\n[functions.retrieve]\nverify_jwt = false\n');
  return outfile;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const file = await bundle();
  console.log(`${path.relative(root, file)} ${Math.round(statSync(file).size / 1024)} KB`);
}
