// Writes the machine-readable contract that the iPhone app is built from, and the readable list in docs/API.md.
import { mkdirSync, writeFileSync } from 'node:fs';
import { z } from 'zod';
import { ENDPOINTS, errorBody } from '@/contract/v1';

const json = (s: z.ZodType, io: 'input' | 'output') => z.toJSONSchema(s, { io, unrepresentable: 'any', target: 'draft-2020-12' });
const all = Object.entries(ENDPOINTS).map(([name, e]) => ({ name, about: e.about, public: 'public' in e, input: json(e.input, 'input'), output: json(e.output, 'output') }));
mkdirSync('contract', { recursive: true });
writeFileSync('contract/forma-v1.json', `${JSON.stringify({ base: '/api/v1', error: json(errorBody, 'output'), endpoints: all }, null, 1)}\n`);
writeFileSync('docs/API.md', `# API, version 1

Generated from \`src/contract/v1.ts\` by \`npm run contract\`. Base path \`/api/v1\`.

- The website signs in with an http-only cookie. The iPhone app sends \`Authorization: Bearer\`.
- Changes carry the \`version\` they saw. 409 means someone changed it first, and \`error.current\` holds the newer record.
- A POST may carry \`Idempotency-Key\`. Sending it again returns the first answer.
- Errors look like \`{ "error": { "code", "message" } }\`, and the message can be shown to a person.

| Call | Needs sign-in | What it does |
|---|---|---|
${all.map((e) => `| \`${e.name}\` | ${e.public ? 'No' : 'Yes'} | ${e.about || ' '} |`).join('\n')}
`);
console.log(`${all.length} calls`);
