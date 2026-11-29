# @chrono/kartbox-protocol — protocole Bluetooth LE du boîtier KartBox

Codec TypeScript pur (`Uint8Array` / `DataView`, aucune dépendance, pas de `Buffer`) des trames
échangées entre le boîtier **KartBox** et l'appli **Chrono Karting**. Côté firmware, le miroir C++
est `firmware/KartBox_XIAO/ubx.h` (trame position) et `firmware/KartBox_XIAO/kbproto.h` (v1).
Les deux côtés sont testés contre les **mêmes vecteurs hexadécimaux** (`src/vectors.ts` ↔
`firmware/test/test_ubx.cpp`).

```ts
import { KARTBOX_UUIDS, decodePosition, encodeCommand, fromBase64, toBase64 } from '@chrono/kartbox-protocol';
const frame = decodePosition(fromBase64(characteristic.value)); // ble-plx transporte du base64
const cmd = toBase64(encodeCommand({ type: 'setRate', hz: 25, gnssMask: 15 }, protocolVersion));
```

## 1. Services et caractéristiques

Nom annoncé : `KartBox`. UUID de base : `8f1e000X-6b5d-4c2e-9a1f-4b6172744278`.
Le service `8f1e0001` figure dans le paquet d'annonce (scan filtrable par UUID).
**Tous les entiers sont petit-boutistes (little-endian).**

| UUID | Nom | Depuis | Propriétés | Taille | Rôle |
|---|---|---|---|---|---|
| `8f1e0001-…` | service KartBox | v0 | — | — | |
| `8f1e0002-…` | position | v0 | notify, read | 20 | une trame par époque GPS (1–25 Hz) |
| `8f1e0003-…` | commande | v0 | write, write-no-resp, read | 2 (v0) / 3–20 (v1) | réglages, IMU, DFU |
| `8f1e0004-…` | état | v0 | notify, read | 4 | batterie, toutes les 5 s |
| `8f1e0005-…` | infos | **v1** | read, notify | 10 | version, capacités, réglages courants |
| `8f1e0006-…` | IMU | **v1** | notify, read | 16 | accéléro + gyro moyennés par époque GPS |
| `0000180f-…` | Battery Service | v0 | standard | 1 | niveau (%) pour les applis tierces |
| `00001530-1212-efde-1523-785feabcd123` | Nordic Legacy DFU | **v1** | standard | — | mise à jour OTA (`BLEDfu`) |

Les décodeurs renvoient `null` si le tampon est trop court et **ignorent les octets en trop**
(une version future pourra allonger une trame sans casser les applis existantes).

## 2. Trames

### 2.1 Position — `0002` (20 octets, identique en v0 et v1)

| Octet | Type | Champ | Unité | TS (`PositionFrame`) |
|---|---|---|---|---|
| 0–3 | u32 | iTOW | ms dans la semaine GPS | `iTOW` |
| 4–7 | i32 | latitude | 1e-7 ° | `lat` (°) |
| 8–11 | i32 | longitude | 1e-7 ° | `lon` (°) |
| 12–13 | u16 | vitesse sol | cm/s, plafonnée à 65 535 | `speed` (m/s) |
| 14–15 | u16 | cap du mouvement | 0,01 °, 0…35 999 | `heading` (°) |
| 16 | u8 | précision horizontale | dm, plafonnée à 255 (25,5 m) | `hAcc` (m) |
| 17 | u8 | satellites utilisés | | `sats` |
| 18 | u8 | bits 0–3 fixType (0 aucun, 2 = 2D, 3 = 3D, 4 = GNSS+DR, 5 = temps) · bit 4 gnssFixOK | | `fixType`, `fixOk` |
| 19 | u8 | compteur de trames | +1 par trame, reboucle 255 → 0 | `seq` |

Conversion depuis UBX-NAV-PVT (`packBle`) : vitesse = `gSpeed(mm/s) / 10` tronquée, bornée à
0…65 535 ; cap = `(headMot(1e-5°) / 1000) mod 36000` ramené dans 0…35 999 ; précision =
`hAcc(mm) / 100` tronquée, bornée à 255.

**Exemples** (vecteurs de test) :

```
007099146bed1e1dabeb6601d20484690811132a
  iTOW 345 600 000 · 48,8566123° · 2,3522219° · 12,34 m/s · 270,12° · 0,8 m · 17 sat · 3D, fixOK · seq 42
d8830c2410e45feb59ae33ddffff9f8cff1f02ff
  iTOW 604 799 960 · −34,6037232° · −58,3815591° · 655,35 m/s (plafond) · 359,99° · 25,5 m (plafond) · 31 sat · 2D · seq 255
```

