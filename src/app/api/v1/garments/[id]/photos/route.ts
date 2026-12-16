import { route } from '@/app/api/handler';
import { oneGarment } from '@/server/services/garment-views';
import { addPhoto, cleanPhoto } from '@/server/services/photos';

export const POST = route('POST /garments/:id/photos', async ({ db, id, input, file, photos }) => addPhoto(db, photos, id, await cleanPhoto(file!), input.caption), oneGarment);
