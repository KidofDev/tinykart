# Mode stand — protocole Realtime

Le pilote roule ; un proche au stand suit ses tours en direct et lui envoie des consignes
(« BOX », « +2 tours », « pousse »). Transport : **Supabase Realtime Broadcast**, canal **privé**.
Aucun message n'est stocké (pas de table de messages, aucune position conservée).
Code partagé : `packages/stand-protocol` (`@chrono/stand-protocol`), utilisé par l'app des deux côtés.
Tables et RPC (`live_sessions`, `create_live_session`, `join_live_session`…) : `DATA_MODEL.md` §2.12, §3.7.

## 1. Canal et accès

- Topic : **`stand:<live_session_id>`** (uuid de `live_sessions.id`) ; `topicFor` / `parseTopic`.
- Canal privé : `supabase.channel(topic, { config: { private: true } })`.
- Qui peut lire et écrire : le propriétaire de la session et ses invités, tant que la session est
  `open` et non expirée (12 h). Les politiques sur `realtime.messages` appellent
  `private.can_access_stand(realtime.topic())` (migration `20261201174000_realtime_stand.sql`, testée
  par `100_realtime_stand.sql`) ; elles limitent `extension in ('broadcast','presence')`. Ne pas activer la RLS sur `realtime.messages` (déjà active).
- Les politiques sont mises en cache par connexion : un invité retiré reste connecté jusqu'à sa
  reconnexion ; la fin de session (`ended`) et l'expiration bornent ce risque.
- Invitation : code de 6 caractères `[A-HJ-NP-Z2-9]` (`CODE_RE`, `normalizeCode`) saisi au stand,
  validé par la RPC `join_live_session` (10 échecs / heure).
