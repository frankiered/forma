import { route } from '@/app/api/handler';
import { startHandoff } from '@/server/services/assistants';

export const POST = route('POST /ai/handoffs', ({ db, input }) => startHandoff(db, input));
