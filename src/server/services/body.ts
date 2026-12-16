import type { z } from 'zod';
import type { bodySnapshot } from '@/contract/v1';
import { bodyInputSchema, type BodyData, type BodyInput } from '@/domain/schemas';
import type { Db } from '../db/db';
import { camel, change, hold, insert, remove } from '../db/rows';
import { gone } from './problem';

export type BodySnapshot = z.output<typeof bodySnapshot>;
const toSnapshot = (r: BodySnapshot): BodySnapshot => ({ id: r.id, version: r.version, createdAt: r.createdAt, updatedAt: r.updatedAt, label: r.label, measuredOn: r.measuredOn, notes: r.notes, data: r.data as BodyData });

/** Newest first. An undated snapshot sorts after any dated one. The first one is in use. */
export const listBodies = async (db: Db): Promise<BodySnapshot[]> =>
  (await db.query('select * from body_snapshots order by measured_on desc nulls last, seq desc')).map((r) => toSnapshot(camel(r)));

export async function getBody(db: Db, id: string): Promise<BodySnapshot> {
  const [row] = await db.query('select * from body_snapshots where id = $1', [id]);
  if (!row) throw gone('snapshot');
  return toSnapshot(camel(row));
}
export async function createBody(db: Db, input: z.input<typeof bodyInputSchema>): Promise<BodySnapshot> {
  const [row] = await insert<BodySnapshot>(db, 'body_snapshots', [bodyInputSchema.parse(input)]);
  return toSnapshot(row!);
}
export async function updateBody(db: Db, id: string, { version, ...patch }: Partial<BodyInput> & { version: number }): Promise<BodySnapshot> {
  await hold(db, 'body_snapshots', id, version, 'snapshot', () => getBody(db, id));
  await change(db, 'body_snapshots', id, patch);
  return getBody(db, id);
}
export const removeBody = (db: Db, id: string): Promise<void> => remove(db, 'body_snapshots', id, 'snapshot');