Les fixes avec `fixType < 2` ou `fixOk = false` sont envoyés quand même (l'appli affiche
« recherche satellites ») mais ne doivent pas alimenter le chrono.

### 2.2 Commande — `0003`

**v0 (2 octets)** — seule forme comprise par un boîtier v0, toujours acceptée en v1 :

| Octet | Champ |
|---|---|
| 0 | fréquence 1…25 Hz |
| 1 | masque GNSS : GPS 1 · Galileo 2 · BeiDou 4 · GLONASS 8 (au moins un bit) |

Exemple : `19 0f` = 25 Hz, 4 constellations. `0a 01` = 10 Hz, GPS seul.

**v1 (3 octets, premier octet ≥ 0xA0)** — une commande v0 commence par la fréquence (≤ 25),
donc jamais ambiguë :

| Code | Arguments | Commande | Exemple |
|---|---|---|---|
| `0xA1` | Hz (1…25), masque | `setRate` (persisté en flash) | `a1 19 0f` |
| `0xA2` | 0/1, 0 | `imu` : coupe / active le flux IMU (persisté) | `a2 01 00` |
| `0xA3` | `0x44 0x46` (« DF ») | `enterDfu` : redémarre dans le bootloader OTA | `a3 44 46` |
| `0xA4` | `0x52 0x53` (« RS ») | `factoryReset` : 25 Hz, masque 0x0F, IMU active | `a4 52 53` |

Les arguments « magiques » évitent qu'une écriture parasite ne déclenche DFU ou remise à zéro.
Une commande invalide (fréquence hors bornes, masque vide, code inconnu, mauvais magique) est
ignorée silencieusement. `encodeCommand(cmd, 0)` lève `Error('unsupported')` pour toute
commande autre que `setRate` ; la fréquence est bornée à 1…25 et un masque vide devient GPS.

### 2.3 État batterie — `0004` (4 octets, notification toutes les 5 s)

| Octet | Type | Champ |
|---|---|---|
| 0 | u8 | niveau 0…100 % |
| 1 | u8 | en charge (0/1) |
| 2–3 | u16 | tension batterie en mV |

Exemple : `57 01 7a 10` = 87 %, en charge, 4 218 mV. Niveau 0 % si aucune batterie (tension
hors 2,5–4,5 V).

### 2.4 Infos — `0005` (v1, 10 octets, lecture ; notifiée quand un réglage change)

| Octet | Type | Champ | TS (`InfoFrame`) |
|---|---|---|---|
| 0 | u8 | version du protocole (1) | `protocolVersion` |
| 1–3 | u8×3 | firmware majeur, mineur, correctif | `firmware` |
| 4 | u8 | révision matérielle (1 = XIAO nRF52840 Sense + NEO-M9N) | `hardwareRev` |
| 5 | u8 | capacités : b0 IMU présente · b1 DFU · b2 enregistrement flash | `features` |
| 6 | u8 | fréquence GPS courante (Hz) | `gpsRateHz` |
| 7 | u8 | masque GNSS courant | `gnssMask` |
| 8 | u8 | drapeaux : b0 flux IMU actif (firmware ≥ 1.0.0) | `imuEnabled` (optionnel) |
| 9 | u8 | réservé (0) | |

Exemple : `01 01 00 00 01 03 19 0f 01 00` = protocole 1, firmware 1.0.0, matériel 1, IMU + DFU,
25 Hz, 4 constellations, IMU active.

### 2.5 IMU — `0006` (v1, 16 octets, une notification par époque GPS)

| Octet | Type | Champ | Unité | TS (`ImuFrame`) |
|---|---|---|---|---|
| 0–3 | u32 | iTOW de l'époque GPS | ms | `iTOW` |
| 4–5 | i16 | accélération X | mG | `ax` (G) |
| 6–7 | i16 | accélération Y | mG | `ay` |
| 8–9 | i16 | accélération Z | mG | `az` |
| 10–11 | i16 | vitesse angulaire X | 0,1 °/s | `gx` (°/s) |
| 12–13 | i16 | vitesse angulaire Y | 0,1 °/s | `gy` |
| 14–15 | i16 | vitesse angulaire Z | 0,1 °/s | `gz` |

Le LSM6DS3TR-C est lu à **208 Hz** (±16 G, ±500 °/s). Les échantillons reçus entre deux trames
NAV-PVT sont moyennés, puis envoyés juste après la trame position avec **le même iTOW** : l'appli
les place sur la même horloge que les positions. Axes = repère de la carte XIAO (l'orientation du
boîtier dans le kart est calibrée côté appli). Exemple :
`00709914 18fc e803 1004 cc01 f6ff e803` = iTOW 345 600 000, (−1 ; 1 ; 1,04) G, (46 ; −1 ; 100) °/s.

