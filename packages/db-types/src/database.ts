// GÉNÉRÉ par packages/db-types/scripts/gen-types.mjs — ne pas modifier à la main.
// Source : schéma `public` après toutes les migrations de supabase/migrations/.
// Pour regénérer : `npm run gen -w @chrono/db-types` (CI : `npm run gen:check -w @chrono/db-types`).
//
// Rappels : `public_tracks` n'est lisible qu'en nommant les colonnes (jamais `select *`) et
// `created_by` / `source_track_id` n'y sont pas accessibles ; `sessions.trace_*` n'est écrit que par
// `attach_trace` ; `profiles.username / is_public / avatar_path` que par leurs RPC.

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  public: {
    Tables: {
      devices: {
        Row: {
          user_id: string;
          id: string;
          serial: string;
          name: string | null;
          hw_rev: number | null;
          fw_version: string | null;
          protocol_version: number | null;
          features: number | null;
          last_seen_at: number | null;
          created_at: string;
          updated_at: number;
          deleted_at: number | null;
          server_updated_at: string;
        };
        Insert: {
          user_id?: string;
          id: string;
          serial: string;
          name?: string | null;
          hw_rev?: number | null;
          fw_version?: string | null;
          protocol_version?: number | null;
          features?: number | null;
          last_seen_at?: number | null;
          created_at?: string;
          updated_at: number;
          deleted_at?: number | null;
          server_updated_at?: string;
        };
        Update: {
          user_id?: string;
          id?: string;
          serial?: string;
          name?: string | null;
          hw_rev?: number | null;
          fw_version?: string | null;
          protocol_version?: number | null;
          features?: number | null;
          last_seen_at?: number | null;
          created_at?: string;
          updated_at?: number;
          deleted_at?: number | null;
          server_updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'devices_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'auth.users';
            referencedColumns: ['id'];
          },
        ];
      };
      friendships: {
        Row: {
          user_low: string;
          user_high: string;
          requested_by: string;
          status: string;
          blocked_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          user_low: string;
          user_high: string;
          requested_by: string;
          status: string;
          blocked_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          user_low?: string;
          user_high?: string;
          requested_by?: string;
          status?: string;
          blocked_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'friendships_user_high_fkey';
            columns: ['user_high'];
            isOneToOne: false;
            referencedRelation: 'auth.users';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'friendships_user_low_fkey';
            columns: ['user_low'];
            isOneToOne: false;
            referencedRelation: 'auth.users';
            referencedColumns: ['id'];
          },
        ];
      };
      karts: {
        Row: {
          user_id: string;
          id: string;
          data: Json;
          updated_at: number;
          deleted_at: number | null;
          server_updated_at: string;
          created_at: string;
          name: string | null;
          kind: string;
          kart_type: string | null;
          rental_number: string | null;
          center_track_id: string | null;
        };
        Insert: {
          user_id?: string;
          id: string;
          data: Json;
          updated_at: number;
          deleted_at?: number | null;
          server_updated_at?: string;
          created_at?: string;
          name?: string | null;
          kind?: string;
          kart_type?: string | null;
          rental_number?: string | null;
          center_track_id?: string | null;
        };
        Update: {
          user_id?: string;
          id?: string;
          data?: Json;
          updated_at?: number;
          deleted_at?: number | null;
          server_updated_at?: string;
          created_at?: string;
          name?: string | null;
          kind?: string;
          kart_type?: string | null;
          rental_number?: string | null;
          center_track_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'karts_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'auth.users';
            referencedColumns: ['id'];
          },
        ];
      };
      lap_verifications: {
        Row: {
          id: string;
          user_id: string;
          session_id: string;
          lap_n: number;
          public_track_id: string;
          geometry_version: number;
          status: string;
          reason: string | null;
          time_ms: number | null;
          client_time_ms: number | null;
          sector_ms: number[] | null;
          kart_type: string;
          rental_number: string | null;
          driven_at: string;
          trace_sha256: string;
          algo_version: string;
          verified_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          session_id: string;
          lap_n: number;
          public_track_id: string;
          geometry_version: number;
          status: string;
          reason?: string | null;
          time_ms?: number | null;
          client_time_ms?: number | null;
          sector_ms?: number[] | null;
          kart_type?: string;
          rental_number?: string | null;
          driven_at: string;
          trace_sha256: string;
          algo_version: string;
          verified_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          session_id?: string;
          lap_n?: number;
          public_track_id?: string;
          geometry_version?: number;
          status?: string;
          reason?: string | null;
          time_ms?: number | null;
          client_time_ms?: number | null;
          sector_ms?: number[] | null;
          kart_type?: string;
          rental_number?: string | null;
          driven_at?: string;
          trace_sha256?: string;
          algo_version?: string;
          verified_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'lap_verifications_public_track_id_fkey';
            columns: ['public_track_id'];
            isOneToOne: false;
            referencedRelation: 'public_tracks';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'lap_verifications_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'auth.users';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'lap_verifications_user_id_session_id_fkey';
            columns: ['user_id', 'session_id'];
            isOneToOne: false;
            referencedRelation: 'sessions';
            referencedColumns: ['user_id', 'id'];
          },
        ];
      };
      laps: {
        Row: {
          user_id: string;
          session_id: string;
          n: number;
          data: Json;
          time_ms: number | null;
          distance_m: number | null;
          sector_ms: number[] | null;
          max_speed: number | null;
          min_speed: number | null;
          valid: boolean;
          start_t: number | null;
          end_t: number | null;
          fix_start: number | null;
          fix_end: number | null;
        };
        Insert: {
          user_id?: string;
          session_id: string;
          n: number;
          data: Json;
          time_ms?: number | null;
          distance_m?: number | null;
          sector_ms?: number[] | null;
          max_speed?: number | null;
          min_speed?: number | null;
          valid?: boolean;
          start_t?: number | null;
          end_t?: number | null;
          fix_start?: number | null;
          fix_end?: number | null;
        };
        Update: {
          user_id?: string;
          session_id?: string;
          n?: number;
          data?: Json;
          time_ms?: number | null;
          distance_m?: number | null;
          sector_ms?: number[] | null;
          max_speed?: number | null;
          min_speed?: number | null;
          valid?: boolean;
          start_t?: number | null;
          end_t?: number | null;
          fix_start?: number | null;
          fix_end?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: 'laps_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'auth.users';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'laps_user_id_session_id_fkey';
            columns: ['user_id', 'session_id'];
            isOneToOne: false;
            referencedRelation: 'sessions';
            referencedColumns: ['user_id', 'id'];
          },
        ];
      };
      live_session_members: {
        Row: { live_session_id: string; user_id: string; joined_at: string };
        Insert: { live_session_id: string; user_id: string; joined_at?: string };
        Update: { live_session_id?: string; user_id?: string; joined_at?: string };
        Relationships: [
          {
            foreignKeyName: 'live_session_members_live_session_id_fkey';
            columns: ['live_session_id'];
            isOneToOne: false;
            referencedRelation: 'live_sessions';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'live_session_members_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'auth.users';
            referencedColumns: ['id'];
          },
        ];
      };
      live_sessions: {
        Row: {
          id: string;
          owner_id: string;
          code: string;
          session_id: string | null;
          track_name: string | null;
          status: string;
          max_members: number;
          created_at: string;
          expires_at: string;
          ended_at: string | null;
        };
        Insert: {
          id?: string;
          owner_id: string;
          code: string;
          session_id?: string | null;
          track_name?: string | null;
          status?: string;
          max_members?: number;
          created_at?: string;
          expires_at?: string;
          ended_at?: string | null;
        };
        Update: {
          id?: string;
          owner_id?: string;
          code?: string;
          session_id?: string | null;
          track_name?: string | null;
          status?: string;
          max_members?: number;
          created_at?: string;
          expires_at?: string;
          ended_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'live_sessions_owner_id_fkey';
            columns: ['owner_id'];
            isOneToOne: false;
            referencedRelation: 'auth.users';
            referencedColumns: ['id'];
          },
        ];
      };
      profiles: {
        Row: {
          id: string;
          first_name: string;
          level: string | null;
          kart_type: string | null;
          category: string;
          units: string;
          updated_at: number;
          server_updated_at: string;
          language: string;
          username: string | null;
          is_public: boolean;
          avatar_path: string | null;
          created_at: string;
        };
        Insert: {
          id: string;
          first_name?: string;
          level?: string | null;
          kart_type?: string | null;
          category?: string;
          units?: string;
          updated_at?: number;
          server_updated_at?: string;
          language?: string;
          username?: string | null;
          is_public?: boolean;
          avatar_path?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          first_name?: string;
          level?: string | null;
          kart_type?: string | null;
          category?: string;
          units?: string;
          updated_at?: number;
          server_updated_at?: string;
          language?: string;
          username?: string | null;
          is_public?: boolean;
          avatar_path?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'profiles_id_fkey';
            columns: ['id'];
            isOneToOne: true;
            referencedRelation: 'auth.users';
            referencedColumns: ['id'];
          },
        ];
      };
      public_tracks: {
        Row: {
          id: string;
          name: string;
          country: string | null;
          city: string | null;
          start_line: unknown;
          split_lines: unknown | null;
          outline: unknown | null;
          anchor: unknown;
          direction: number;
          length_m: number | null;
          track: Json;
          status: string;
          geometry_version: number;
          created_by: string | null;
          source_track_id: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          country?: string | null;
          city?: string | null;
          start_line: unknown;
          split_lines?: unknown | null;
          outline?: unknown | null;
          anchor: unknown;
          direction: number;
          length_m?: number | null;
          track: Json;
          status?: string;
          geometry_version?: number;
          created_by?: string | null;
          source_track_id?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          country?: string | null;
          city?: string | null;
          start_line?: unknown;
          split_lines?: unknown | null;
          outline?: unknown | null;
          anchor?: unknown;
          direction?: number;
          length_m?: number | null;
          track?: Json;
          status?: string;
          geometry_version?: number;
          created_by?: string | null;
          source_track_id?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'public_tracks_created_by_fkey';
            columns: ['created_by'];
            isOneToOne: false;
            referencedRelation: 'auth.users';
            referencedColumns: ['id'];
          },
        ];
      };
      sessions: {
        Row: {
          user_id: string;
          id: string;
          track_id: string | null;
          started_at: number;
          summary: Json;
          fixes_gz: string | null;
          imu_gz: string | null;
          updated_at: number;
          deleted_at: number | null;
          server_updated_at: string;
          created_at: string;
          name: string | null;
          started_on: string | null;
          ended_at: number | null;
          source: string | null;
          lap_count: number | null;
          best_lap_ms: number | null;
          theoretical_best_ms: number | null;
          consistency: number | null;
          setup: Json | null;
          kart_id: string | null;
          weather: string | null;
          air_temp_c: number | null;
          track_temp_c: number | null;
          notes: string | null;
          device_id: string | null;
          gps_rate_hz: number | null;
          gps_quality: string | null;
          gps_hacc_median_m: number | null;
          trace_path: string | null;
          trace_format: string | null;
          trace_bytes: number | null;
          trace_sha256: string | null;
          trace_fix_count: number | null;
          trace_imu_count: number | null;
          trace_uploaded_at: string | null;
        };
        Insert: {
          user_id?: string;
          id: string;
          track_id?: string | null;
          started_at: number;
          summary: Json;
          fixes_gz?: string | null;
          imu_gz?: string | null;
          updated_at: number;
          deleted_at?: number | null;
          server_updated_at?: string;
          created_at?: string;
          name?: string | null;
          started_on?: string | null;
          ended_at?: number | null;
          source?: string | null;
          lap_count?: number | null;
          best_lap_ms?: number | null;
          theoretical_best_ms?: number | null;
          consistency?: number | null;
          setup?: Json | null;
          kart_id?: string | null;
          weather?: string | null;
          air_temp_c?: number | null;
          track_temp_c?: number | null;
          notes?: string | null;
          device_id?: string | null;
          gps_rate_hz?: number | null;
          gps_quality?: string | null;
          gps_hacc_median_m?: number | null;
          trace_path?: string | null;
          trace_format?: string | null;
          trace_bytes?: number | null;
          trace_sha256?: string | null;
          trace_fix_count?: number | null;
          trace_imu_count?: number | null;
          trace_uploaded_at?: string | null;
        };
        Update: {
          user_id?: string;
          id?: string;
          track_id?: string | null;
          started_at?: number;
          summary?: Json;
          fixes_gz?: string | null;
          imu_gz?: string | null;
          updated_at?: number;
          deleted_at?: number | null;
          server_updated_at?: string;
          created_at?: string;
          name?: string | null;
          started_on?: string | null;
          ended_at?: number | null;
          source?: string | null;
          lap_count?: number | null;
          best_lap_ms?: number | null;
          theoretical_best_ms?: number | null;
          consistency?: number | null;
          setup?: Json | null;
          kart_id?: string | null;
          weather?: string | null;
          air_temp_c?: number | null;
          track_temp_c?: number | null;
          notes?: string | null;
          device_id?: string | null;
          gps_rate_hz?: number | null;
          gps_quality?: string | null;
          gps_hacc_median_m?: number | null;
          trace_path?: string | null;
          trace_format?: string | null;
          trace_bytes?: number | null;
          trace_sha256?: string | null;
          trace_fix_count?: number | null;
          trace_imu_count?: number | null;
          trace_uploaded_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'sessions_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'auth.users';
            referencedColumns: ['id'];
          },
        ];
      };
      setup_presets: {
        Row: {
          user_id: string;
          id: string;
          name: string;
          kart_id: string | null;
          values: Json;
          created_at: string;
          updated_at: number;
          deleted_at: number | null;
          server_updated_at: string;
        };
        Insert: {
          user_id?: string;
          id: string;
          name: string;
          kart_id?: string | null;
          values?: Json;
          created_at?: string;
          updated_at: number;
          deleted_at?: number | null;
          server_updated_at?: string;
        };
        Update: {
          user_id?: string;
          id?: string;
          name?: string;
          kart_id?: string | null;
          values?: Json;
          created_at?: string;
          updated_at?: number;
          deleted_at?: number | null;
          server_updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'setup_presets_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'auth.users';
            referencedColumns: ['id'];
          },
        ];
      };
      setups: {
        Row: {
          user_id: string;
          session_id: string;
          data: Json;
          updated_at: number;
          server_updated_at: string;
        };
        Insert: {
          user_id?: string;
          session_id: string;
          data: Json;
          updated_at: number;
          server_updated_at?: string;
        };
        Update: {
          user_id?: string;
          session_id?: string;
          data?: Json;
          updated_at?: number;
          server_updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'setups_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'auth.users';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'setups_user_id_session_id_fkey';
            columns: ['user_id', 'session_id'];
            isOneToOne: true;
            referencedRelation: 'sessions';
            referencedColumns: ['user_id', 'id'];
          },
        ];
      };
      tracks: {
        Row: {
          user_id: string;
          id: string;
          data: Json;
          updated_at: number;
          deleted_at: number | null;
          server_updated_at: string;
          created_at: string;
          name: string | null;
          country: string | null;
          city: string | null;
          source: string | null;
          direction: number | null;
          length_m: number | null;
          start_line: unknown | null;
          split_lines: unknown | null;
          outline: unknown | null;
          anchor: unknown | null;
          public_track_id: string | null;
        };
        Insert: {
          user_id?: string;
          id: string;
          data: Json;
          updated_at: number;
          deleted_at?: number | null;
          server_updated_at?: string;
          created_at?: string;
          name?: string | null;
          country?: string | null;
          city?: string | null;
          source?: string | null;
          direction?: number | null;
          length_m?: number | null;
          start_line?: unknown | null;
          split_lines?: unknown | null;
          outline?: unknown | null;
          anchor?: unknown | null;
          public_track_id?: string | null;
        };
        Update: {
          user_id?: string;
          id?: string;
          data?: Json;
          updated_at?: number;
          deleted_at?: number | null;
          server_updated_at?: string;
          created_at?: string;
          name?: string | null;
          country?: string | null;
          city?: string | null;
          source?: string | null;
          direction?: number | null;
          length_m?: number | null;
          start_line?: unknown | null;
          split_lines?: unknown | null;
          outline?: unknown | null;
          anchor?: unknown | null;
          public_track_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'tracks_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'auth.users';
            referencedColumns: ['id'];
          },
        ];
      };
    };
    Views: { [_ in never]: never };
    Functions: {
      api_hit_rate_limit: {
        Args: { p_user_id: string; p_action: string; p_max: number; p_window_seconds: number };
        Returns: boolean;
      };
      attach_trace: {
        Args: {
          p_session_id: string;
          p_sha256: string;
          p_bytes: number;
          p_fix_count: number;
          p_imu_count?: number;
          p_format?: string;
        };
        Returns: string;
      };
      block_user: { Args: { p_user: string }; Returns: undefined };
      create_live_session: {
        Args: { p_session_id?: string; p_track_name?: string };
        Returns: { id: string; code: string; topic: string; expires_at: string }[];
      };
      delete_my_account: { Args: Record<PropertyKey, never>; Returns: undefined };
      end_live_session: { Args: { p_id: string }; Returns: undefined };
      export_friendships: { Args: { p_user: string }; Returns: unknown[] };
      gc_ack_deletions: { Args: { p_ok: number[]; p_failed?: Json }; Returns: undefined };
      gc_claim_deletions: {
        Args: { p_limit?: number };
        Returns: { id: number; bucket: string; path: string }[];
      };
      gc_enqueue_orphans: { Args: Record<PropertyKey, never>; Returns: number };
      get_leaderboard: {
        Args: {
          p_track: string;
          p_scope?: string;
          p_period?: string;
          p_kart_type?: string;
          p_limit?: number;
          p_offset?: number;
        };
        Returns: {
          rank: number;
          username: string;
          time_ms: number;
          kart_type: string;
          driven_at: string;
          is_me: boolean;
          is_friend: boolean;
        }[];
      };
      get_rental_kart_ranking: {
        Args: { p_track: string; p_period?: string };
        Returns: {
          rental_number: string;
          drivers: number;
          laps: number;
          best_time_ms: number;
          median_best_ms: number;
        }[];
      };
      join_live_session: {
        Args: { p_code: string };
        Returns: {
          id: string;
          topic: string;
          owner_username: string;
          track_name: string;
          expires_at: string;
        }[];
      };
      kick_live_member: { Args: { p_id: string; p_user: string }; Returns: undefined };
      leave_live_session: { Args: { p_id: string }; Returns: undefined };
      list_friends: {
        Args: Record<PropertyKey, never>;
        Returns: {
          user_id: string;
          username: string;
          avatar_path: string;
          status: string;
          direction: string;
          since: string;
        }[];
      };
      nearest_tracks: {
        Args: { p_lat: number; p_lon: number; p_radius_m?: number };
        Returns: {
          kind: string;
          id: string;
          public_track_id: string;
          name: string;
          country: string;
          city: string;
          status: string;
          distance_m: number;
        }[];
      };
      publish_track: { Args: { p_track_id: string }; Returns: Json };
      record_verifications: {
        Args: { p_user: string; p_session: string; p_rows: Json };
        Returns: number;
      };
      remove_friend: { Args: { p_user: string }; Returns: undefined };
      request_friend: { Args: { p_username: string }; Returns: string };
      respond_friend_request: { Args: { p_user: string; p_accept: boolean }; Returns: undefined };
      search_public_profiles: {
        Args: { p_prefix: string; p_limit?: number };
        Returns: { username: string; avatar_path: string }[];
      };
      set_avatar: { Args: { p_path: string }; Returns: string };
      set_profile_visibility: { Args: { p_public: boolean }; Returns: boolean };
      set_username: { Args: { p_username: string }; Returns: string };
      sync_pull: { Args: { p_cursors?: Json; p_limit?: number }; Returns: Json };
      sync_push: { Args: { p_changes: Json }; Returns: Json };
      sync_upsert: {
        Args: {
          entity: string;
          row_id: string;
          payload: Json;
          row_updated_at: number;
          row_deleted_at?: number;
        };
        Returns: boolean;
      };
      unblock_user: { Args: { p_user: string }; Returns: undefined };
    };
    Enums: { [_ in never]: never };
    CompositeTypes: { [_ in never]: never };
  };
};

type DefaultSchema = Database['public'];

export type Tables<T extends keyof DefaultSchema['Tables']> = DefaultSchema['Tables'][T]['Row'];
export type TablesInsert<T extends keyof DefaultSchema['Tables']> =
  DefaultSchema['Tables'][T]['Insert'];
export type TablesUpdate<T extends keyof DefaultSchema['Tables']> =
  DefaultSchema['Tables'][T]['Update'];
export type Functions<T extends keyof DefaultSchema['Functions']> = DefaultSchema['Functions'][T];
