import { route } from '@/app/api/handler';
import { productView } from '@/server/services/analysis';
import { scoring } from '@/server/services/predictions';
import { setMeasurements } from '@/server/services/products';
import { refreshSaved } from '@/server/services/saved';

export const PUT = route('PUT /products/:id/measurements', async ({ db, id, input }) => {
  const p = await setMeasurements(db, id, input.rows);
  await refreshSaved(db, id);
  return productView(p, await scoring(db));
});
