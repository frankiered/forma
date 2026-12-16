import { route } from '@/app/api/handler';
import { exportFile, exportTables } from '@/server/services/exchange';

export const maxDuration = 60;
const PIECE = 64 * 1024;

export const GET = route('GET /export', ({ db }) => exportTables(db), async (tables, { photos }) => {
  const bytes = new TextEncoder().encode(JSON.stringify(await exportFile(tables, photos)));
  let at = 0;
  // In pieces, because the host refuses to send more than 4.5 MB at once.
  const stream = new ReadableStream<Uint8Array>({
    pull(out) {
      if (at >= bytes.length) return out.close();
      out.enqueue(bytes.subarray(at, (at += PIECE)));
    },
  });
  return new Response(stream, { headers: { 'content-disposition': `attachment; filename="forma-export-${new Date().toISOString().slice(0, 10)}.json"` } });
});
