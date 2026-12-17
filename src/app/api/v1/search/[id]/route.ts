import { route } from '@/app/api/handler';
import { withReader } from '@/app/api/reader';
import { getSearch } from '@/server/services/search';

export const GET = route('GET /search/:id', (call) => withReader(call, () => getSearch(call.db, call.id, call.input)));
