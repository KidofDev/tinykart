# Audit — Phase 0 (2026-11-29)

Repo: `KidofDev/tinykart` (local: `Downloads/kartbox/kartbox/tinykart`). Branches: `main`, `kartbox`.

## 1. Stack actuelle

| Élément | Branche | Stack |
|---|---|---|
| Appli « Chrono Karting » (publiée) | `main` | PWA mono-fichier : `index.html` (~41 Ko, HTML+CSS+JS vanilla), `sw.js` (cache réseau-d'abord, `VERSION=chrono-karting-v3`), `manifest.webmanifest`. Hébergée sur GitHub Pages (`kidofdev.github.io/tinykart/`). |
| Appli Android | `kartbox` (`android/`) | TWA Bubblewrap qui ouvre la PWA. `packageId = io.github.kidofdev.chronokart`, `versionCode = 1`, `versionName 1.0.0`, minSdk 24. Signée avec `android.keystore` (alias `kartbox`), **non versionné** (présent en local, non suivi). |
| Firmware principal | `kartbox` | Arduino, cœur « Seeed nRF52 Boards » (non-mbed, Bluefruit). XIAO nRF52840 Sense + u-blox NEO-M9N. `ubx.h` : encodeur/parseur UBX sans dépendance. |
| Firmware ancien | `kartbox` | ESP32-C3 + M10, sans batterie. |
| iOS | — | Inexistant (pas de Web Bluetooth sur Safari). |

Pas de tests automatisés, pas de CI, pas de package.json, pas de TypeScript.

## 2. Fonctionnalités existantes (PWA)

- Sources GPS : GPS du téléphone (`geolocation.watchPosition`, ~1 Hz) ou boîtier KartBox en Web Bluetooth (25 Hz). Choix manuel, **pas de repli automatique**.
- Ligne d'arrivée : 2 points posés à pied (`lineFromPoints`, marge 8 m, sens appris au 1er passage) ou en roulant (`lineFromHeading`, ligne de ±15 m perpendiculaire au cap, sens imposé).
- Détection de franchissement : intersection segment/segment en projection équirectangulaire locale, **interpolation temporelle** sur la fraction `u` du segment (sub-échantillon). Tour min 15 s (réglable). Filtre précision `maxAcc` 25 m.
- Delta en direct vs meilleur tour : trace `[distance, temps]` du meilleur tour, interpolation à distance égale (`interpTime`).
- Tours, meilleur tour (violet), écart au meilleur / au précédent, flash plein écran à chaque tour (vert/rouge/violet).
- Voix FR (Web Speech), vibration, wake lock.
- Bibliothèque de circuits (localStorage `kt_tracks`), session courante (`kt_session`), réglages (`kt_settings`).
- Carte canvas simple du tracé, export CSV des positions brutes.
- Mode simulation intégré (circuit généré, bruit gaussien, vitesse ×N).
- Batterie du boîtier affichée, annonce vocale < 15 %. Choix du mode boîtier (25 Hz/4 constellations ou 10 Hz).
- **Absent** : secteurs, tour théorique, historique de sessions, analyse/graphes, comparaison, réglages kart, partage image, GPX, import, i18n, thème clair, détection auto du circuit, IMU.

## 3. Logique de chrono validée (à garder et porter en TS)

Source : `legacy/pwa/index.html`, bloc `CORE START … CORE END`.
- Projection locale `makeProj(lat0, lon0)` (R = 6 371 008,8 m). Suffisant à l'échelle d'un circuit (< 2 km).
- `intersect(P1,P2,A,B)` → `{u, v, den}` ; signe de `den` = sens de franchissement.
- `tc = prev.t + u·(f.t − prev.t)` ; la distance du tour est découpée en `seg·u` / `seg·(1−u)`.
- Delta = `elapsed − interpTime(bestTrace, dist)`.
- `createBoxClock` : temps du tour calculé sur **l'iTOW GPS** (calé une seule fois sur l'horloge locale, gestion du changement de semaine). La latence BLE n'influe pas. Mesuré : 0,01 à 0,06 s d'erreur par tour en simulation 25 Hz.
- Formats d'affichage `fmt` (`m:ss.cc`) et `fmtDelta` (`+s.cc` / `−s.cc`).

