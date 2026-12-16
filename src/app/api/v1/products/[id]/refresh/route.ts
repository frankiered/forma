import { route } from '@/app/api/handler';
import { withReader } from '@/app/api/reader';
import { queueRefresh } from '@/server/services/jobs';

export const POST = route('POST /products/:id/refresh', (call) => withReader(call, () => queueRefresh(call.db, call.id)));
