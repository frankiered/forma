import { describe, expect, test } from 'vitest';
import { handoffPreview } from '@/contract/v1';
import { acceptClaims, readAnswer, type AnswerProduct } from '@/server/ai/answer';
import * as answer from '@/server/ai/answer';
import * as gate from '@/server/ai/gate';
import * as request from '@/server/ai/handoff';
import type { AiPort } from '@/server/services/ports';

const ID = '6f0f5a4c-5d8e-4b53-9d0a-0d8f0e1a2b3c';
const tee: AnswerProduct = { id: ID, url: 'https://shop.example/products/plain-tee', title: 'Plain Tee', brand: 'Example Goods', category: 'tshirt', styleCode: 'EG-1042', composition: '', hemType: 'unknown', colours: ['Navy'], sizes: ['S', 'M', 'M Short', 'XL', '48'], measurements: [] };
const typed: AnswerProduct = { ...tee, id: '7f0f5a4c-5d8e-4b53-9d0a-0d8f0e1a2b3c', url: null, title: 'Typed in' };
const jeans: AnswerProduct = { ...tee, id: '8f0f5a4c-5d8e-4b53-9d0a-0d8f0e1a2b3c', url: 'https://shop.example/products/jeans', category: 'jeans', sizes: ['32'] };

const chest = { productUrl: tee.url, field: 'chest', size: 'M', value: 52, unit: 'cm', currency: null, sourceUrl: 'https://shop.example/products/plain-tee', quote: 'M: chest 52 cm, length 70 cm' };
const wrap = (claims: unknown, over: object = {}) => JSON.stringify({ format: 'forma-research', version: 1, claims, suggestions: [], summary: '', ...over });
const read = (claims: unknown, products = [tee, typed, jeans]) => readAnswer(wrap(claims), products);
const one = (over: object, products?: AnswerProduct[]) => read([{ ...chest, ...over }], products).preview.items[0]!;

describe('finding the answer', () => {
  const body = wrap([chest]);
  test.each([
    ['alone', body], ['in a fence', `Here you go:\n\`\`\`json\n${body}\n\`\`\`\nAnything else?`], ['in prose', `I looked {carefully} at "it". ${body} Hope that helps {:`], ['pretty printed', JSON.stringify(JSON.parse(body), null, 2)],
    ['after another object', `{"note":"not this"} ${body}`], ['with braces in a quote', wrap([{ ...chest, quote: 'M: chest 52 cm } { "' }])], ['last one counts', `${wrap([{ ...chest, value: 60, quote: 'chest 60' }])}\nCorrection:\n${body}`],
  ])('%s', (_, text) => {
    const r = readAnswer(text, [tee]);
    expect(r.preview.kind).toBe('json');
    expect(r.claims).toMatchObject([{ productId: ID, field: 'chest', size: 'M', cm: 52 }]);
  });
  test('the preview fits the contract', () => {
    const { preview } = read([chest, { ...chest, value: 'x' }, 5]);
    expect(handoffPreview.omit({ handoffId: true }).parse(preview)).toEqual(preview);
    expect(new Set(preview.items.map((i) => i.key)).size).toBe(preview.items.length);
  });
  test('plain text becomes a note', () => {
    const r = readAnswer('The chest is 52 cm in M.\n\nSource: the shop.<script>x</script>', [tee]);
    expect(r).toEqual({ preview: { kind: 'text', items: [], suggestions: [], note: 'The chest is 52 cm in M.\n\nSource: the shop. x' }, claims: [] });
  });
  test('another version or format is only text', () => {
    for (const over of [{ version: 2 }, { version: '1' }, { format: 'other' }]) expect(readAnswer(wrap([chest], over), [tee])).toMatchObject({ preview: { kind: 'text' }, claims: [] });
  });
  test('a damaged answer says so', () => {
    const r = readAnswer(body.slice(0, -20), [tee]);
    expect(r.claims).toEqual([]);
    expect(r.preview.items).toMatchObject([{ status: 'rejected', why: expect.stringMatching(/cut off|damaged/i) }]);
  });
  test('the summary becomes the note', () => expect(readAnswer(wrap([], { summary: 'Runs long.' }), [tee]).preview).toMatchObject({ kind: 'json', note: 'Runs long.' }));
});

