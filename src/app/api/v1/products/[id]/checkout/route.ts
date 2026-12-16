import { route } from '@/app/api/handler';
import { finishJobs } from '@/server/services/jobs';
import { getProduct } from '@/server/services/products';
import { wayToShop } from '@/server/services/shop';

export const POST = route('POST /products/:id/checkout', async ({ db, id, input }) => {
  await finishJobs(db);
  return wayToShop(await getProduct(db, id), input);
});
