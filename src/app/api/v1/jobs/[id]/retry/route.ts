import { route } from '@/app/api/handler';
import { withReader } from '@/app/api/reader';
import { retryJob } from '@/server/services/jobs';

export const POST = route('POST /jobs/:id/retry', (call) => withReader(call, () => retryJob(call.db, call.id)));
