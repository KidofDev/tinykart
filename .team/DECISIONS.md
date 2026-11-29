# Décisions

- 2026-11-29 — Branche `rebuild` créée depuis `main` ; firmware importé de `kartbox` dans `firmware/` (ESP32 → `firmware/legacy-esp32/`) : `main` reste intact pour GitHub Pages.
- 2026-11-29 — PWA déplacée dans `legacy/pwa/` (référence de la logique validée), `kartbox.zip` retiré : doublon binaire.
- 2026-11-29 — TWA `android/` de `kartbox` non importée : remplacée par l'appli Expo ; on garde seulement le package `io.github.kidofdev.chronokart` pour mettre à jour la fiche Play existante.
- 2026-11-29 — `.gitignore` strict (keystore, mots de passe, android/, ios/) : un keystore et son mot de passe traînent en local dans `android/`.
- 2026-11-29 — L'appli native doit rester compatible avec la trame BLE v0 (20 o) : des boîtiers sont peut-être déjà flashés.
