// Inventaire des données d'un utilisateur : source unique pour `delete-account` (vérification
// qu'il ne reste rien) et `export-data` (export complet). À tenir en phase avec DATA_MODEL.md §2 ;
// une table absente (migration pas encore appliquée) est signalée, pas ignorée en silence.
import type { SupabaseClient } from '@supabase/supabase-js';

export interface UserTable {
  table: string;
  /** Colonne(s) qui désignent le propriétaire. Plusieurs colonnes = OU. */
  columns: string[];
  /** Colonnes exportées (défaut `*`). Les blobs v1 volumineux sont remplacés par les traces. */
  select?: string;
  /** Tri stable pour la pagination de l'export. */
  orderBy: string[];
  /**
   * Filtre supplémentaire de l'export (combiné en ET avec le filtre propriétaire), au format
   * `or()` de PostgREST. Sert à ne pas révéler les blocages posés par l'autre partie.
   */
  exportFilter?: (userId: string) => string;
  /** Données de l'utilisateur mais gérées par le serveur (jamais écrites par lui). */
  serverOwned?: boolean;
}

export const USER_TABLES: UserTable[] = [
  { table: 'profiles', columns: ['id'], orderBy: ['id'] },
  { table: 'devices', columns: ['user_id'], orderBy: ['id'] },
  { table: 'karts', columns: ['user_id'], orderBy: ['id'] },
  { table: 'tracks', columns: ['user_id'], orderBy: ['id'] },
  { table: 'sessions', columns: ['user_id'], orderBy: ['id'] },
  { table: 'laps', columns: ['user_id'], orderBy: ['session_id', 'n'] },
  { table: 'setups', columns: ['user_id'], orderBy: ['session_id'] },
  { table: 'setup_presets', columns: ['user_id'], orderBy: ['id'] },
  {
    // circuits publiés au catalogue par l'utilisateur ; `created_by` passe à NULL à la suppression
    // du compte (la vérification de `delete-account` contrôle donc aussi cet effacement du lien).
    // Colonnes explicites : les géométries PostGIS (hex EWKB) n'ont pas d'intérêt dans l'export,
    // l'objet `track` contient déjà les portes en JSON.
    table: 'public_tracks',
    columns: ['created_by'],
    select:
      'id,name,country,city,direction,length_m,track,status,geometry_version,created_by,source_track_id,created_at,updated_at',
    orderBy: ['id'],
    serverOwned: true,
  },
  {
    table: 'lap_verifications',
    columns: ['user_id'],
    orderBy: ['session_id', 'lap_n'],
    serverOwned: true,
  },
  {
    table: 'friendships',
    columns: ['user_low', 'user_high'],
    orderBy: ['user_low', 'user_high'],
    // un blocage posé par l'autre personne ne doit pas apparaître dans mon export
    exportFilter: (uid) => `status.neq.blocked,blocked_by.eq.${uid}`,
  },
  { table: 'live_sessions', columns: ['owner_id'], orderBy: ['id'] },
  { table: 'live_session_members', columns: ['user_id'], orderBy: ['live_session_id'] },
];

/** Buckets Storage rangés par dossier `<user_id>/`. */
export const USER_BUCKETS = ['traces', 'avatars'] as const;
export type UserBucket = (typeof USER_BUCKETS)[number];

/** PostgREST : table ou colonne inconnue du cache de schéma. */
export function isMissingRelation(error: { code?: string; message?: string }): boolean {
  return error.code === 'PGRST205' || error.code === '42P01';
}

/** Filtre « appartient à cet utilisateur » (uid doit déjà être un UUID validé). */
export function ownerFilter(columns: string[], userId: string): string {
  return columns.map((c) => `${c}.eq.${userId}`).join(',');
}

export type Admin = Pick<SupabaseClient, 'from' | 'storage'>;
