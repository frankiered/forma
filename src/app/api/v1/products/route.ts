import { route } from '@/app/api/handler';
import { productView, summaryView } from '@/server/services/analysis';
import { finishJobs } from '@/server/services/jobs';
import { scoring } from '@/server/services/predictions';
import { createProduct, listProducts } from '@/server/services/products';

export const GET = route('GET /products', async ({ db }) => {
  await finishJobs(db);
  const ctx = await scoring(db);
  return { items: (await listProducts(db)).map((p) => summaryView(p, ctx)) };
});
export const POST = route('POST /products', async ({ db, input }) => productView(await createProduct(db, input), await scoring(db)));