describe('measurements', () => {
  test('a sourced number can be added, as an unconfirmed number from a chat', () => {
    const r = read([chest]);
    expect(r.preview.items[0]).toMatchObject({ productId: ID, label: 'Chest, size M', value: '52 cm', status: 'can_add', why: expect.stringMatching(/does not change a score/i) });
    expect(r.claims[0]).toEqual({ key: r.preview.items[0]!.key, productId: ID, field: 'chest', size: 'M', value: '52 cm', cm: 52, originalValue: 52, originalUnit: 'cm', sourceUrl: chest.sourceUrl, quote: chest.quote });
    expect(answer.AI_MEASUREMENT).toEqual({ origin: 'ai', landmark: 'unknown', method: 'unstated', reliability: 'manual', inUse: false });
  });
  test('inches keep the number as printed', () => {
    expect(read([{ ...chest, value: 20.5, unit: 'in', quote: 'Chest (M) 20 1/2"' }]).claims[0]).toMatchObject({ cm: 52.07, originalValue: 20.5, originalUnit: 'in', value: '20.5 in' });
    expect(read([{ ...chest, value: '20½', unit: 'in', quote: 'Chest (M) 20½ in' }]).claims[0]).toMatchObject({ originalValue: 20.5 });
  });
  test('labels are understood, unknown ones are not guessed', () => {
    expect(one({ field: 'Pit to pit' })).toMatchObject({ label: 'Chest, size M', status: 'can_add' });
    expect(one({ field: 'sparkle' })).toMatchObject({ status: 'rejected' });
    expect(one({ productUrl: jeans.url, size: '32', field: 'inseam', value: 81, quote: 'Inseam 81 cm' })).toMatchObject({ label: 'Inseam, size 32', status: 'can_add' });
    expect(one({ field: 'inseam', value: 81, quote: 'Inseam 81 cm' }).status).toBe('rejected');
  });
  test.each([
    ['a size that is not sold', { size: 'XXL' }, /size/i], ['M Regular is not M', { size: 'M Regular' }, /size/i], ['no size', { size: null }, /size/i], ['no unit', { unit: null }, /cm or inches/i],
    ['a full circumference', { value: 104, quote: 'Chest 104 cm' }, /all the way around/i], ['called a circumference', { value: 60, quote: 'chest circumference 60 cm' }, /all the way around/i], ['inches called cm', { value: 20.5, quote: 'Chest 20.5' }, /inches/i],
    ['zero', { value: 0, quote: 'Chest 0 cm' }, /./], ['negative', { value: -52, quote: 'Chest -52 cm' }, /./], ['absurd', { value: 5200, quote: 'Chest 5200 cm' }, /believable/i], ['words', { value: 'about fifty', quote: 'about fifty' }, /./], ['a range', { value: '50-54', quote: 'Chest 50-54 cm' }, /./],
    ['a body chart', { quote: 'To fit chest 52 cm' }, /body/i], ['a body field', { field: 'body chest' }, /body/i], ['an unknown product', { productUrl: 'https://shop.example/products/other' }, /not in the request/i], ['a made-up unit', { unit: 'ells' }, /form/i],
  ])('rejected: %s', (_, over, why) => {
    const r = read([{ ...chest, ...over }]);
    expect(r.preview.items[0]).toMatchObject({ status: 'rejected', why: expect.stringMatching(why) });
    expect(r.claims).toEqual([]);
  });
  test('a circumference is never halved', () => expect(JSON.stringify(read([{ ...chest, value: 104, quote: 'Chest 104 cm' }]))).not.toContain('"52'));
  test('sizes are the shop’s own', () => {
    for (const [said, size] of [['m', 'M'], ['Medium', 'M'], ['M / Short', 'M Short'], ['x-large', 'XL'], ['48', '48']] as const) expect(read([{ ...chest, size: said }]).claims[0]?.size, said).toBe(size);
  });
  test('a product without known sizes cannot be checked', () => expect(one({}, [{ ...tee, sizes: [] }]).status).toBe('unverified'));
  test.each([
    ['none', ''], ['not an address', 'the shop'], ['local', 'http://localhost/x'], ['a script', 'javascript:alert(1)'], ['a data address', 'data:text/html,hi'], ['with a sign-in', 'https://a:b@shop.example/'], ['a private network', 'https://10.0.0.1/a'],
    ['a web search', 'https://www.google.com/search?q=tee'], ['a chat', 'https://chatgpt.com/c/1'], ['another chat', 'https://claude.ai/chat/1'],
  ])('unverified without a public source: %s', (_, sourceUrl) => {
    const r = read([{ ...chest, sourceUrl }]);
    expect(r.preview.items[0]).toMatchObject({ status: 'unverified' });
    expect(r.preview.items[0]!.sourceUrl).not.toMatch(/javascript|data:|localhost|a:b|10\.0/);
    expect(r.claims).toEqual([]);
  });
  test('unverified when the quote does not show the number', () => {
    for (const quote of ['', 'Roomy chest', 'Chest 152 cm', 'Chest 5.2 cm', 'Chest 52 1/2 in']) expect(one({ quote }), quote).toMatchObject({ status: 'unverified', why: expect.stringMatching(/quote/i) });
  });
  test('said twice counts once', () => {
    const r = read([chest, { ...chest, size: 'Medium' }]);
    expect(r.preview.items.map((i) => i.status)).toEqual(['can_add', 'rejected']);
    expect(r.claims).toHaveLength(1);
  });
  test('two different numbers: both are shown, neither is added', () => {
    const r = read([chest, { ...chest, value: 55, quote: 'Chest 55 cm', sourceUrl: 'https://other.example/tee' }]);
    expect(r.claims).toEqual([]);
    for (const i of r.preview.items) expect(i).toMatchObject({ status: 'unverified', why: expect.stringMatching(/52 cm.*55 cm/) });
  });
  test('a hostile number without a source cannot knock out a sourced one', () => expect(read([chest, { ...chest, value: 55, quote: '', sourceUrl: '' }]).claims).toHaveLength(1));
  test('what is already known', () => {
    const known = [{ ...tee, measurements: [{ size: 'M', field: 'chest', cm: 52 }] }];
    expect(one({}, known)).toMatchObject({ status: 'rejected', why: expect.stringMatching(/already/i) });
    expect(one({ value: 56, quote: 'Chest 56 cm' }, known)).toMatchObject({ status: 'unverified', why: expect.stringMatching(/52 cm/) });
  });
  test('a product without an address is found by its place', () => {
    expect(read([{ ...chest, productUrl: 'product-2' }]).claims[0]?.productId).toBe(typed.id);
    expect(one({ productUrl: 'product-9' }).status).toBe('rejected');
    expect(one({ productUrl: '__proto__' }).status).toBe('rejected');
  });
  test('the address may differ in ways that do not matter', () => {
    for (const productUrl of ['http://www.shop.example/products/plain-tee/', 'https://shop.example/products/plain-tee?utm_source=chatgpt.com#sizes']) expect(one({ productUrl }).status, productUrl).toBe('can_add');
  });
});

