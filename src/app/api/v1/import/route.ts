import { route } from '@/app/api/handler';
import { attempt, trial } from '@/server/db/db';
import { importAny } from '@/server/services/exchange';

export const maxDuration = 60;

export const POST = route('POST /import', async ({ db, input: { mode, dryRun, file }, photos }) => {
  const stored: string[] = [];
  const folder = { ...photos, put: async (id: string, jpeg: Uint8Array) => { stored.push(id); await photos.put(id, jpeg); } };
  const done = await attempt(db, () => (dryRun ? trial(db, () => importAny(db, file, mode, folder, true)) : importAny(db, file, mode, folder)));
  if (!done.ok) {
    // The records are undone by themselves. The pictures are not.
    if (stored.length) await photos.remove(stored).catch(() => undefined);
    throw done.error;
  }
  const { counts, problems, unused } = done.value;
  return { answer: { dryRun, counts, problems }, unused: dryRun ? [] : unused };
}, async ({ answer, unused }, { photos, later }) => {
  if (unused.length) later(() => photos.remove(unused));
  return answer;
});
