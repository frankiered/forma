import { route } from '@/app/api/handler';
import { acceptItems } from '@/server/services/assistants';

export const POST = route('POST /ai/handoffs/:id/accept', ({ db, id, input }) => acceptItems(db, id, input.keys));
