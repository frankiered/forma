import { describe, expect, it, vi } from 'vitest';
import { afterDrop, connectLive, type LiveSocket } from '@/lib/live';

const pass = (seconds = 600) => ({ url: 'https://x.example', key: 'k', token: 't', expiresAt: Math.floor(Date.now() / 1000) + seconds, topic: 'owner:1' });
describe('live updates', () => {
  it('asks for a pass, listens on its topic and stops cleanly', async () => {
    let heard = () => {};
    const close = vi.fn();
    const open = vi.fn(async (_pass: unknown, onMessage: () => void): Promise<LiveSocket> => { heard = onMessage; return { close }; });
    const onMessage = vi.fn();
    const stop = connectLive({ getPass: async () => pass(), open, onMessage });
    await vi.waitFor(() => expect(open).toHaveBeenCalled());
    heard();
    expect(onMessage).toHaveBeenCalledTimes(1);
    stop();
    await vi.waitFor(() => expect(close).toHaveBeenCalled());
    heard();
    expect(onMessage).toHaveBeenCalledTimes(1);
  });
  it('gets a new pass before the old one ends', async () => {
    vi.useFakeTimers();
    const getPass = vi.fn(async () => pass(120));
    const stop = connectLive({ getPass, open: async () => ({ close: () => {} }), onMessage: () => {} });
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(61_000);
    expect(getPass).toHaveBeenCalledTimes(2);
    stop();
    vi.useRealTimers();
  });
  it('stays quiet and tries again later when it fails', async () => {
    vi.useFakeTimers();
    const getPass = vi.fn().mockRejectedValue(new Error('no'));
    const stop = connectLive({ getPass, open: async () => ({ close: () => {} }), onMessage: () => {} });
    await vi.advanceTimersByTimeAsync(0);
    expect(getPass).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(31_000);
    expect(getPass).toHaveBeenCalledTimes(2);
    stop();
    vi.useRealTimers();
  });
  it('says nothing while the service wakes up, then reads once what was missed', () => {
    const onMessage = vi.fn();
    const heard = afterDrop(onMessage);
    heard('SUBSCRIBED');
    expect(onMessage).not.toHaveBeenCalled();
    heard('CHANNEL_ERROR');
    heard('TIMED_OUT');
    expect(onMessage).not.toHaveBeenCalled();
    heard('SUBSCRIBED');
    expect(onMessage).toHaveBeenCalledTimes(1);
  });
});
