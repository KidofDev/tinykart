# Brief — agent `qa` (vague 2 : tests, revue, accessibilité, performances)

Worktree `C:\Users\Quentin\Downloads\kartbox\kartbox\tinykart-qa`, branche `improve-qa` (créée depuis
`improve` après l'intégration de la vague 1). Lis d'abord `improve-common.md` puis `_common.md`.

## Périmètre
`app/.maestro/**`, tests ajoutés partout (`**/__tests__/**`, `*.test.ts(x)`), `supabase/tests/**`,
`.team/PERF.md`, `docs/QA.md`, et `.team/BUGS.md` pour les bugs, en ajout uniquement : un bug par
ligne avec gravité (bloquant, majeur, mineur), fichier:ligne, scénario et correction proposée.
**Tu ne corriges pas le code produit** : le lead dispatche les bugs. Exception : un test cassé par
une erreur triviale de test.

## Outils disponibles
- Jest (jest-expo) et @testing-library/react-native.
- **PGlite** (`@electric-sql/pglite`, à la racine) : un Postgres en WASM, sans Docker. Le lead a
  vérifié que `supabase/migrations/*.sql` s'y charge, avec un schéma `auth` minimal créé avant :
  rôles `anon` et `authenticated`, table `auth.users`, et `auth.uid()` qui lit
  `current_setting('request.jwt.claim.sub')`.
- Maestro n'est pas installé et il n'y a pas d'émulateur : les flows sont écrits et validés
  statiquement (`app/.maestro/check-testids.mjs`), puis exécutés plus tard par le propriétaire.

## À livrer
1. **Tests unitaires** (compléter ce que les agents ont fait, viser les trous) :
   - `AuthService` : erreurs vers codes, annulation silencieuse, suppression puis déconnexion,
     service hors ligne quand il n'est pas configuré.
   - `SyncService` : file hors ligne persistée, conflits LWW dans les deux sens, tombstones, import
     reprenable, aucune synchro pendant Live.
   - Machine d'états de l'onboarding : reprise, passer chaque étape, mode `whatsNew`, compte sauté
     sans backend.
2. **Test d'intrusion RLS** `supabase/tests/rls.test.mjs`, lancé par Jest ou par un script npm
   documenté. Deux utilisateurs A et B ; pour chaque table, B ne peut **ni lire, ni insérer au nom
   de A, ni modifier, ni supprimer** les lignes de A.
   - `anon` n'a accès à rien.
   - `sync_upsert` ignore une écriture plus ancienne.
   - `delete_my_account` ne supprime que l'appelant et toutes ses lignes en cascade.
   - Un appel non authentifié est refusé.
3. **E2E Maestro**, nouveaux flows :
   - onboarding complet sans compte ;
   - avec e-mail (backend local : documente `supabase start`, et indique que le flow est sauté
     sans `.env`) ;
   - reprise d'un onboarding interrompu (`stopApp` puis `launchApp` sans `clearState`) ;
   - refus de permission ;
   - création de compte puis import des sessions locales ;
   - suppression de compte ;
   - mode « Réduire les animations » (réglage système d'accessibilité via `adb shell settings put
     global animator_duration_scale 0` dans un `runScript`, ou une note) ;
   - démarrer une session en 2 taps depuis l'ouverture.

   Mets à jour les flows existants si les testID ont changé.
4. **Revue des diffs** de la vague 1 (`git log improve --oneline`, `git diff rebuild..improve`) :
   - correction ;
   - règles UX de la mission (2 taps, aucun cul-de-sac, toast « Annuler », squelettes, aides
     affichées une seule fois) ;
   - aucun secret ;
   - chrono Live jamais retardé ;
   - Reduce Motion respecté.

   Chaque problème va dans `BUGS.md`.
5. **Accessibilité** : lecteur d'écran sur tout l'onboarding (titres, ordre, libellés, progression
   annoncée), contrastes AA (étendre `design/__tests__/tokens.test.ts` si de nouvelles couleurs
   apparaissent), cibles de 44 pt (test qui parcourt les Pressable des écrans d'onboarding et
   d'auth). Rapport dans `docs/QA.md`.
6. **Performances** dans `.team/PERF.md`, avant (`rebuild`) et après (`improve`). Pas d'appareil
   disponible : mesure ce qui est mesurable.
   - Nombre de rendus React de l'écran Live par seconde en simulateur Jest, avec
     `advanceFrames` : il doit rester ≤ à avant.
   - Absence de travail sur le thread JS par image (le chrono passe par une SharedValue).
   - Coût de rendu des listes (Sessions avec 200 sessions).
   - Taille du bundle Hermes Android (`npx expo export --platform android`, comparer avant/après).
   - Utilise `design/motion/fpsProbe.ts` s'il existe, et décris le protocole sur appareil
     (Android milieu de gamme, 60 fps) pour le propriétaire.

## Critères de fin
Tout ce qui précède est écrit et commité. Les tests sont verts, ou les échecs sont des bugs réels
consignés dans BUGS.md avec le test qui les montre, marqué `test.failing` ou `skip` avec une
référence au bug. Rapport final avec le nombre de bugs par gravité.
