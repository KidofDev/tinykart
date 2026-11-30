# Synchro cloud (Supabase) — fonctionnement et conflits

Synchro **hors ligne d'abord** : le téléphone reste la source de vérité de l'affichage, le cloud est
une sauvegarde partagée entre appareils. Sans backend configuré (`EXPO_PUBLIC_SUPABASE_*` absents),
`getSyncService()` renvoie le service désactivé : aucune requête, aucune file.

## Fichiers

| Fichier      | Rôle                                                                                                             |
| ------------ | ---------------------------------------------------------------------------------------------------------------- |
| `index.ts`   | Choix Supabase / désactivé, hôte (AppState, profil des réglages, fichier d'export), `setLiveActiveProbe`.        |
| `engine.ts`  | Moteur (`SyncService`) : file, push, pull, statut, import, export. Indépendant du transport.                     |
| `backend.ts` | Transport Supabase : `rpc('sync_upsert')`, pull par curseur, détail des sessions, export. Erreurs → `SyncError`. |
| `local.ts`   | Côté SQLite : `sync_outbox`, `sync_uploaded`, `sync_meta`, construction des envois, application LWW du distant.  |
| `codec.ts`   | gzip (fflate) + base64 maison pour `fixes_gz` / `imu_gz`.                                                        |

## Flux

1. **Écriture locale** : chaque repo (`data/repos.ts`) met à jour `updated_at` (horloge client, ms,
   strictement croissante dans un même lancement) puis appelle `markDirty(entity, id, op)`
   (`data/dirty.ts`). Le moteur enregistre l'entrée dans `sync_outbox` (clé `(entity, id)` : une
   seule entrée par objet, la dernière opération gagne) et programme un envoi 5 s plus tard.
   Le profil pilote (réglages) est suivi par abonnement au store `settings`.
2. **Push** : pour chaque entrée, la ligne locale est relue et envoyée par
   `sync_upsert(entity, row_id, payload, row_updated_at, row_deleted_at)`. L'entrée n'est retirée
   que si elle n'a pas été re-marquée pendant l'envoi (`queued_at` inchangé). Erreur serveur : 5
   tentatives puis l'entrée reste en file (comptée dans `pending`). Erreur réseau : arrêt, statut
   `offline`, nouvel essai au prochain déclencheur.
3. **Pull** : pour `profile`, `track`, `kart`, `session`, lignes dont
   `(server_updated_at, id)` > curseur, par pages de 200, triées. Le curseur est l'horloge **du
   serveur** (trigger), jamais celle du client : un téléphone à l'heure fausse ne rate rien.
   Les traces GPS d'une session ne sont téléchargées que si la version distante gagne.
4. **Déclencheurs** : retour au premier plan, connexion, 5 s après une écriture locale (donc après
   une session), toutes les 5 min au premier plan, bouton « Synchroniser maintenant ».
   **Jamais pendant une session Live** (phases `locating`, `learning`, `timing`, `finishing`) :
   le moteur reporte d'une minute et s'arrête entre deux éléments si une session démarre.

## Règle de conflit : dernier modifié gagne (LWW)

- Version d'une ligne = `updated_at` client (ms). Une suppression est une **tombe** : la ligne reste
  avec `deleted_at` (= `updated_at`), son contenu est effacé côté serveur (migration
  `20261130000100_sync_tombstones.sql` : plus de trace GPS, de tours ni de réglage).
- **Serveur** (`sync_upsert`) : une écriture n'est acceptée que si son `updated_at` est
  **strictement** plus récent que celui stocké. Une tombe plus récente gagne donc sur une édition
  plus ancienne, et une édition plus récente « ressuscite » une ligne supprimée avant elle.
- **Client** (`remoteWins`) : la version distante remplace la locale seulement si elle est
  strictement plus récente. À égalité, rien ne bouge (c'est en pratique la même version, souvent
  l'écho de notre propre envoi ; cela évite de re-télécharger les traces). Une ligne locale encore
  en file et plus récente gagne et sera poussée.
- Une tombe distante supprime la ligne locale (session : tours, points GPS, IMU) si elle est plus
  récente ; sinon la ligne locale gagne et sera renvoyée.
- Les points GPS bruts sont envoyés **une fois** (colonnes compactes, gzip + base64), puis
  renvoyés seulement si leur nombre change (session récupérée après un arrêt brutal). Un renommage
  ou un réglage n'envoie que le résumé et les tours ; le serveur garde les points existants.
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
