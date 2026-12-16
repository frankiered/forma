import { route } from '@/app/api/handler';
import { listStores } from '@/server/services/shop';

export const GET = route('GET /stores', async () => listStores());
