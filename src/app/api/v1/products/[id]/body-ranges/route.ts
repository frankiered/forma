import { route } from '@/app/api/handler';
import { productView } from '@/server/services/analysis';
import { scoring } from '@/server/services/predictions';
import { setBodyRanges } from '@/server/services/products';

export const PUT = route('PUT /products/:id/body-ranges', async ({ db, id, input }) => productView(await setBodyRanges(db, id, input.rows), await scoring(db)));
