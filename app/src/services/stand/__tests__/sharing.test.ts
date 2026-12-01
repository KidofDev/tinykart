import type { CloudApi } from '@/services/cloud';
import { CloudError } from '@/services/cloud';
import type { ClockAnchor, LiveSnapshot } from '@/stores/liveSession';

import type { StandChannel } from '../channel';
import { createSharing } from '../sharing';

function fakeChannel() {
  const msg = new Set<(e: string, p: unknown) => void>();
  const sent: string[] = [];
  const ch = {
    getStatus: () => 'connected' as const,
    open: jest.fn(),
    close: jest.fn(),
    send: (e: string) => sent.push(e),
    onMessage: (cb: (e: string, p: unknown) => void) => {
      msg.add(cb);
      return () => msg.delete(cb);
    },
    onStatus: () => () => {},
    track: () => {},
    others: () => 1,
    roles: () => [],
    onPresence: () => () => {},
    sent,
    deliver: (e: string, p: unknown) => msg.forEach((l) => l(e, p)),
  };
  return ch as unknown as StandChannel & typeof ch;
}

const live = {
  getSnapshot: () => ({ phase: 'timing', laps: [] }) as unknown as LiveSnapshot,
  getAnchor: () => ({ running: true, lapMs: 0, at: 0, rate: 1 }) as ClockAnchor,
  onEvent: () => () => {},
};

function setup(over: Partial<CloudApi['stand']> = {}) {
  const ch = fakeChannel();
  const stand = {
    create: jest.fn(async () => ({
      id: 'L1',
      code: 'K7MQ2X',
      topic: 'stand:L1',
      expiresAt: '2026-12-02T00:00:00Z',
    })),
    end: jest.fn(async () => {}),
    ...over,
  };
  const sharing = createSharing({
    cloud: () => ({ stand }) as unknown as CloudApi,
    makeChannel: () => ch,
    live: () => live,
    now: () => 1000,
  });
  return { sharing, stand, ch };
}

describe('sharing', () => {
  it('start creates the code, opens the channel; a command from the stand is exposed once', async () => {
    const { sharing, stand, ch } = setup();
    await sharing.start({ sessionId: 's1', trackName: 'Le Mans' });
    expect(stand.create).toHaveBeenCalledWith('s1', 'Le Mans');
    expect(sharing.getState()).toMatchObject({ status: 'on', code: 'K7MQ2X' });
    expect(ch.open).toHaveBeenCalled();
    ch.deliver('msg', { id: 'a1', c: 'BOX' });
    expect(sharing.getState().lastCommand).toEqual({ id: 'a1', c: 'BOX', t: undefined, at: 1000 });
    sharing.dismissCommand('a1');
    expect(sharing.getState().lastCommand).toBeNull();
  });

  it('stop ends the server session and closes the channel', async () => {
    const { sharing, stand } = setup();
    await sharing.start();
    await sharing.stop();
    expect(stand.end).toHaveBeenCalledWith('L1');
    expect(sharing.getState().status).toBe('off');
  });

  it('a refusal (rate limit) leaves nothing running and is reported', async () => {
    const { sharing } = setup({
      create: jest.fn(async () => {
        throw new CloudError('rate_limited');
      }),
    });
    await expect(sharing.start()).rejects.toMatchObject({ code: 'rate_limited' });
    expect(sharing.getState()).toMatchObject({ status: 'off', error: 'rate_limited' });
  });

  it('a second start while sharing does nothing', async () => {
    const { sharing, stand } = setup();
    await sharing.start();
    await sharing.start();
    expect(stand.create).toHaveBeenCalledTimes(1);
  });
});
