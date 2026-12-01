/**
 * Thin typed wrappers over the social / catalogue RPCs of the backend (DATA_MODEL §3.3-3.7):
 * pseudonym and public profile, leaderboards, rental-kart ranking, friends, circuits, stand
 * sessions. Business failures are `raise exception '<code>'` on the server → `CloudError(code)`.
 * Nothing here touches the local database: the app works without any of it.
 */
import type { SupabaseClient } from '@supabase/supabase-js';

export type CloudErrorCode =
  | 'invalid_username'
  | 'username_taken'
  | 'username_required'
  | 'rate_limited'
  | 'not_found'
  | 'already_friends'
  | 'self'
  | 'full'
  | 'invalid'
  | 'network'
  | 'auth'
  | 'unknown';

const KNOWN = new Set<string>([
  'invalid_username',
  'username_taken',
  'username_required',
  'rate_limited',
  'not_found',
  'already_friends',
  'self',
  'full',
  'invalid',
]);

export class CloudError extends Error {
  constructor(
    public readonly code: CloudErrorCode,
    message?: string,
  ) {
    super(message ?? code);
    this.name = 'CloudError';
  }
}

export function toCloudError(e: unknown): CloudError {
  if (e instanceof CloudError) return e;
  const err = (e ?? {}) as { message?: string; code?: string; status?: number };
  const msg = String(err.message ?? e ?? '').trim();
  if (KNOWN.has(msg)) return new CloudError(msg as CloudErrorCode, msg);
  if (/network|failed to fetch|fetch failed|timeout|timed out|aborted/i.test(msg)) {
    return new CloudError('network', msg);
  }
  if (err.code === '28000' || err.code === 'PGRST301' || err.status === 401 || /jwt/i.test(msg)) {
    return new CloudError('auth', msg);
  }
  return new CloudError('unknown', msg);
}

// ---------------------------------------------------------------- types
export interface MyProfile {
  username: string | null;
  isPublic: boolean;
  avatarPath: string | null;
}

export type LeaderboardScope = 'all' | 'friends';
export type LeaderboardPeriod = 'all' | 'month';

export interface LeaderboardRow {
  rank: number;
  username: string;
  timeMs: number;
  kartType: string | null;
  drivenAt: string;
  isMe: boolean;
  isFriend: boolean;
}

export interface RentalKartRow {
  rentalNumber: string;
  drivers: number;
  laps: number;
  bestTimeMs: number;
  medianBestMs: number;
}

export type FriendDirection = 'incoming' | 'outgoing' | 'mutual';

export interface Friend {
  userId: string;
  username: string | null;
  avatarPath: string | null;
  status: 'pending' | 'accepted' | 'blocked';
  direction: FriendDirection;
  since: string;
}

export interface NearTrack {
  kind: 'own' | 'public';
  id: string;
  publicTrackId: string | null;
  name: string;
  country: string | null;
  city: string | null;
  status: string | null;
  distanceM: number;
}

export interface CreatedStand {
  id: string;
  code: string;
  topic: string;
  expiresAt: string;
}

export interface JoinedStand {
  id: string;
  topic: string;
  ownerUsername: string | null;
  trackName: string | null;
  expiresAt: string;
}

export interface CloudApi {
  profile: {
    getMine(): Promise<MyProfile>;
    setUsername(name: string): Promise<string>;
    setPublic(on: boolean): Promise<boolean>;
  };
  tracks: {
    nearest(lat: number, lon: number, radiusM?: number): Promise<NearTrack[]>;
    /** Publishes one of my circuits to the catalogue; `duplicate` returns the existing public id. */
    publish(trackId: string): Promise<{ publicTrackId: string; status: 'created' | 'duplicate' }>;
  };
  leaderboard: {
    get(a: {
      trackId: string;
      scope?: LeaderboardScope;
      period?: LeaderboardPeriod;
      kartType?: string | null;
      limit?: number;
      offset?: number;
    }): Promise<LeaderboardRow[]>;
    rentalKarts(trackId: string, period?: LeaderboardPeriod): Promise<RentalKartRow[]>;
  };
  friends: {
    list(): Promise<Friend[]>;
    request(username: string): Promise<'pending' | 'accepted'>;
    respond(userId: string, accept: boolean): Promise<void>;
    remove(userId: string): Promise<void>;
    block(userId: string): Promise<void>;
    unblock(userId: string): Promise<void>;
    search(prefix: string): Promise<{ username: string; avatarPath: string | null }[]>;
  };
  stand: {
    create(sessionId?: string | null, trackName?: string | null): Promise<CreatedStand>;
    /** `null` = unknown, expired, ended, blocked or wrong code (the server does not say which). */
    join(code: string): Promise<JoinedStand | null>;
    leave(id: string): Promise<void>;
    end(id: string): Promise<void>;
    kick(id: string, userId: string): Promise<void>;
  };
}

// ---------------------------------------------------------------- implementation
type Row = Record<string, unknown>;

