/** Realtime transport: private channel, reconnection with backoff, token refresh, denial. */
import type { SupabaseClient } from '@supabase/supabase-js';

import { createRealtimeChannel, type ChannelStatus } from '../channel';

function fakeClient() {
  const channels: {
    topic: string;
    opts: unknown;
    subscribe: (s: string) => void;
    onBroadcast: (m: { event: string; payload: unknown }) => void;
    sent: unknown[];
    tracked: unknown[];
  }[] = [];
  const client = {
    realtime: { setAuth: jest.fn(async () => {}) },
    auth: { refreshSession: jest.fn(async () => ({})) },
    removeChannel: jest.fn(async () => 'ok'),
    channel: jest.fn((topic: string, opts: unknown) => {
      const rec = {
        topic,
        opts,
        subscribe: (_s: string) => {},
        onBroadcast: (_m: { event: string; payload: unknown }) => {},
        sent: [] as unknown[],
        tracked: [] as unknown[],
      };
      channels.push(rec);
      let ch: Record<string, unknown>;
      ch = {
        on: jest.fn((type: string, _f: unknown, cb: (m: never) => void): unknown => {
          if (type === 'broadcast') rec.onBroadcast = cb as never;
          return ch;
        }),
        subscribe: jest.fn((cb: (s: string) => void): unknown => {
          rec.subscribe = cb;
          return ch;
        }),
        send: jest.fn(async (m: unknown) => {
          rec.sent.push(m);
          return 'ok';
        }),
        track: jest.fn(async (m: unknown) => {
          rec.tracked.push(m);
          return 'ok';
        }),
        presenceState: () => ({}),
      };
      return ch;
    }),
  };
  return { client, channels };
}

const flush = async () => {
  for (let i = 0; i < 6; i++) await Promise.resolve();
};

describe('realtime channel', () => {
  it('opens a PRIVATE channel on the topic, relays broadcasts and sends once connected', async () => {
    const { client, channels } = fakeClient();
    const timers: (() => void)[] = [];
    const ch = createRealtimeChannel(client as unknown as SupabaseClient, 'stand:abc', {
      setTimeout: (fn) => timers.push(fn),
    });
    const seen: ChannelStatus[] = [];
    ch.onStatus((s) => seen.push(s));
    const got: unknown[] = [];
    ch.onMessage((e, p) => got.push([e, p]));
    ch.track({ role: 'stand' });
    ch.open();
    await flush();
    expect(client.realtime.setAuth).toHaveBeenCalled();
    expect(channels[0]!.topic).toBe('stand:abc');
    expect(channels[0]!.opts).toMatchObject({ config: { private: true } });

    ch.send('state', { n: 1 });
    expect(channels[0]!.sent).toHaveLength(0); // not connected yet: dropped
    channels[0]!.subscribe('SUBSCRIBED');
    expect(ch.getStatus()).toBe('connected');
    expect(channels[0]!.tracked).toEqual([{ role: 'stand' }]);
    ch.send('state', { n: 1 });
    expect(channels[0]!.sent).toEqual([{ type: 'broadcast', event: 'state', payload: { n: 1 } }]);
    channels[0]!.onBroadcast({ event: 'lap', payload: { n: 2 } });
    expect(got).toEqual([['lap', { n: 2 }]]);
    expect(seen).toEqual(['connecting', 'connected']);
  });

  it('reconnects after a cut with a refreshed token, then gives up with "denied"', async () => {
    const { client, channels } = fakeClient();
    const timers: (() => void)[] = [];
    const ch = createRealtimeChannel(client as unknown as SupabaseClient, 'stand:abc', {
      setTimeout: (fn) => timers.push(fn),
      rand: () => 0.5,
    });
    ch.open();
    await flush();
    channels[0]!.subscribe('SUBSCRIBED');
    channels[0]!.subscribe('CLOSED');
    await flush();
    expect(ch.getStatus()).toBe('down');
    expect(client.auth.refreshSession).toHaveBeenCalledTimes(1);
    expect(timers).toHaveLength(1);
    timers.shift()!();
    await flush();
    expect(channels).toHaveLength(2); // a new channel, the old one was removed
    expect(client.removeChannel).toHaveBeenCalled();
    channels[1]!.subscribe('CHANNEL_ERROR');
    await flush();
    timers.shift()!();
    await flush();
    channels[2]!.subscribe('CHANNEL_ERROR');
    await flush();
    expect(ch.getStatus()).toBe('denied');
    expect(timers).toHaveLength(0);
  });

  it('ignores late callbacks of a closed channel', async () => {
    const { client, channels } = fakeClient();
    const ch = createRealtimeChannel(client as unknown as SupabaseClient, 'stand:abc');
    ch.open();
    await flush();
    ch.close();
    channels[0]!.subscribe('SUBSCRIBED');
    expect(ch.getStatus()).toBe('idle');
  });
});