describe('other facts', () => {
  const fact = (field: string, value: string | number, quote: string, over: object = {}) => one({ field, value, quote, unit: null, size: null, ...over });
  test('fabric, hem, style code, price and stock', () => {
    expect(fact('composition', '100% cotton', 'Made of 100% Cotton.')).toMatchObject({ label: 'Fabric', value: '100% cotton', status: 'can_add' });
    expect(fact('hemType', 'rounded', 'a rounded hem')).toMatchObject({ label: 'Hem shape', value: 'Curved', status: 'can_add' });
    expect(fact('styleCode', 'EG-1042', 'Style EG 1042')).toMatchObject({ value: 'EG-1042', status: 'can_add' });
    expect(fact('price', 45, 'Now $45.00', { currency: 'usd' })).toMatchObject({ label: 'Price', value: '45.00 USD', status: 'can_add' });
    expect(fact('availability', 'Sold out', 'Size M is sold out', { size: 'M' })).toMatchObject({ label: 'Stock, size M', value: 'Out of stock', status: 'can_add' });
    expect(fact('availability', 'unavailable', 'unavailable')).toMatchObject({ value: 'Out of stock' });
  });
  test('"hem" with a number is a width, with a word it is a shape', () => {
    expect(one({ field: 'hem', value: 51, quote: 'Hem 51 cm' })).toMatchObject({ label: 'Hem, size M' });
    expect(fact('hem', 'straight', 'straight hem')).toMatchObject({ label: 'Hem shape', value: 'Straight' });
  });
  test.each([
    ['price without currency', 'price', 45, '$45', {}], ['made-up currency', 'price', 45, '45 ZZZ', { currency: 'ZZZ' }], ['currency against the quote', 'price', 45, '€45', { currency: 'USD' }], ['free', 'price', 0, '$0', { currency: 'USD' }],
    ['absurd price', 'price', 9_999_999, '$9999999', { currency: 'USD' }], ['too much fabric', 'composition', '140% cotton', '140% cotton', {}], ['no shape', 'hemType', 'lovely', 'lovely hem', {}], ['no stock word', 'availability', 'maybe', 'maybe', {}], ['a body fact', 'chestOfBuyer', 'x', 'x', {}],
  ])('rejected: %s', (_, field, value, quote, over) => expect(fact(field, value, quote, over).status).toBe('rejected'));
  test('unverified when the quote says something else', () => {
    expect(fact('composition', '100% cotton', 'Soft jersey').status).toBe('unverified');
    expect(fact('price', 45, 'Now $54.00', { currency: 'USD' }).status).toBe('unverified');
    expect(fact('styleCode', 'EG-1042', 'A classic').status).toBe('unverified');
  });
  test('two shops may ask two prices, one page may not', () => {
    const price = { ...chest, field: 'price', value: 45, unit: null, size: null, currency: 'USD', quote: '$45' };
    expect(read([price, { ...price, value: 40, quote: '$40', sourceUrl: 'https://other.example/tee' }]).claims).toHaveLength(2);
    expect(read([price, { ...price, value: 40, quote: '$40' }]).claims).toEqual([]);
  });
  test('a price or stock never carries a measurement', () => expect(read([{ ...chest, field: 'price', value: 45, unit: null, currency: 'USD', quote: '$45' }]).claims[0]).toMatchObject({ cm: null, originalValue: null, originalUnit: null }));
});

