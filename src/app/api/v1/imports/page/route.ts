import { route } from '@/app/api/handler';
import { importPage } from '@/server/services/jobs';

export const maxDuration = 60;
export const POST = route('POST /imports/page', ({ db, input }) => importPage(db, input));