export function createCloudApi(client: SupabaseClient): CloudApi {
  async function rpc<T>(name: string, args?: Record<string, unknown>): Promise<T> {
    let res: { data: unknown; error: unknown };
    try {
      res = await client.rpc(name, args);
    } catch (e) {
      throw toCloudError(e);
    }
    if (res.error) throw toCloudError(res.error);
    return res.data as T;
  }
  const rows = async (name: string, args?: Record<string, unknown>) =>
    (await rpc<Row[] | null>(name, args)) ?? [];
  const str = (v: unknown) => (v == null ? null : String(v));

  return {
    profile: {
      async getMine() {
        const { data: s } = await client.auth.getSession();
        const uid = s.session?.user.id;
        if (!uid) throw new CloudError('auth');
        let res: { data: unknown; error: unknown };
        try {
          res = await client
            .from('profiles')
            .select('username, is_public, avatar_path')
            .eq('id', uid)
            .maybeSingle();
        } catch (e) {
          throw toCloudError(e);
        }
        if (res.error) throw toCloudError(res.error);
        const r = (res.data ?? {}) as Row;
        return {
          username: str(r.username),
          isPublic: r.is_public === true,
          avatarPath: str(r.avatar_path),
        };
      },
      setUsername: (name) => rpc<string>('set_username', { p_username: name }),
      setPublic: (on) => rpc<boolean>('set_profile_visibility', { p_public: on }),
    },

    tracks: {
      async nearest(lat, lon, radiusM = 3000) {
        const r = await rows('nearest_tracks', { p_lat: lat, p_lon: lon, p_radius_m: radiusM });
        return r.map((x) => ({
          kind: x.kind as 'own' | 'public',
          id: String(x.id),
          publicTrackId: str(x.public_track_id),
          name: String(x.name),
          country: str(x.country),
          city: str(x.city),
          status: str(x.status),
          distanceM: Number(x.distance_m),
        }));
      },
      async publish(trackId) {
        const r = await rpc<{ public_track_id: string; status: 'created' | 'duplicate' }>(
          'publish_track',
          { p_track_id: trackId },
        );
        return { publicTrackId: r.public_track_id, status: r.status };
      },
    },

    leaderboard: {
      async get(a) {
        const r = await rows('get_leaderboard', {
          p_track: a.trackId,
          p_scope: a.scope ?? 'all',
          p_period: a.period ?? 'all',
          p_kart_type: a.kartType ?? null,
          p_limit: a.limit ?? 50,
          p_offset: a.offset ?? 0,
        });
        return r.map((x) => ({
          rank: Number(x.rank),
          username: String(x.username),
          timeMs: Number(x.time_ms),
          kartType: str(x.kart_type),
          drivenAt: String(x.driven_at),
          isMe: x.is_me === true,
          isFriend: x.is_friend === true,
        }));
      },
      async rentalKarts(trackId, period = 'all') {
        const r = await rows('get_rental_kart_ranking', { p_track: trackId, p_period: period });
        return r.map((x) => ({
          rentalNumber: String(x.rental_number),
          drivers: Number(x.drivers),
          laps: Number(x.laps),
          bestTimeMs: Number(x.best_time_ms),
          medianBestMs: Number(x.median_best_ms),
        }));
      },
    },

    friends: {
      async list() {
        const r = await rows('list_friends');
        return r.map((x) => ({
          userId: String(x.user_id),
          username: str(x.username),
          avatarPath: str(x.avatar_path),
          status: x.status as Friend['status'],
          direction: x.direction as FriendDirection,
          since: String(x.since),
        }));
      },
      request: (username) =>
        rpc<'pending' | 'accepted'>('request_friend', { p_username: username }),
      async respond(userId, accept) {
        await rpc('respond_friend_request', { p_user: userId, p_accept: accept });
      },
      async remove(userId) {
        await rpc('remove_friend', { p_user: userId });
      },
      async block(userId) {
        await rpc('block_user', { p_user: userId });
      },
      async unblock(userId) {
        await rpc('unblock_user', { p_user: userId });
      },
      async search(prefix) {
        const r = await rows('search_public_profiles', { p_prefix: prefix, p_limit: 20 });
        return r.map((x) => ({ username: String(x.username), avatarPath: str(x.avatar_path) }));
      },
    },

    stand: {
      async create(sessionId = null, trackName = null) {
        const r = await rows('create_live_session', {
          p_session_id: sessionId,
          p_track_name: trackName,
        });
        const x = r[0];
        if (!x) throw new CloudError('unknown', 'no stand session returned');
        return {
          id: String(x.id),
          code: String(x.code),
          topic: String(x.topic),
          expiresAt: String(x.expires_at),
        };
      },
      async join(code) {
        const r = await rows('join_live_session', { p_code: code });
        const x = r[0];
        if (!x) return null;
        return {
          id: String(x.id),
          topic: String(x.topic),
          ownerUsername: str(x.owner_username),
          trackName: str(x.track_name),
          expiresAt: String(x.expires_at),
        };
      },
      async leave(id) {
        await rpc('leave_live_session', { p_id: id });
      },
      async end(id) {
        await rpc('end_live_session', { p_id: id });
      },
      async kick(id, userId) {
        await rpc('kick_live_member', { p_id: id, p_user: userId });
      },
    },
  };
}
