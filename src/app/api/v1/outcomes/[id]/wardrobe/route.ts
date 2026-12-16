import { route } from '@/app/api/handler';
import { oneGarment } from '@/server/services/garment-views';
import { addToWardrobe } from '@/server/services/outcomes';

export const POST = route('POST /outcomes/:id/wardrobe', ({ db, id }) => addToWardrobe(db, id), oneGarment);
