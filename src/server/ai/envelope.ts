/** Longer or deeper than this, nothing is read. A real answer is three levels deep. */
export const MAX_TEXT = 60_000;
const MAX_DEPTH = 12;
const MAX_STARTS = 50;

export type Envelope = Record<string, unknown> & { format: 'forma-research'; version: 1 };
export type Found = { kind: 'answer'; body: Envelope } | { kind: 'text' | 'damaged' | 'too_long' | 'too_deep' };

/** The end of the object that starts at `from`. Braces inside quoted text do not count. */
function objectEnd(text: string, from: number): number | 'open' | 'deep' {
  let depth = 0;
  let quoted = false;
  for (let i = from; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '\\') i++;
      else if (c === '"') quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === '{' || c === '[') {
      if (++depth > MAX_DEPTH) return 'deep';
    } else if ((c === '}' || c === ']') && --depth === 0) return i + 1;
  }
  return 'open';
}

function parsed(text: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(text);
    return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** Finds the JSON in a fence or in the middle of prose. A chat that corrects itself puts the right one last, so the last one counts. */
export function findEnvelope(text: string): Found {
  if (text.length > MAX_TEXT) return { kind: 'too_long' };
  let found: Envelope | null = null;
  let other = false;
  let at = text.indexOf('{');
  for (let starts = 0; at >= 0 && starts < MAX_STARTS; starts++) {
    const end = objectEnd(text, at);
    if (end === 'deep') return { kind: 'too_deep' };
    const value = end === 'open' ? null : parsed(text.slice(at, end));
    if (value?.format === 'forma-research' && value.version === 1) found = value as Envelope;
    else if (value && 'format' in value) other = true;
    at = text.indexOf('{', value ? (end as number) : at + 1);
  }
  if (found) return { kind: 'answer', body: found };
  return { kind: !other && /"forma-research"/.test(text) ? 'damaged' : 'text' };
}