- La RLS ne distingue pas pilote et stand sur le canal : l'app applique `SENDERS` (qui émet quoi) et
  **ignore** tout message émis par le mauvais rôle (`acceptsEvent(receiver, event)` : un stand ne peut pas
  se faire passer pour le pilote, ni l'inverse — audit S12 ; Realtime n'autorise qu'au niveau topic + extension). Rien de sensible n'y transite (pseudo, temps de tour).

## 2. Messages

Événement Broadcast = nom ci-dessous ; payload JSON à clés courtes, **≤ 200 octets** (UTF-8),
clés inconnues refusées. Temps en **ms entiers**.

| Événement | Sens | Payload | Notes |
|---|---|---|---|
| `state` | pilote → stand | `{ n, el, last, best, run }` | `n` tour en cours (0 avant départ), `el` écoulé du tour (ms), `last`/`best` ms ou `null`, `run` 1 en piste / 0 arrêt |
| `lap` | pilote → stand | `{ n, ms, s, b, d }` | `s` secteurs (≤ 12, `null` si manqué), `b` meilleur tour, `d` écart au meilleur précédent (ms, négatif = plus rapide, `null` au 1er tour) |
| `msg` | stand → pilote | `{ id, c, t? }` | `c` ∈ `BOX`, `PLUS2`, `PUSH`, `SLOW`, `OK`, `LAST`, `TXT` ; `t` (≤ 20 caractères, sans caractère de contrôle) **obligatoire seulement avec `TXT`** ; `id` 1-8 caractères `[0-9a-z]` (`newCommandId`) |
| `ack` | pilote → stand | `{ id }` | accusé de réception d'une consigne |
| `hello` | stand → pilote | `{}` | « renvoie-moi un `state` » (arrivée ou reconnexion du stand) |
| `end` | pilote → stand | `{}` | fin de session ; le stand ferme le canal |

Libellés affichés au pilote (à traduire dans l'app) : `BOX` « Rentre au stand », `PLUS2` « +2 tours »,
`PUSH` « Pousse », `SLOW` « Ralentis », `OK` « Tout va bien », `LAST` « Dernier tour », `TXT` texte libre.

Exemples :

```json
{"event":"state","payload":{"n":3,"el":41230,"last":62010,"best":61500,"run":1}}
{"event":"lap","payload":{"n":2,"ms":61500,"s":[20000,null,21000],"b":true,"d":-510}}
{"event":"msg","payload":{"id":"k3x9a1bz","c":"BOX"}}
{"event":"ack","payload":{"id":"k3x9a1bz"}}
```

Réception : `decode(event, payload)` valide chaque message (bornes, types, taille) ; un message
invalide est **ignoré** (jamais d'exception ni d'affichage). Émission : `encode(event, payload)`
lève sur un message invalide (erreur de programmation).

## 3. Débit (plan Free : 2 M messages / mois, 200 connexions simultanées)

| Flux | Cadence | Constante |
|---|---|---|
| `state` en piste | 1 toutes les **2 s** | `STATE_INTERVAL_MS` |
| `state` à l'arrêt | 1 toutes les 30 s | `shouldSendState` |
| `lap` | 1 par tour | |
| `msg` du stand | 1 toutes les **2 s** au plus (bouton grisé entre-temps) | `STAND_MSG_MIN_INTERVAL_MS` |
| `hello` | à l'arrivée et à chaque reconnexion | |

Budget : session de 15 min ≈ 450 `state` + 15 `lap` + quelques consignes ≈ **~500 messages** par
destinataire suivi, soit environ 4 000 sessions suivies / mois pour 2 M de messages (le calcul de
`ARCHITECTURE.md` §7.3 retient ~400 par session). Un `state` n'est pas émis s'il n'y a aucun
stand connecté (présence Realtime) : cela économise l'essentiel du quota. Messages ≪ 256 Ko (limite
Realtime), taille cible ≤ 100 octets en pratique.

## 4. Fiabilité et réseau faible (circuit : 4G instable)

- **Livraison au moins une fois pour les consignes** : le stand garde chaque `msg` dans une
  `Outbox` ; il le renvoie (même `id`) **toutes les 5 s, 3 envois au plus**, tant qu'aucun `ack`
  n'est reçu. Après le 3ᵉ envoi sans accusé, le stand affiche « non reçu ».
- **Dédoublonnage côté pilote** : `Dedup` mémorise les 32 derniers `id` ; une consigne répétée est
  acquittée de nouveau (`ack`) mais **n'est affichée qu'une fois** (vibration / voix une seule fois).
- `state` et `lap` : aucune garantie, aucun renvoi. Chaque `state` est autosuffisant (dernier tour,
  meilleur tour) ; un `lap` manqué se rattrape par `last`/`best` du `state` suivant.
- **Perte de liaison** : le stand considère l'affichage **périmé** sans `state` depuis **6 s**
  (`isStale`) : valeurs grisées + « connexion perdue ». Le pilote ne dépend jamais du réseau :
  chrono, tours et enregistrement restent locaux ; les messages du stand sont un bonus.
- **Reconnexion** : en cas de coupure (`CLOSED`, `CHANNEL_ERROR`, `TIMED_OUT`), nouvelle tentative après
  `backoffMs(attempt)` : **1, 2, 4, 8, 15 s** puis 15 s, gigue ±25 % (évite que tous les clients
  reviennent ensemble) ; `attempt` repart à 0 après une reconnexion réussie. Au retour du canal :
  le stand envoie `hello`, le pilote répond par un `state` immédiat (plus le dernier `lap` s'il a
  été émis pendant la coupure), et le stand renvoie ses consignes non acquittées.
- **Jeton expiré** : au refus d'autorisation (reconnexion refusée), l'app rafraîchit la session
  Auth puis réessaie une fois ; sinon le stand affiche « session terminée ou accès retiré ».
- **Arrière-plan** : le pilote téléphone verrouillé ne garantit pas l'envoi ; la session en direct
  reste valable (12 h). Rien n'est rejoué à la reprise, sauf le `state` demandé par `hello`.
- Horloge : aucun message ne porte d'heure ; le stand date l'arrivée avec sa propre horloge.

## 5. Sécurité

- Entrées non fiables : tout payload passe par `decode` ; texte libre limité à 20 caractères, sans
  caractère de contrôle, affiché comme texte (jamais interprété).
- Aucune donnée de position, aucun identifiant utilisateur dans les messages. Le **pseudo** du pilote
  (et le nom du circuit) peut en revanche transiter dans le canal, par exemple dans la réponse de
  `join_live_session` et l'affichage du stand : donnée éphémère, jamais stockée, limitée aux membres
  de la session (à mentionner dans `docs/privacy.md`).
- La session expire seule (12 h) ; le pilote peut la terminer (`end_live_session`) et le stand
  est alors refusé à la reconnexion.
- Test d'isolation (pgTAP, après B8) : un non-membre n'obtient ni lecture ni écriture sur
  `stand:<id>` ; session `ended` ou expirée refusée.

## 6. État

- Politiques `realtime.messages` : livrées (`stand: read` / `stand: send`), 17 tests pgTAP (pilote, invité,
  étranger, anonyme, invité retiré, session expirée ou terminée, topic mal formé, extension non permise).
- Jobs cron : `live-sessions-expire` (toutes les 15 min, `private.expire_live_sessions()`) et
  `leaderboard-rebuild` (03:45 UTC), migration `20261201175000_cron_jobs_stand.sql`.
- Réglage projet à ne pas oublier (ops) : Realtime → désactiver « Allow public access », sinon les canaux
  publics restent possibles ; les clients utilisent toujours `config: { private: true }`.
- Reste côté client : écrans pilote et stand sur `@chrono/stand-protocol`.
