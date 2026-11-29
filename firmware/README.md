# Firmware KartBox

Boîtier GPS Bluetooth pour l'appli **Chrono Karting**. Firmware **1.0.0**, protocole BLE **v1**
(rétrocompatible v0 : les anciennes versions de l'appli continuent de fonctionner).
Spécification octet par octet : [`packages/kartbox-protocol/README.md`](../packages/kartbox-protocol/README.md).

| Dossier | Contenu |
|---|---|
| `KartBox_XIAO/` | Firmware principal : Seeed XIAO nRF52840 **Sense** + u-blox NEO-M9N (ou M10) |
| `KartBox_XIAO/ubx.h` | Encodeur/analyseur UBX et trame position BLE (sans dépendance Arduino) |
| `KartBox_XIAO/kbproto.h` | Trames BLE v1 (état, infos, IMU, commandes), sans dépendance Arduino |
| `test/` | Tests PC de `ubx.h` / `kbproto.h` (g++), vecteurs partagés avec le TypeScript |
| `legacy-esp32/` | Ancienne version ESP32-C3 + M10, sans batterie (non maintenue) |

> **Attention** : Ce firmware n'a encore été compilé et testé que hors carte (bibliothèques simulées et
> tests PC). Le premier essai sur la vraie carte doit suivre la section « Premier démarrage ».

## Matériel

- Seeed **XIAO nRF52840 Sense** (BLE 5, IMU LSM6DS3TR-C intégrée, chargeur BQ25101, USB-C)
- Carte **u-blox NEO-M9N** + antenne céramique active (U.FL) — 25 Hz avec 4 constellations
- LiPo 1S 800–1100 mAh **protégée**, soudée sur les pastilles BAT+ / BAT− sous la XIAO

### Câblage

| NEO-M9N | XIAO | Remarque |
|---|---|---|
| TX | D7 (RX de `Serial1`) | |
| RX | D6 (TX de `Serial1`) | |
| VCC | 3V3 | |
| GND | GND | |

Broches internes utilisées par le firmware (ne rien y brancher) :

| Broche | Rôle |
|---|---|
| P0.31 (32) | Mesure de la tension batterie (diviseur 1 MΩ / 510 kΩ) |
| P0.14 (14) | Active la mesure batterie — **toujours à LOW** (recommandation Seeed) |
| P0.13 (22) | LOW = charge 100 mA (sinon 50 mA) |
| P0.17 (23) | LOW = en charge |
| I²C interne (`Wire1`) | IMU LSM6DS3TR-C à l'adresse 0x6A, alimentée par `PIN_LSM6DS3TR_C_POWER` |

## Programmation

### Arduino IDE (2.x)

1. *Préférences → URL de gestionnaire de cartes* : ajouter
   `https://files.seeedstudio.com/arduino/package_seeeduino_boards_index.json`
2. *Gestionnaire de cartes* : installer **« Seeed nRF52 Boards »** (**pas** « Seeed nRF52 mbed-enabled Boards » : le firmware utilise Bluefruit).
3. *Gestionnaire de bibliothèques* : installer **« Seeed Arduino LSM6DS3 »**.
   Bluefruit, LittleFS et `InternalFileSystem` sont fournis avec le cœur.
4. Carte : **Seeed XIAO nRF52840 Sense**. Ouvrir `KartBox_XIAO/KartBox_XIAO.ino`, téléverser.
   Si le port n'apparaît pas : double-appui rapide sur le bouton reset → la carte monte un disque `XIAO-SENSE`.

### arduino-cli

```sh
arduino-cli config add board_manager.additional_urls https://files.seeedstudio.com/arduino/package_seeeduino_boards_index.json
arduino-cli core update-index
arduino-cli core install Seeeduino:nrf52
arduino-cli lib install "Seeed Arduino LSM6DS3"
arduino-cli compile --fqbn Seeeduino:nrf52:xiaonRF52840Sense firmware/KartBox_XIAO --export-binaries
arduino-cli upload  --fqbn Seeeduino:nrf52:xiaonRF52840Sense -p COM5 firmware/KartBox_XIAO
```

`--export-binaries` produit dans `firmware/KartBox_XIAO/build/` le `.hex` et le **`.zip` DFU**
utilisé pour la mise à jour sans fil (voir plus bas). Le nom exact de la FQBN se vérifie avec
`arduino-cli board listall xiao`.

## Premier démarrage (moniteur série 115200 bauds)

Messages attendus :

```
KartBox (XIAO nRF52840) demarre
[GPS] config 25 Hz, masque 0xF -> sortie:1 constellations:1 frequence:1 (1=OK 0=refuse -1=pas de reponse)
[GPS] logiciel : ROM SPG 4.04 ...         <- réponse MON-VER : vraie puce u-blox
[IMU] LSM6DS3TR-C OK (208 Hz, +/-16 G, +/-500 dps)
Pret. Annonce Bluetooth : KartBox
[GPS] 25.0 Hz | fix 3 | 18 sat | +/-1.2 m | 0 km/h | BLE non | batt 87% 4012mV | IMU on | erreurs 0
```

