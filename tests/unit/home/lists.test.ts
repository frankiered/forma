import { describe, expect, test, vi } from 'vitest';
import { readLists } from '../../../home/lists';
import { Refused, type ShopWindow } from '../../../home/window';
import type { SectionSeen } from '@/retailers/contract';
import type { CatalogRow } from '@/server/search/catalog';
import { zaraSection, zaraTile } from '../../../src/retailers/stores/zara/fixture';

const tee = (name: string, id: string) => zaraTile(name, 'White', { id });
/** A shelf that remembers what it was given, and a window that answers each address. */
function set(answer: (url: string) => SectionSeen | Error, read: Record<string, string[]> = {}) {
  const kept: { store: string; garment: string; titles: string[] | null; message: string }[] = [];
  const catalog = {
    saveList: vi.fn(async (store: string, garment: string, rows: CatalogRow[] | null, message = '') => { kept.push({ store, garment, titles: rows && rows.map((r) => r.piece.title), message }); return rows?.length ?? 0; }),
    recent: vi.fn(async (garment: string) => read[garment] ?? []),
  };
  const opened: string[] = [];
  const shop: Pick<ShopWindow, 'section'> = { section: async (url) => { opened.push(url); const a = answer(url); if (a instanceof Error) throw a; return a; } };
  const paused = new Map<string, string>();
  const go = (garments = ['tshirt'] as const as readonly ('tshirt' | 'jacket' | 'shirt')[]) => readLists({ stores: ['zara'], garments, shop, catalog, pauses: { until: (s) => paused.get(s) ?? null, set: (s, at) => void paused.set(s, at) }, say: () => undefined, rest: async () => undefined });
  return { go, kept, opened, paused };
}

describe('reading the lists in a window at home', () => {
  test('puts what a section holds on the shelf that everyone shares', async () => {
    const s = set((url) => zaraSection([tee('SOFT TEE', '1'), tee('HEAVY TEE', '2')], { url }));
    await s.go();
    expect(s.opened[0]).toBe('https://www.zara.com/us/en/man-tshirts-l855.html');
    expect(new Set(s.opened).size).toBe(s.opened.length);
    expect(s.kept).toEqual([{ store: 'zara', garment: 'tshirt', titles: ['Soft Tee', 'Heavy Tee'], message: '' }]);
  });
  test('joins the sections of one garment, and a piece that hangs in two of them counts once', async () => {
    const s = set((url) => zaraSection(url.includes('blazers') ? [tee('WOOL BLAZER', '3'), tee('SUEDE JACKET', '1')] : [tee('SUEDE JACKET', '1')], { url }));
    await s.go(['jacket']);
    expect(s.opened.length).toBeGreaterThan(1);
    expect(s.kept[0]!.titles).toEqual(['Suede Jacket', 'Wool Blazer']);
  });
  test('leaves a list alone that was read today', async () => {
    const s = set((url) => zaraSection([], { url }), { tshirt: ['zara'] });
    await s.go();
    expect(s.opened).toEqual([]);
  });
  test('a section that did not load makes the list a part of one, so nothing is taken off the shelf', async () => {
    const s = set((url) => (url.includes('overshirts') ? new Error('The page did not load its list.') : zaraSection([tee('LINEN SHIRT', '1')], { url })));
    await s.go(['shirt']);
    expect(s.kept).toEqual([{ store: 'zara', garment: 'shirt', titles: ['Linen Shirt'], message: 'The page did not load its list.' }]);
  });
  test('a section that the shop took away does not make the list a part of one', async () => {
    const s = set((url) => (url.includes('overshirts') ? new Error('That page is gone.') : zaraSection([tee('LINEN SHIRT', '1')], { url })));
    await s.go(['shirt']);
    expect(s.kept).toEqual([{ store: 'zara', garment: 'shirt', titles: ['Linen Shirt'], message: '' }]);
  });
  test('when the shop asks for a person, the store is left alone for a day and what was read is kept', async () => {
    const s = set((url) => (/t-?shirts/.test(url) ? zaraSection([tee('SOFT TEE', '1')], { url }) : new Refused('Zara asked whether a person is there.')));
    await s.go(['tshirt', 'shirt', 'jacket']);
    const opened = s.opened.length;
    expect(s.opened.filter((u) => !/t-?shirts/.test(u))).toHaveLength(1);
    expect(s.kept).toEqual([{ store: 'zara', garment: 'tshirt', titles: ['Soft Tee'], message: '' }, { store: 'zara', garment: 'shirt', titles: null, message: 'Zara asked whether a person is there.' }]);
    expect(Date.parse(s.paused.get('zara')!) - Date.now()).toBeGreaterThan(23 * 3_600_000);
    await s.go(['jacket']);
    expect(s.opened).toHaveLength(opened);
  });
  test('only stores whose record allows a browser are opened', async () => {
    const s = set((url) => zaraSection([], { url }));
    await readLists({ stores: ['grailed', 'jcrew', 'nowhere'], garments: ['tshirt'], shop: { section: async (url) => { s.opened.push(url); return zaraSection([]); } }, catalog: { saveList: async () => 0, recent: async () => [] }, pauses: { until: () => null, set: () => undefined }, say: () => undefined, rest: async () => undefined });
    expect(s.opened).toEqual([]);
  });
});
