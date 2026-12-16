import { route } from '@/app/api/handler';
import { readChart } from '@/server/services/shop';

export const POST = route('POST /charts/read', async ({ input }) => readChart(input));
