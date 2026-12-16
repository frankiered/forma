import { route } from '@/app/api/handler';
import { checkAnswer } from '@/server/services/assistants';

export const POST = route('POST /ai/handoffs/:id/answer', ({ db, id, input }) => checkAnswer(db, id, input.text));
