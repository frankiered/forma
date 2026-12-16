import { route } from '@/app/api/handler';
import { productView } from '@/server/services/analysis';
import { finishJobs } from '@/server/services/jobs';
import { scoring } from '@/server/services/predictions';
import { getProduct, removeProduct, updateProduct } from '@/server/services/products';
import { refreshSaved } from '@/server/services/saved';

export const GET = route('GET /products/:id', async ({ db, id, input }) => {
  await finishJobs(db);
  return productView(await getProduct(db, id), await scoring(db), input.tee);
});
export const PATCH = route('PATCH /products/:id', async ({ db, id, input }) => {
  const ctx = await scoring(db);
  const p = await updateProduct(db, id, input, (now) => productView(now, ctx));
  await refreshSaved(db, id);
  return productView(p, ctx);
});
export const DELETE = route('DELETE /products/:id', async ({ db, id }) => {
  await removeProduct(db, id);
  return { ok: true as const };
});
