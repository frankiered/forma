import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/contract/client';
import type { SavedItem } from '@/contract/v1';
import { addEdit, overlay, send, type Call, type Edit } from '@/lib/offline/edits';

const saved = (id: string, rest: Partial<SavedItem> = {}) => ({ id, version: 1, size: 'M', colour: 'Navy', note: '', product: { id: `p-${id}`, title: 'Invented tee' }, ...rest }) as SavedItem;
const save = (key: string, rest = {}): Edit => ({ key, at: 1, kind: 'save', item: saved(key, { product: { id: 'p-new', title: 'New' } as SavedItem['product'] }), ...rest });
const unsave = (id: string): Edit => ({ key: `u-${id}`, at: 2, kind: 'unsave', item: saved(id) });
const note = (id: string, text: string, key = `n-${id}`): Edit => ({ key, at: 3, kind: 'note', item: saved(id), note: text });

describe('edits made while offline', () => {
  it('keeps one edit per wish', () => {
    expect(addEdit([save('a')], { ...unsave('a'), item: saved('a') })).toEqual([]);
    expect(addEdit([unsave('a')], save('b', { item: saved('b', { product: saved('a').product }) }))).toEqual([]);
    const twice = addEdit([note('a', 'one', 'k1')], note('a', 'two', 'k2'));
    expect(twice).toHaveLength(1);
    expect(twice[0]).toMatchObject({ key: 'k2', note: 'two' });
    expect(addEdit([note('a', 'one')], unsave('a'))).toMatchObject([{ kind: 'unsave' }]);
    expect(addEdit([save('a')], note('a', 'hello', 'k9'))).toMatchObject([{ kind: 'save', key: 'k9', item: { note: 'hello' } }]);
  });
  it('shows the list as it will be', () => {
    const shown = overlay([saved('a'), saved('b')], [unsave('a'), note('b', 'mine'), save('c')]);
    expect(shown.map((s) => [s.id, s.note, s.waiting])).toEqual([['c', '', true], ['b', 'mine', true]]);
  });
  it('does not show a piece twice once the server has it', () => {
    const shown = overlay([saved('x', { product: { id: 'p-new' } as SavedItem['product'] })], [save('c')]);
    expect(shown).toHaveLength(1);
  });
  it('sends with the same key, and waits when still offline', async () => {
    const call = vi.fn().mockRejectedValueOnce(new ApiError(0, 'offline', 'x')).mockResolvedValue(saved('s', { note: '' }));
    expect(await send(save('a'), call as unknown as Call)).toEqual({ state: 'wait' });
    expect(await send(save('a'), call as unknown as Call)).toEqual({ state: 'done' });
    expect(call.mock.calls.map((c) => c[3])).toEqual([{ key: 'a' }, { key: 'a' }]);
  });
  it('adds the note afterwards when the piece was already there without it', async () => {
    const call = vi.fn().mockResolvedValue(saved('s', { version: 4, note: '' }));
    await send(save('a', { item: saved('a', { note: 'mine' }) }), call as unknown as Call);
    expect(call.mock.calls[1]!.slice(0, 3)).toEqual(['PATCH /saved/:id', { note: 'mine', version: 4 }, { id: 's' }]);
  });
  it('asks when two versions differ, and not when they agree', async () => {
    const conflict = (current: SavedItem) => vi.fn().mockRejectedValue(new ApiError(409, 'conflict', 'x', undefined, current)) as unknown as Call;
    const newer = saved('a', { version: 5, note: 'theirs' });
    expect(await send(note('a', 'mine'), conflict(newer))).toEqual({ state: 'conflict', current: newer });
    expect(await send(note('a', 'mine'), conflict(saved('a', { version: 5, note: 'mine' })))).toEqual({ state: 'done' });
    const withConflict = overlay([saved('a')], [{ ...note('a', 'mine'), current: newer }]);
    expect(withConflict[0]!.conflict).toEqual({ mine: 'mine', current: newer });
  });
  it('treats something already gone as done, and reports a refusal', async () => {
    const gone = vi.fn().mockRejectedValue(new ApiError(404, 'not_found', 'Gone')) as unknown as Call;
    expect(await send(unsave('a'), gone)).toEqual({ state: 'done' });
    expect(await send(note('a', 'mine'), gone)).toEqual({ state: 'refused', message: 'Gone' });
    expect(await send(unsave('a'), vi.fn().mockRejectedValue(new ApiError(401, 'signed_out', 'x')) as unknown as Call)).toEqual({ state: 'wait' });
  });
});
