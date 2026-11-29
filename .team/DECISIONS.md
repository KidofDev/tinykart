# Décisions

- 2026-11-29 — Branche `rebuild` créée depuis `main` ; firmware importé de `kartbox` dans `firmware/` (ESP32 → `firmware/legacy-esp32/`) : `main` reste intact pour GitHub Pages.
- 2026-11-29 — PWA déplacée dans `legacy/pwa/` (référence de la logique validée), `kartbox.zip` retiré : doublon binaire.
- 2026-11-29 — TWA `android/` de `kartbox` non importée : remplacée par l'appli Expo ; on garde seulement le package `io.github.kidofdev.chronokart` pour mettre à jour la fiche Play existante.
- 2026-11-29 — `.gitignore` strict (keystore, mots de passe, android/, ios/) : un keystore et son mot de passe traînent en local dans `android/`.
- 2026-11-29 — L'appli native doit rester compatible avec la trame BLE v0 (20 o) : des boîtiers sont peut-être déjà flashés.
- 2026-11-29 — Stack : Expo SDK 58 (dernière stable vérifiée sur npm), RN 0.88, React 19.3, expo-router : stack par défaut de la mission, rien dans la PWA ne justifie de la garder.
- 2026-11-29 — npm workspaces (pas pnpm) : pnpm absent de la machine, Expo gère npm workspaces sans config.
- 2026-11-29 — TypeScript ~6.0.3 et non 7.0 : typescript-eslint 8 exige TS < 6.1 ; c'est aussi la version du template SDK 58.
- 2026-11-29 — Tests des paquets avec Jest 30 + @swc/jest (indépendant de la version de TS), appli avec jest-expo.
- 2026-11-29 — Contrats écrits en vrais fichiers TS compilables (stubs `todo()`), pas seulement en markdown : les agents codent en parallèle contre des types vérifiés.
- 2026-11-29 — i18n : un fichier JSON par espace de noms et par langue, chaque espace a un seul propriétaire : évite les conflits de merge.
- 2026-11-29 — Protocole BLE v1 rétrocompatible : 0002/0004 inchangés, ajout 0005 info + 0006 IMU, commandes à opcode ≥ 0xA0 sur 0003 (v0 = 2 octets).
- 2026-11-29 — Identifiants : Android `io.github.kidofdev.chronokart` (même package que la TWA, versionCode 2), iOS même bundle id.
- 2026-11-29 — Builds : EAS cloud et non `--local` : `eas build --local` ne marche pas sous Windows et l'iOS exige macOS.
- 2026-11-29 — Équipe lancée en sous-agents Claude Code (un worktree + une branche chacun) au lieu d'onglets herdr : la session du lead ne tourne pas dans herdr (HERDR_ENV absent, serveur arrêté) et herdr interdit le pilotage depuis l'extérieur. Script prêt : `.team/scripts/launch-herdr.sh`.
- 2026-11-29 — Branches d'agents nommées `rebuild-<rôle>` et non `rebuild/<rôle>` : git refuse `rebuild/x` quand la branche `rebuild` existe.
- 2026-11-29 — `node_modules` partagé entre worktrees par jonctions NTFS (`.team/scripts/link-node-modules.ps1`) : 14 Go libres seulement ; les agents n'installent rien, le lead pré-installe.
- 2026-11-29 — Agent `qa` lancé après la première vague de merges : rien à tester avant.
