import { describe, expect, test } from 'vitest';
import { adapterFor, storeById } from '@/retailers';
import { massimoFixture, massimoGuide } from './fixture';

const url = 'https://www.massimodutti.com/us/demo-polo-l77?colorId=800';
const adapter = adapterFor(new URL(url));
const at = '2026-01-02T00:00:00.000Z';
const parse = (...pages: string[]) => adapter.parse(pages.map((text) => ({ url, text, kind: 'page' as const })), adapter.canonical(new URL(url)), at);
const rows = (chest: string): [string, string][] => [['CHEST/BUST', chest], ['SHOULDER WIDTH', '45'], ['BACK LENGTH', '70']];
const cell = (p: ReturnType<typeof parse>, size: string, field: string) => p.measurements.find((m) => m.size === size && m.field === field);

describe('massimodutti', () => {
  test('is matched by host only and reads the open page, never a request', () => {
    expect(adapter.id).toBe('massimodutti');
    expect(adapterFor(new URL('https://massimodutti.com.evil.example/us/a-l1')).id).toBe('generic');
    expect(adapter.read).toBeUndefined();
    expect(storeById('massimodutti')!.retrieval).toEqual(['page']);
  });
  test('without the guide: colour stock stays unknown per size, price kept, and it says the guide was not open', () => {
    const p = parse(massimoFixture());
    expect(p).toMatchObject({ title: 'Demo pique polo shirt', reference: '0123/456', url: 'https://www.massimodutti.com/us/demo-polo-l77' });
    expect(p.variants.find((v) => v.colour === 'Ecru' && v.size === 'M')).toMatchObject({ availability: 'unknown', price: 69.9 });
    expect(p.variants.find((v) => v.colour === 'Black')!.availability).toBe('out_of_stock');
    expect(p.measurements).toEqual([]);
    expect(p.notes.join(' ')).toMatch(/size guide was not open/i);
  });
  test('one page with the guide open gives the chosen size, chest halved once', () => {
    const p = parse(massimoFixture(massimoGuide('M', rows('104'))));
    expect(cell(p, 'M', 'chest')).toMatchObject({ cm: 52, originalValue: 104, method: 'circumference_halved' });
    expect(cell(p, 'M', 'shoulder')!.cm).toBe(45);
    expect(cell(p, 'S', 'chest')).toBeUndefined();
    expect(p.notes.join(' ')).not.toMatch(/not open/i);
  });
  test('several sizes read from several opened pages', () => {
    const p = parse(massimoFixture(massimoGuide('S', rows('98'))), massimoFixture(massimoGuide('M', rows('104'))));
    expect(cell(p, 'S', 'chest')!.cm).toBe(49);
    expect(cell(p, 'M', 'chest')!.cm).toBe(52);
  });
  test('a sold-out banner against in-stock data is a conflict, not stock', () => {
    const p = parse(massimoFixture('', 'OUT OF STOCK - SEE SIMILAR'));
    expect(p.variants.filter((v) => v.colour === 'Ecru').every((v) => v.availability === 'unknown')).toBe(true);
    expect(p.notes.join(' ')).toMatch(/disagree/i);
  });
});
