import { route } from '@/app/api/handler';
import { withReader } from '@/app/api/reader';
import { getJob } from '@/server/services/jobs';

export const GET = route('GET /jobs/:id', (call) => withReader(call, () => getJob(call.db, call.id)));