## Ce que fait le firmware

- **GPS** : force le port série du module à 115200 bauds (essai de toutes les vitesses), configure
  par `UBX-CFG-VALSET` **en RAM** (UBX seul, NAV-PVT à chaque solution, modèle dynamique
  *automotive*, constellations selon le masque, 1 à 25 Hz). La config en RAM est réappliquée à chaque
  démarrage : aucune écriture dans la flash du module. Lit `UBX-MON-VER` pour repérer une contrefaçon.
- **Bluetooth** : service `8f1e0001-…`, nom `KartBox`, intervalle de connexion demandé 7,5 ms,
  service batterie standard `0x180F`, service **DFU** Nordic (`BLEDfu`).
  - `0002` position 20 o à chaque époque GPS (identique v0)
  - `0003` commandes v0 `[Hz, masque]` et v1 à code (`0xA1` fréquence, `0xA2` IMU, `0xA3` DFU, `0xA4` usine)
  - `0004` batterie toutes les 5 s
  - `0005` infos (version protocole, firmware 1.0.0, révision matérielle, capacités, réglages)
  - `0006` IMU : accéléromètre et gyroscope échantillonnés à **208 Hz**, **moyennés sur chaque époque
    GPS** et horodatés avec l'**iTOW** de cette époque (envoyés juste après la trame position)
- **Réglages** en LittleFS (`/kartbox.cfg` : fréquence, masque, IMU on/off). L'ancien fichier de
  2 octets reste lu. Commande « usine » : 25 Hz, 4 constellations, IMU active.
- **Batterie** : moyenne de 8 mesures ADC (référence 2,4 V), courbe LiPo 1S, charge 100 mA.

### LED bleue

| État | Signification |
|---|---|
| Fixe au démarrage | Initialisation (GPS, IMU, BLE) |
| Clignote lentement (0,6 s) | Pas de position valide |
| Clignote vite (0,15 s) | Position valide, aucun téléphone connecté |
| Fixe | Téléphone connecté et position valide |
| LED du bootloader (pulsation) | Mode mise à jour DFU |

## Mise à jour du firmware

Le bootloader Adafruit/Seeed des XIAO nRF52840 accepte trois méthodes :

1. **Sans fil (OTA), guidée par l'appli** : *Réglages → KartBox → Mettre à jour*. L'appli envoie la
   commande `enterDfu` (`A3 44 46`) ; le boîtier redémarre dans le bootloader et s'annonce
   **`AdaDFU`**. Ouvrir alors l'appli officielle gratuite **nRF Device Firmware Update** (Nordic,
   Android/iOS), choisir le `.zip` DFU, sélectionner `AdaDFU`, lancer. Le boîtier redémarre seul.
2. **USB, glisser-déposer UF2** : double-appui sur reset → disque `XIAO-SENSE` → copier le fichier
   `.uf2` (généré avec `uf2conv.py -f 0xADA52840` à partir du `.hex`).
3. **USB, Arduino IDE / arduino-cli** : téléversement classique (voir plus haut).

Le `.zip` DFU se génère avec `adafruit-nrfutil dfu genpkg --dev-type 0x0052 --application KartBox_XIAO.ino.hex kartbox-1.0.0.zip`
(`--export-binaries` d'arduino-cli le produit déjà). Pourquoi l'appli ne flashe pas elle-même :
voir `.team/DECISIONS.md` et le README du protocole § DFU.

## Dépannage

| Symptôme | Piste |
|---|---|
| `sortie:-1 … frequence:-1` | Pas de réponse du GPS : inverser TX/RX (D6/D7), vérifier 3V3/GND |
| `sortie:0` (NAK) | Module non M9N/M10 (clés VALSET inconnues) ou firmware u-blox ancien |
| Pas de `MON-VER` | Puce non u-blox (clone) : performances non garanties |
| Fréquence < 25 Hz avec 4 constellations | M10 : limité à ~10 Hz en 4 constellations → choisir 10 Hz ou GPS+Galileo |
| `IMU absente` | Carte XIAO **non Sense**, ou bibliothèque « Seeed Arduino LSM6DS3 » trop ancienne |
| `batt 0%` | Pas de batterie, ou tension hors 2,5–4,5 V |
| Le téléphone ne voit pas `KartBox` | Le boîtier est peut-être en DFU (`AdaDFU`) : appui simple sur reset |
| Erreurs de somme de contrôle qui montent | Câble GPS trop long / parasites : torsader TX/RX avec GND |

## Tests PC

```sh
sh firmware/test/run.sh     # g++ ou clang++ requis (CXX=… pour forcer)
```

Vérifie le parseur NAV-PVT (trame complète avec bruit, somme de contrôle corrompue), ACK, VALSET,
`packBle` contre les **mêmes vecteurs hexadécimaux** que `packages/kartbox-protocol/src/vectors.ts`,
les trames info/IMU/état et l'analyse des commandes v0/v1.
