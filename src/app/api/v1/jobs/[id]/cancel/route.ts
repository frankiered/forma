import { route } from '@/app/api/handler';
import { cancelJob } from '@/server/services/jobs';

export const POST = route('POST /jobs/:id/cancel', ({ db, id }) => cancelJob(db, id));
