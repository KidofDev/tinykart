import type { SupabaseClient } from '@supabase/supabase-js';

import { CloudError, createCloudApi, toCloudError } from '../api';

const ok = <T>(data: T) => Promise.resolve({ data, error: null });
const fail = (message: string) => Promise.resolve({ data: null, error: { message } });

function make() {
  const maybeSingle = jest.fn(() => ok({ username: 'Lea_K', is_public: true, avatar_path: null }));
  const client = {
    rpc: jest.fn((..._a: unknown[]) => ok(null) as Promise<unknown>),
    auth: { getSession: jest.fn(() => ok({ session: { user: { id: 'u1' } } })) },
    from: jest.fn(() => ({ select: () => ({ eq: () => ({ maybeSingle }) }) })),
  };
  return { client, api: createCloudApi(client as unknown as SupabaseClient) };
}

describe('cloud api', () => {
  it('reads my profile and calls the profile RPCs', async () => {
    const { client, api } = make();
    expect(await api.profile.getMine()).toEqual({
      username: 'Lea_K',
      isPublic: true,
      avatarPath: null,
    });
    client.rpc.mockReturnValueOnce(ok('Lea_K'));
    expect(await api.profile.setUsername('Lea_K')).toBe('Lea_K');
    expect(client.rpc).toHaveBeenCalledWith('set_username', { p_username: 'Lea_K' });
    client.rpc.mockReturnValueOnce(ok(true));
    await api.profile.setPublic(true);
    expect(client.rpc).toHaveBeenCalledWith('set_profile_visibility', { p_public: true });
  });

  it('maps server error codes and transport errors', async () => {
    const { client, api } = make();
    client.rpc.mockReturnValueOnce(fail('username_taken'));
    await expect(api.profile.setUsername('x')).rejects.toMatchObject({ code: 'username_taken' });
    client.rpc.mockReturnValueOnce(fail('username_required'));
    await expect(api.profile.setPublic(true)).rejects.toMatchObject({ code: 'username_required' });
    client.rpc.mockReturnValueOnce(Promise.reject(new TypeError('Network request failed')));
    await expect(api.friends.list()).rejects.toMatchObject({ code: 'network' });
    client.rpc.mockReturnValueOnce(fail('something odd'));
    await expect(api.friends.list()).rejects.toBeInstanceOf(CloudError);
    expect(toCloudError({ code: 'PGRST301', message: 'JWT expired' }).code).toBe('auth');
  });

  it('leaderboard and rental-kart ranking use the documented arguments', async () => {
    const { client, api } = make();
    client.rpc.mockReturnValueOnce(
      ok([
        {
          rank: 1,
          username: 'a',
          time_ms: 61000,
          kart_type: 'rental',
          driven_at: 'd',
          is_me: false,
          is_friend: true,
        },
        {
          rank: 4,
          username: 'me',
          time_ms: 63000,
          kart_type: null,
          driven_at: 'd',
          is_me: true,
          is_friend: false,
        },
      ]),
    );
    const board = await api.leaderboard.get({ trackId: 'T', scope: 'friends', period: 'month' });
    expect(client.rpc).toHaveBeenCalledWith('get_leaderboard', {
      p_track: 'T',
      p_scope: 'friends',
      p_period: 'month',
      p_kart_type: null,
      p_limit: 50,
      p_offset: 0,
    });
    expect(board.map((r) => [r.rank, r.username, r.timeMs, r.isMe, r.isFriend])).toEqual([
      [1, 'a', 61000, false, true],
      [4, 'me', 63000, true, false],
    ]);
    client.rpc.mockReturnValueOnce(
      ok([
        { rental_number: '12', drivers: 5, laps: 40, best_time_ms: 60000, median_best_ms: 61500 },
      ]),
    );
    expect(await api.leaderboard.rentalKarts('T')).toEqual([
      { rentalNumber: '12', drivers: 5, laps: 40, bestTimeMs: 60000, medianBestMs: 61500 },
    ]);
  });

  it('stand: create returns the code, join returns null for an unknown code', async () => {
    const { client, api } = make();
    client.rpc.mockReturnValueOnce(
      ok([{ id: 'L1', code: 'K7MQ2X', topic: 'stand:L1', expires_at: 'e' }]),
    );
    expect(await api.stand.create('s1', 'Le Mans')).toEqual({
      id: 'L1',
      code: 'K7MQ2X',
      topic: 'stand:L1',
      expiresAt: 'e',
    });
    expect(client.rpc).toHaveBeenCalledWith('create_live_session', {
      p_session_id: 's1',
      p_track_name: 'Le Mans',
    });
    client.rpc.mockReturnValueOnce(ok([]));
    expect(await api.stand.join('ZZZZZZ')).toBeNull();
    client.rpc.mockReturnValueOnce(fail('full'));
    await expect(api.stand.join('K7MQ2X')).rejects.toMatchObject({ code: 'full' });
  });

  it('friends and circuits', async () => {
    const { client, api } = make();
    client.rpc.mockReturnValueOnce(
      ok([
        {
          user_id: 'x',
          username: 'bob',
          avatar_path: null,
          status: 'pending',
          direction: 'incoming',
          since: 's',
        },
      ]),
    );
    expect((await api.friends.list())[0]).toMatchObject({ userId: 'x', direction: 'incoming' });
    client.rpc.mockReturnValueOnce(ok('pending'));
    expect(await api.friends.request('bob')).toBe('pending');
    await api.friends.respond('x', true);
    expect(client.rpc).toHaveBeenLastCalledWith('respond_friend_request', {
      p_user: 'x',
      p_accept: true,
    });
    client.rpc.mockReturnValueOnce(ok({ public_track_id: 'P', status: 'duplicate' }));
    expect(await api.tracks.publish('t1')).toEqual({ publicTrackId: 'P', status: 'duplicate' });
    client.rpc.mockReturnValueOnce(
      ok([
        {
          kind: 'public',
          id: 'P',
          public_track_id: 'P',
          name: 'Circuit',
          country: 'FR',
          city: 'X',
          status: 'public',
          distance_m: 120.5,
        },
      ]),
    );
    expect((await api.tracks.nearest(46, 2))[0]).toMatchObject({
      publicTrackId: 'P',
      distanceM: 120.5,
    });
  });
});
