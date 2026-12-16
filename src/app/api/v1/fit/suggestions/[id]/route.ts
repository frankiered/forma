import { route } from '@/app/api/handler';
import { decideSuggestion, fitView, suggestionViews } from '@/server/services/settings';

export const POST = route('POST /fit/suggestions/:id', async ({ db, id, input }) => {
  await decideSuggestion(db, id, input.decision);
  return { current: await fitView(db), suggestions: await suggestionViews(db) };
});