## 4. Protocole BLE actuel (v0, non versionné)

Service `8f1e0001-6b5d-4c2e-9a1f-4b6172744278`, nom annoncé `KartBox`.

| Car. | Propriétés | Contenu |
|---|---|---|
| `8f1e0002` | notify, read, 20 o fixes | iTOW u32 ms · lat i32 ×1e7 · lon i32 ×1e7 · vitesse u16 cm/s · cap u16 0,01° · hAcc u8 dm (plafonné 255) · numSV u8 · fixType(b0-3) \| gnssFixOK(b4) u8 · compteur u8 |
| `8f1e0003` | write, write-no-resp, read, 2 o | `[Hz 1..25, masque]` GPS 1 / Galileo 2 / BeiDou 4 / GLONASS 8. Persisté en LittleFS. |
| `8f1e0004` | notify, read, 4 o, toutes les 5 s | `[batt %, en charge 0/1, mV u16 LE]` |
| `0x180F` | standard | Battery Service |

Petit-boutiste partout. Intervalle de connexion demandé 7,5 ms. Pas de MTU négociée (20 o tiennent dans le MTU par défaut de 23). Pas d'IMU, pas d'altitude, pas de version de protocole, pas d'info firmware.

## 5. Dette technique

- Tout dans un seul `index.html`, état global mutable, DOM manipulé à la main.
- Aucun test, aucun typage, aucune CI.
- Stockage localStorage limité (positions brutes plafonnées à 150 000 points, pas d'historique).
- Firmware **jamais testé sur une vraie carte** (compilé contre des bibliothèques simulées).
- Protocole BLE non versionné : impossible de faire évoluer la trame sans casser l'appli.
- IMU LSM6DS3TR-C de la XIAO Sense non exploitée.
- TWA dépendante du réseau au premier lancement et de Chrome ; pas d'iOS.
- `kartbox.zip` versionné sur `main` (doublon binaire) → retiré de `rebuild`.
- `twa-manifest.json` pointe sur `localhost:8765` pour les icônes (artefact de génération).

## 6. À garder

- **Nom** : « Chrono Karting » (court : « Chrono Kart ») ; nom du boîtier « KartBox ».
- **Identifiant Android** : `io.github.kidofdev.chronokart` — l'appli native doit **réutiliser ce package** et un `versionCode ≥ 2` pour remplacer la TWA sur le Play Store, signée avec la même clé d'upload (keystore local, jamais versionné) ou via Play App Signing.
- Icônes (`assets/brand/`) : base pour la nouvelle icône (l'agent design peut la retravailler en gardant la reconnaissance).
- Couleur de fond `#0B0D10` (thème sombre).
- Logique de chrono § 3 et protocole BLE § 4 (rétrocompatibilité : l'appli doit lire les boîtiers v0 déjà flashés).
- UBX : config CFG-VALSET en RAM, NAV-PVT 25 Hz, modèle dynamique automotive, forçage du baudrate, MON-VER.
- Préférence : interface et docs en français (l'appli sera FR/EN).

## 7. Sécurité / secrets

- `android/android.keystore` et `android/keystore-password.txt` existent en local (non suivis). `.gitignore` de `rebuild` exclut `android/`, `*.keystore`, `*.jks`, `keystore-password*`, `.env*`. **Ne jamais les commiter ni les copier dans les worktrees.**

## 8. Contraintes d'environnement constatées

- Windows 11, Node 26, npm 11, Java 26. Pas de pnpm, pas d'EAS CLI, pas d'Android SDK installé.
- `eas build --local` n'est pas supporté sous Windows ; build iOS local impossible sans macOS → builds via EAS cloud (lancés par l'utilisateur) ou via CI (`ubuntu`/`macos` runners).
- herdr 0.9.5 installé, serveur non démarré au moment de l'audit.
