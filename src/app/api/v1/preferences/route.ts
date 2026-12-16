import { route } from '@/app/api/handler';
import { getPreferences, updatePreferences } from '@/server/services/settings';

export const GET = route('GET /preferences', ({ db }) => getPreferences(db));
export const PATCH = route('PATCH /preferences', ({ db, input }) => updatePreferences(db, input));
