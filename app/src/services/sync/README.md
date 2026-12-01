# Synchro cloud (Supabase) — fonctionnement et conflits

Synchro **hors ligne d'abord** : le téléphone reste la source de vérité de l'affichage, le cloud est
une sauvegarde partagée entre appareils. Sans backend configuré (`EXPO_PUBLIC_SUPABASE_*` absents),
`getSyncService()` renvoie le service désactivé : aucune requête, aucune file.

## Fichiers

| Fichier      | Rôle                                                                                                           |
| ------------ | -------------------------------------------------------------------------------------------------------------- |
| `index.ts`   | Choix Supabase / désactivé, hôte (AppState, profil des réglages, fichier d'export), branchement du codec CKT1. |
| `engine.ts`  | Moteur (`SyncService`) : file, push par lots, pull par curseurs, traces, statut, import, export.               |
| `backend.ts` | Transport Supabase : `sync_push`, `sync_pull`, Storage `traces`, `attach_trace`. Erreurs → `SyncError`.        |
| `local.ts`   | Côté SQLite : `sync_outbox`, `sync_uploaded`, `sync_meta`, `sync_traces`, construction des envois, LWW.        |
| `traces.ts`  | Interface `TraceCodec` + adaptateur `@chrono/trace-format` (CKT1). Sans codec, les traces restent en file.     |

## Flux (protocole v2, `docs/backend/DATA_MODEL.md` §3.2)

1. **Écriture locale** : le repo met à jour `updated_at` (ms client) et appelle `markDirty` ; une entrée
   par objet dans `sync_outbox` (dernière opération gagnante), envoi programmé 5 s plus tard.
2. **Push** : lots de ≤ 100 éléments (≤ 700 Ko) par `sync_push`, un statut par élément.
   `applied`/`stale` → retiré de la file ; `rejected` `invalid`/`unknown_entity` → abandonné ;
   autres refus (`clock_skew`, `quota_exceeded`, `too_large`) → réessayé (5 fois max). Lot refusé en bloc
   → renvoi élément par élément. Erreur réseau : arrêt, statut `offline`.
3. **Pull** : un appel `sync_pull` pour toutes les entités, curseurs `(server_updated_at, id)` par entité
   gardés dans `sync_meta.cursors` ; `has_more` → page suivante ; `reset_required` (curseur > 30 jours)
   → curseurs effacés et rechargement complet (le LWW garde les données locales plus récentes).
   Les entités inconnues (`device`, `setup_preset`) sont ignorées pour l'instant.
4. **Traces** : après le pull. Envoi = fichier CKT1 dans `traces/<uid>/<session>.ckt` puis `attach_trace`
   (une fois par nombre de points). Téléchargement quand une session tirée porte une trace et que ce
   téléphone n'a aucun point (même si la ligne n'est pas plus récente : `attach_trace` ne change pas
   `updated_at`) ; SHA-256 vérifié. Reprise à chaque tour, 5 essais. Option « Wi-Fi seulement »
   (`setWifiOnly`, nécessite `host.isUnmetered`).
5. **Déclencheurs** : retour au premier plan, connexion, 5 s après une écriture, toutes les 5 min,
   « Synchroniser maintenant ». **Jamais pendant une session Live.**

## Règle de conflit : dernier modifié gagne (LWW)

- Version d'une ligne = `updated_at` client (ms). Une suppression est une **tombe** : la ligne reste
  avec `deleted_at` (= `updated_at`), son contenu est effacé côté serveur (migration
  `20261130000100_sync_tombstones.sql` : plus de trace GPS, de tours ni de réglage).
- **Serveur** (`sync_push` / `sync_upsert`) : une écriture n'est acceptée que si son `updated_at` est
  **strictement** plus récent que celui stocké. Une tombe plus récente gagne donc sur une édition
  plus ancienne, et une édition plus récente « ressuscite » une ligne supprimée avant elle.
- **Client** (`remoteWins`) : la version distante remplace la locale seulement si elle est
  strictement plus récente. À égalité, rien ne bouge (c'est en pratique la même version, souvent
  l'écho de notre propre envoi ; cela évite de re-télécharger les traces). Une ligne locale encore
  en file et plus récente gagne et sera poussée.
- Une tombe distante supprime la ligne locale (session : tours, points GPS, IMU) si elle est plus
  récente ; sinon la ligne locale gagne et sera renvoyée.
- Les points GPS bruts (GPS + IMU) ne passent plus par les RPC : fichier CKT1 envoyé **une fois**, renvoyé
  seulement si le nombre de points change. Un renommage ou un réglage n'envoie que le résumé et les tours.
- Circuit supprimé : les sessions détachées (`track_id = NULL`) sont re-marquées et repartent.
- Circuits intégrés (`source = 'builtin'`) : jamais envoyés.

Limites connues :

- Deux téléphones qui modifient le même objet hors ligne : le plus récent selon leurs horloges
  gagne en entier (pas de fusion champ à champ). Acceptable pour des sessions et réglages édités
  rarement, et documenté ici.
- Les unités (`km/h` / `mph`) voyagent avec le profil : elles ne partent que lorsque le profil
  pilote change.

## Comptes

- `sync_meta.owner` mémorise le compte propriétaire de l'état local. Si un **autre** compte se
  connecte, file, marqueurs et curseurs sont remis à zéro (les données locales restent).
- `deleteAccount()` : RPC `delete_my_account` (cascade de toutes les tables), déconnexion, puis
  remise à zéro de l'état de synchro local. Les sessions restent sur le téléphone.
- « Tout effacer » (Réglages) vide aussi l'état de synchro : connecté, le cloud re-télécharge tout
  à la synchro suivante (c'est une sauvegarde).

## Import après création du compte

`localOnlyCount()` compte les sessions et circuits sans marqueur `sync_uploaded`. `importLocal`
envoie le profil, puis circuits, karts et sessions (avec leurs points) un par un, en marquant
chaque élément envoyé : en cas de coupure, il **reprend** là où il s'est arrêté.

## Export

`exportMyData()` lit toutes les tables du compte (RLS : uniquement les siennes) et écrit
`chrono-karting-account-AAAA-MM-JJ.json` dans le cache ; l'écran Compte le partage.
