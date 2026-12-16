import { route } from '@/app/api/handler';
import { oneGarment } from '@/server/services/garment-views';
import { logWear } from '@/server/services/garments';

export const POST = route('POST /garments/:id/wears', ({ db, id, input }) => logWear(db, id, input), oneGarment);
