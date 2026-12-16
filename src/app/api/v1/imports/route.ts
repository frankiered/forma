import { route } from '@/app/api/handler';
import { withReader } from '@/app/api/reader';
import { queueImport, tidy } from '@/server/services/jobs';

export const POST = route('POST /imports', (call) => withReader(call, async () => {
  await tidy(call.db);
  return queueImport(call.db, call.input);
}));
