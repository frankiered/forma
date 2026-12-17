import { existsSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { STORE_ADAPTERS, STORE_MANIFESTS, adapterFor, storeFor } from '@/retailers';
import { CAPABILITIES } from '@/retailers/contract';

const WORKERS: Record<string, number> = { W01: 5, W02: 6, W03: 6, W04: 6, W05: 5, W06: 5, W07: 6, W08: 6, W09: 5, W10: 5 };
const STATUSES = ['verified', 'partial', 'blocked', 'unavailable', 'untested'];
describe('the stores', () => {
  test('are the 55 of the first plan, each with one owner, and used markets that were asked for later', () => {
    const planned = STORE_MANIFESTS.filter((m) => m.worker !== 'USED');
    expect(planned).toHaveLength(55);
    expect(new Set(STORE_MANIFESTS.map((m) => m.id)).size).toBe(STORE_MANIFESTS.length);
    for (const m of STORE_MANIFESTS) if (m.worker === 'USED') expect([m.group, m.condition === 'new'], m.id).toEqual(['resale', false]);
    for (const [w, n] of Object.entries(WORKERS)) expect(STORE_MANIFESTS.filter((m) => m.worker === w), w).toHaveLength(n);
  });
  test('never share a host', () => {
    const hosts = STORE_MANIFESTS.flatMap((m) => m.hosts);
    expect(new Set(hosts).size).toBe(hosts.length);
  });
  test.each(STORE_MANIFESTS.map((m) => [m.id, m] as const))('%s has an honest record', (id, m) => {
    for (const c of CAPABILITIES) {
      const r = m.capabilities[c];
      expect(STATUSES).toContain(r.status);
      // A claim needs a date, and a gap needs words.
      if (r.status === 'verified' || r.status === 'partial') expect(r.checkedAt, `${id} ${c}`).toMatch(/^\d{4}-\d{2}-\d{2}/);
      if (r.status === 'partial' || r.status === 'blocked') expect(r.note.length, `${id} ${c}`).toBeGreaterThan(10);
    }
    if (m.searchUrl) expect(m.searchUrl).toContain('{q}');
    for (const host of m.hosts) {
      expect(storeFor(new URL(`https://${host}/x`))?.id).toBe(id);
      expect(storeFor(new URL(`https://www.${host}/x`))?.id).toBe(id);
      expect(storeFor(new URL(`https://${host}.evil.example/x`))).toBeUndefined();
      expect(storeFor(new URL(`https://not${host}/x`))?.id).not.toBe(id);
    }
  });
  test.each(STORE_MANIFESTS.map((m) => [m.id, m] as const))('%s is fetched only if its record allows it', (id, m) => {
    const adapter = adapterFor(new URL(m.home));
    if (!m.retrieval.includes('http')) expect([adapter.read, adapter.lists], id).toEqual([undefined, undefined]);
    // A store that refuses us is never asked again by the app.
    if (m.capabilities.import.status === 'blocked') expect(m.retrieval, id).toEqual(['page']);
    if (m.capabilities.discovery.status === 'blocked' || m.capabilities.discovery.status === 'unavailable') expect(adapter.lists, id).toBeUndefined();
    if (['verified', 'partial'].includes(m.capabilities.import.status) && m.retrieval.includes('http')) expect(adapter.read, id).toBeTypeOf('function');
  });
  test.each(STORE_ADAPTERS.map((a) => [a.id, a] as const))('%s has an adapter with a fixture and a test', (id, a) => {
    expect(adapterFor(new URL(STORE_MANIFESTS.find((m) => m.id === id)!.home)).id).toBe(id);
    expect(a.matches(new URL(`https://${STORE_MANIFESTS.find((m) => m.id === id)!.hosts[0]}/x`))).toBe(true);
    expect(existsSync(`src/retailers/stores/${id}/adapter.test.ts`), `${id} test`).toBe(true);
  });
});
