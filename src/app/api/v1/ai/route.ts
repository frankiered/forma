import { route } from '@/app/api/handler';
import { listProviders } from '@/server/ai/gate';

export const GET = route('GET /ai', async () => ({ items: listProviders() }));