describe('suggestions', () => {
  const suggest = (suggestions: unknown) => readAnswer(wrap([], { suggestions }), [tee]).preview.suggestions;
  test('public pages only, once each, not the product itself', () => {
    expect(suggest([
      { url: 'https://other.example/tee?utm_source=x', title: '<b>Other</b> tee', why: 'Same style' }, { url: 'https://other.example/tee', title: 'again', why: '' }, { url: 'javascript:alert(1)', title: 'x', why: '' }, { url: 'http://127.0.0.1/', title: 'x', why: '' },
      { url: tee.url, title: 'itself', why: '' }, { url: 'https://www.google.com/search?q=tee', title: 'search', why: '' }, 'junk', null,
    ])).toEqual([{ url: 'https://other.example/tee', title: 'Other tee', why: 'Same style' }]);
  });
  test('no more than twenty', () => expect(suggest(Array.from({ length: 80 }, (_, i) => ({ url: `https://other.example/${i}`, title: 'x', why: '' })))).toHaveLength(20));
  test('no list', () => { for (const s of ['x', null, 5, {}]) expect(suggest(s)).toEqual([]); });
});

describe('hostile answers', () => {
  const nested = (n: number) => `${'{"a":'.repeat(n)}1${'}'.repeat(n)}`;
  test.each([
    ['empty', ''], ['spaces', ' \n '], ['open braces', '{'.repeat(60_000)], ['closing braces', '}'.repeat(60_000)], ['pairs', '{}'.repeat(30_000)], ['quotes', '{"'.repeat(30_000)], ['backslashes', `{"${'\\'.repeat(50_000)}`], ['deep', nested(5000)], ['deep arrays', `{"format":"forma-research","version":1,"claims":${'['.repeat(5000)}${']'.repeat(5000)}}`],
    ['huge', `${wrap([chest])}${'x'.repeat(60_000)}`], ['angle brackets', '<'.repeat(60_000)], ['long number', wrap([{ ...chest, value: 1 }]).replace(':1,"unit"', `:${'9'.repeat(5000)},"unit"`)], ['infinite', wrap([chest]).replace('"value":52', '"value":1e999')],
    ['prototype', '{"format":"forma-research","version":1,"__proto__":{"polluted":true},"claims":[{"__proto__":{"polluted":true}}]}'], ['claims as object', wrap({ length: 9 })], ['claims of junk', wrap([null, 1, 'x', [], {}, true])],
    ['control characters', '\u0000\u0007\u001b[31m'], ['lone surrogate', '{"format":"forma-research\ud800"}'], ['slow number', `${'1'.repeat(59_000)}/`], ['spaces and dashes', `${' -'.repeat(29_000)}x`],
  ])('%s', (_, text) => {
    const at = Date.now();
    const r = readAnswer(text, [tee]);
    expect(Date.now() - at).toBeLessThan(1500);
    expect(r.claims).toEqual([]);
    expect(handoffPreview.omit({ handoffId: true }).parse(r.preview)).toEqual(r.preview);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
  test('wrong types from a careless caller', () => {
    for (const bad of [null, undefined, 5, {}, []]) expect(readAnswer(bad as unknown as string, [tee]).claims).toEqual([]);
    expect(readAnswer(wrap([chest]), []).claims).toEqual([]);
    expect(readAnswer(wrap([chest]), null as unknown as AnswerProduct[]).claims).toEqual([]);
  });
  test('too long or too deep says why, and reads nothing', () => {
    for (const text of [`${wrap([chest])}${' '.repeat(60_000)}`, `${nested(13)} ${wrap([chest])}`]) {
      const r = readAnswer(text, [tee]);
      expect(r.claims).toEqual([]);
      expect(r.preview.items).toMatchObject([{ status: 'rejected', why: expect.stringMatching(/too long|too deep/i) }]);
    }
  });
  test('only the first 200 facts', () => {
    const r = read(Array.from({ length: 500 }, () => ({ field: 'sparkle' })));
    expect(r.preview.items).toHaveLength(201);
    expect(r.preview.items.at(-1)!.why).toMatch(/first 200/i);
  });
  test('one bad fact does not lose the good one', () => expect(read([{ bad: true }, chest, 'x']).claims).toHaveLength(1));
  test('markup and hidden characters never reach the screen', () => {
    const r = readAnswer(wrap([{ ...chest, quote: '<img src=x onerror=alert(1)> M: chest 52 cm\u202E\u{E0041}\u200B', field: 'chest<b>' }], { summary: '<script>alert(1)</script>hi\u202E' }), [tee]);
    expect(JSON.stringify(r)).not.toMatch(/[<>\u202E\u200B\u{E0041}]|onerror/u);
    expect(r.preview.items[0]!.quote).toBe('M: chest 52 cm');
  });
});

describe('accepting', () => {
  const text = wrap([chest, { ...chest, field: 'frontLength', value: 70 }, { ...chest, field: 'shoulder', value: 45, quote: '' }]);
  const { preview } = readAnswer(text, [tee]);
  test('only the keys that were picked, and only facts that passed', () => {
    expect(acceptClaims(text, [tee], [preview.items[1]!.key, preview.items[2]!.key, 'made-up', preview.items[1]!.key]).map((c) => c.field)).toEqual(['frontLength']);
    expect(acceptClaims(text, [tee], [])).toEqual([]);
  });
  test('keys stay the same for the same text', () => expect(readAnswer(text, [tee]).preview.items.map((i) => i.key)).toEqual(preview.items.map((i) => i.key)));
  test('the backend’s port is met', () => {
    const port: AiPort = { ...answer, ...gate, ...request };
    expect(port.acceptClaims(text, [{ ...tee, measurements: [] }], [preview.items[0]!.key])).toHaveLength(1);
  });
});
