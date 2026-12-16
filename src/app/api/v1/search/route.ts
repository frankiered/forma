import { route } from '@/app/api/handler';
import { withReader } from '@/app/api/reader';
import { tidy } from '@/server/services/jobs';
import { startSearch } from '@/server/services/search';

export const POST = route('POST /search', (call) => withReader(call, async () => {
  await tidy(call.db);
  return startSearch(call.db, call.input.text, call.input.filters);
}));
