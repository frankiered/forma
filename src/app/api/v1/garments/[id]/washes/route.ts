import { route } from '@/app/api/handler';
import { oneGarment } from '@/server/services/garment-views';
import { logWash } from '@/server/services/garments';

export const POST = route('POST /garments/:id/washes', ({ db, id, input }) => logWash(db, id, input), oneGarment);
