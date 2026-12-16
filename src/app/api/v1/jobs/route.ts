import { route } from '@/app/api/handler';
import { withReader } from '@/app/api/reader';
import { listJobs } from '@/server/services/jobs';

export const GET = route('GET /jobs', (call) => withReader(call, async () => ({ items: await listJobs(call.db, call.input.active && call.input.active === 'true') })));
