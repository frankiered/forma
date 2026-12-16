import { createHash } from 'node:crypto';
import type { EndpointName } from '@/contract/v1';
import { MAX_PHOTO_BYTES } from '@/server/services/photos';
import { Problem } from '@/server/services/problem';

const KB = 1024;
const MB = 1024 * KB;
/** The host stops any request at 4.5 MB, so a large file may arrive compressed. `open` is the most it may unpack to. */
const LIMITS: Partial<Record<EndpointName, { sent: number; open: number }>> = {
  'POST /imports/page': { sent: 4.4 * MB, open: 12 * MB }, 'POST /import': { sent: 4.4 * MB, open: 40 * MB }, 'POST /garments/:id/photos': { sent: MAX_PHOTO_BYTES + 100 * KB, open: 0 },
};
const USUAL = { sent: 300 * KB, open: 300 * KB };
const tooLarge = () => new Problem('too_large', 'That is too large to send.');

/** Counts while reading, because a length that was announced can be wrong. */
async function collect(stream: ReadableStream<Uint8Array>, limit: number): Promise<Buffer> {
  const parts: Uint8Array[] = [];
  let size = 0;
  const reader = stream.getReader();
  for (let part = await reader.read(); !part.done; part = await reader.read()) {
    size += part.value.byteLength;
    if (size > limit) {
      await reader.cancel().catch(() => undefined);
      throw tooLarge();
    }
    parts.push(part.value);
  }
  return Buffer.concat(parts);
}

export async function readBody(name: EndpointName, request: Request): Promise<{ value: unknown; file: Uint8Array | null; hash: string }> {
  const { sent, open } = LIMITS[name] ?? USUAL;
  if (Number(request.headers.get('content-length') ?? 0) > sent) throw tooLarge();
  let bytes = request.body ? await collect(request.body, sent) : Buffer.alloc(0);
  if (open && request.headers.get('content-encoding') === 'gzip') {
    const unpacked = new Blob([new Uint8Array(bytes)]).stream().pipeThrough(new DecompressionStream('gzip'));
    bytes = await collect(unpacked as ReadableStream<Uint8Array>, open).catch((error: unknown) => { throw error instanceof Problem ? error : new Problem('invalid', 'That file is damaged.'); });
  }
  const type = request.headers.get('content-type') ?? '';
  if (name === 'POST /garments/:id/photos') return readForm(bytes, type);
  const hash = createHash('sha256').update(bytes).digest('hex');
  if (!bytes.length) return { value: {}, file: null, hash };
  // A form on another website can send text, but not this type, without asking first.
  if (!/^application\/json\b/i.test(type)) throw new Problem('invalid', 'Send JSON.');
  try {
    return { value: JSON.parse(bytes.toString('utf8')), file: null, hash };
  } catch {
    throw new Problem('invalid', 'That is not valid JSON.');
  }
}

async function readForm(bytes: Buffer, type: string): Promise<{ value: unknown; file: Uint8Array | null; hash: string }> {
  const form = await new Response(new Uint8Array(bytes), { headers: { 'content-type': type } }).formData().catch(() => { throw new Problem('invalid', 'Send the picture as a form.'); });
  const [file, caption] = [form.get('file'), form.get('caption')];
  if (!(file instanceof Blob)) throw new Problem('invalid', 'Choose a picture first.');
  const picture = new Uint8Array(await file.arrayBuffer());
  // Not the form itself: its dividing line is different every time, also when the same picture is sent again.
  const hash = createHash('sha256').update(picture).update(String(caption ?? '')).digest('hex');
  return { value: typeof caption === 'string' ? { caption } : {}, file: picture, hash };
}