## 3. Versionnement et détection

- **v0** : boîtiers flashés avant la refonte (0002, 0003 en 2 octets, 0004).
- **v1** : ajoute 0005, 0006, les commandes à code et le service DFU. **Chaque trame v0 reste
  identique octet pour octet**, donc une appli v0 (la PWA) fonctionne avec un boîtier v1.

Procédure de l'appli à la connexion :

1. Découvrir services et caractéristiques.
2. Si `0005` existe → la lire → `decodeInfo` → `protocolVersion` (≥ 1). Sinon → **v0**
   (`connect()` renvoie `null`).
3. S'abonner à `0002`, `0004` (et `0006` si `features.imu`, `0005` pour suivre les réglages).
4. Envoyer les commandes avec `encodeCommand(cmd, protocolVersion)`.

Règles d'évolution : une version future (v2…) peut **ajouter** des caractéristiques, des codes
de commande ≥ 0xA5 ou des octets en fin de trame ; elle ne change jamais la signification d'un
octet existant. Une appli doit ignorer ce qu'elle ne connaît pas.

## 4. Horloge et pertes

- Les temps au tour se calculent sur l'**iTOW** (horloge GPS), jamais sur l'heure de réception :
  la latence Bluetooth (5 à 50 ms, variable) n'influe pas. `createItowClock()` (timing-core)
  convertit l'iTOW en horloge de session monotone (gestion du passage de semaine à 604 800 000 ms).
- `createSeqTracker()` compte les trames perdues à partir du compteur 8 bits (doublon = 0 perte).
  Le réinitialiser à chaque (re)connexion : un trou de ≥ 256 trames est indétectable.

## 5. Débit, MTU, connexion

À 25 Hz : 25 × 20 o (position) + 25 × 16 o (IMU) ≈ 900 o/s, une notification ≤ 20 o chacune,
compatible avec le MTU par défaut (23). L'appli demande quand même un MTU de 247 (marge pour
de futures trames) et, sur Android, la priorité de connexion haute (intervalle 7,5–15 ms). Le
boîtier demande lui-même 7,5 ms.

## 6. Mise à jour du firmware (DFU)

Le boîtier v1 expose le service **Nordic Legacy DFU** (`BLEDfu` de Bluefruit, bootloader
Adafruit/Seeed). Séquence :

1. L'appli envoie `a3 44 46` (`enterDfu`) ; le boîtier redémarre dans le bootloader et s'annonce
   `AdaDFU` (il quitte la connexion).
2. Transfert du paquet `.zip` (généré par `adafruit-nrfutil dfu genpkg`, cf. `firmware/README.md`)
   avec l'appli officielle **nRF Device Firmware Update** de Nordic (Android / iOS).
3. Le boîtier redémarre sur le nouveau firmware ; l'appli le retrouve par son identifiant mémorisé
   et relit `0005` pour afficher la nouvelle version.

Alternatives USB : glisser-déposer UF2 (double-appui sur reset), ou Arduino IDE.

Pourquoi l'appli ne transfère pas elle-même le firmware (pour l'instant) : la bibliothèque RN de
Nordic n'est plus maintenue et n'est pas installée ; réimplémenter Legacy DFU sur ble-plx exige
un lecteur `.zip` (inflate) et un protocole à états avec reprise sur erreur — risque de briquer un
boîtier sans possibilité de test sur matériel. Le passage en DFU guidé couvre le besoin réel
(mise à jour rare) et reste remplaçable : `KartBoxClient.updateFirmware?()` est prévu au contrat.

## 7. Compatibilité tierce

Le service Battery (`0x180F`) est lisible par n'importe quelle appli. Une compatibilité avec le
protocole « DIY BLE » de RaceChrono est envisagée (cf. `.team/IDEAS.md`), sans changer ce protocole.

## 8. API

| Fonction | Rôle |
|---|---|
| `decodePosition` / `encodePosition` | trame 0002 |
| `decodeStatus` / `encodeStatus` | trame 0004 |
| `decodeInfo` / `encodeInfo` | trame 0005 |
| `decodeImu` / `encodeImu` | trame 0006 |
| `encodeCommand(cmd, version)` / `decodeCommand` | trame 0003 (appli / boîtier simulé) |
| `createSeqTracker()` | pertes de trames |
| `fromBase64` / `toBase64` | transport ble-plx |
| `KARTBOX_UUIDS`, `BATTERY_SERVICE_UUID`, `GNSS`, `OPCODE`, `FEATURE`, `FRAME_LEN` | constantes |

Tests : `npx jest -c packages/kartbox-protocol/jest.config.js --rootDir packages/kartbox-protocol --coverage`.
