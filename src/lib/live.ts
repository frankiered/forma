import type { Output } from '@/contract/v1';

type Pass = Output<'GET /realtime'>;
export interface LiveSocket { close: () => void }
interface Options {
  getPass: () => Promise<Pass>;
  open: (pass: Pass, onMessage: () => void) => Promise<LiveSocket>;
  onMessage: () => void;
}
const RETRY = 30_000;

/** Listens for changes made elsewhere. The pass stays in memory. Failing is fine: pages also refetch on focus and poll active work. */
export function connectLive({ getPass, open, onMessage }: Options): () => void {
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let socket: LiveSocket | undefined;
  const again = (ms: number) => {
    clearTimeout(timer);
    if (!stopped) timer = setTimeout(() => void start(), ms);
  };
  async function start() {
    try {
      const pass = await getPass();
      if (stopped) return;
      const next = await open(pass, () => {
        if (!stopped) onMessage();
      });
      socket?.close();
      socket = next;
      if (stopped) return socket.close();
      again(Math.max(RETRY, pass.expiresAt * 1000 - Date.now() - 60_000));
    } catch {
      again(RETRY);
    }
  }
  void start();
  return () => {
    stopped = true;
    clearTimeout(timer);
    socket?.close();
  };
}

/** The service may drop the first connection while it wakes up, and the library then tries again by itself. Nobody needs to hear of that, but what was missed is read once. */
export function afterDrop(onMessage: () => void) {
  let dropped = false;
  return (status: string) => {
    if (status !== 'SUBSCRIBED') dropped = true;
    else if (dropped) {
      dropped = false;
      onMessage();
    }
  };
}

/** A private broadcast channel. The library is loaded only when someone is signed in. */
export async function openChannel(pass: Pass, onMessage: () => void): Promise<LiveSocket> {
  const { createClient } = await import('@supabase/supabase-js');
  const client = createClient(pass.url, pass.key, { accessToken: async () => pass.token });
  await client.realtime.setAuth(pass.token);
  const channel = client.channel(pass.topic, { config: { private: true } }).on('broadcast', { event: '*' }, onMessage).subscribe(afterDrop(onMessage));
  return { close: () => void client.removeChannel(channel) };
}
