# KartBox : chrono GPS de karting à petit prix

Un module GPS u-blox donne jusqu'à 25 positions par seconde. Une petite carte Bluetooth les envoie au téléphone, et l'appli **Chrono Karting** compte les tours.

```
[GPS NEO-M9N] --série UBX--> [XIAO nRF52840 Sense] --Bluetooth LE--> [Téléphone : appli Chrono Karting]
                              (charge USB-C, batterie,
                               capteur de mouvement)
```

Contenu du dossier :

| Dossier | Rôle |
|---|---|
| `firmware/KartBox_XIAO/` | **Version principale** : Seeed XIAO nRF52840 Sense + NEO-M9N |
| `firmware/KartBox_ESP32/` | Ancienne version ESP32-C3 + M10 (sans gestion de batterie) |
| `app/` | L'appli, installable sur le téléphone (PWA) |

---

## 1. Pièces (version XIAO)

| Pièce | Exemple | Prix indicatif |
|---|---|---|
| Carte Bluetooth + charge + capteur de mouvement | Seeed XIAO nRF52840 **Sense** | ~15 € |
| GPS 25 Hz, 4 constellations, avec antenne | Carte « UBX NEO-M9N » + antenne céramique | ~23 € |
| Batterie | **LiPo 1S 800 à 1100 mAh avec protection** (format plat) | ~6-8 € |
| Divers | Fils fins (silicone), gaine thermo, colle chaude | — |
| Fixation (plus tard) | 4 aimants néodyme 10×3 mm, insert fileté 1/4"-20 | ~3 € |

## 2. Câblage

```
NEO-M9N            XIAO nRF52840 Sense
  VCC  ──────────►  3V3
  GND  ──────────►  GND
  TX   ──────────►  D7  (RX de la XIAO)
  RX   ◄──────────  D6  (TX de la XIAO)

Batterie LiPo : + ──► pastille BAT+ (sous la XIAO)
                − ──► pastille BAT− (sous la XIAO)
```

- **TX du GPS sur D7, RX du GPS sur D6.** C'est l'erreur la plus fréquente.
- **Respecte le + et le − de la batterie** : la XIAO n'a pas de protection contre l'inversion.
- Le GPS est alimenté par le 3,3 V de la XIAO (200 mA disponibles, le GPS en consomme environ 40 avec l'antenne active).
- **Antenne :** colle une goutte de colle chaude sur le petit connecteur U.FL et fixe le câble au boîtier. Antenne à plat, céramique vers le ciel.

**Charge :** par l'USB-C de la XIAO, à 100 mA (réglé par le programme). Une batterie de 800 mAh se charge en 8 à 9 h, ce qui fait une recharge la nuit. L'appareil marche aussi pendant la charge. La LED rouge de la carte est allumée pendant la charge.

**Autonomie estimée :** 40 à 50 mA en fonctionnement, soit environ 16 h avec 800 mAh et 22 h avec 1100 mAh.

## 3. Programmer la XIAO

1. Arduino IDE → Préférences → URL de cartes supplémentaires :
   `https://files.seeedstudio.com/arduino/package_seeeduino_boards_index.json`
2. Gestionnaire de cartes : installe **« Seeed nRF52 Boards »**, **pas** la version « mbed ».
3. Carte : **Seeed XIAO nRF52840 Sense**.
4. Ouvre `firmware/KartBox_XIAO/KartBox_XIAO.ino` (`ubx.h` doit rester dans le même dossier), puis téléverse.
5. Ouvre le moniteur série à 115200. Dehors, ciel dégagé, tu dois voir :
   ```
   [GPS] config 25 Hz, masque 0xF -> sortie:1 constellations:1 frequence:1
   [GPS] logiciel : ROM SPG 4.04 ...
   [GPS]   MOD=NEO-M9N ...
   [GPS] 25.0 Hz | fix 3 | 22 sat | +/-1.3 m | 0 km/h | BLE non | batt 87% 4012mV | erreurs 0
   ```
   - `-1` partout : le GPS ne répond pas. Inverse D6 et D7, vérifie le 3V3.
   - Pas de `MOD=NEO-M9N` : probablement une copie de la puce.
   - `fix 0` : patiente 30 à 60 s dehors au premier démarrage.

**Si la XIAO ne se programme plus**, double-clique rapidement sur le bouton RESET : elle apparaît comme une clé USB et accepte un nouveau programme.

**LED bleue :**
- clignotement lent : pas de position ;
- clignotement rapide : position OK ;
- allumée fixe : position OK et téléphone connecté.

## 4. L'appli sur le téléphone

L'appli est une **PWA** : elle s'installe comme une vraie appli (icône, plein écran, fonctionne sans réseau), mais se met à jour comme un site.

1. Mets le contenu du dossier `app/` dans un dépôt GitHub (tous les fichiers, à la racine).
2. Active **Settings → Pages**.
3. Sur le téléphone Android, ouvre `https://<toi>.github.io/<dépôt>/` dans **Chrome**.
4. Installe-la : menu ☰ de l'appli → « Installer l'appli », ou menu ⋮ de Chrome → « Ajouter à l'écran d'accueil ».
5. Lance-la depuis l'icône **Chrono Kart**, choisis **Boîtier KartBox**, puis sélectionne « KartBox ».

**Modes** (☰ → Source GPS) :
- **25 Hz, 4 constellations** : par défaut, pour la NEO-M9N.
- **10 Hz** : pour économiser la batterie ou pour un module M10.

L'appli affiche aussi le niveau de batterie du boîtier en haut de l'écran, et l'annonce à voix haute quand il passe sous 15 %.

**Limites :**
- Le Bluetooth web ne marche pas sur iPhone (Safari) : pour iOS, il faudra une appli native.
- Écran éteint, Chrome peut mettre l'appli en pause. Laisse l'écran allumé : l'appli empêche la mise en veille.

## 5. Précision

Les temps sont calculés sur l'**horloge du GPS** (le champ `iTOW` de chaque position), pas sur l'heure de réception Bluetooth. La latence radio n'a donc aucun effet sur les tours.

Tests en simulation (circuit d'environ 1 km, tours d'environ 1 min) :

| Source | Positions/s | Bruit simulé | Erreur par tour |
|---|---|---|---|
| Téléphone (navigateur) | ~1 | 1,5 m | ~0,1 à 0,2 s |
| KartBox | 25 | 0,7 m | ~0,03 s |

## 6. Protocole Bluetooth

Service `8f1e0001-6b5d-4c2e-9a1f-4b6172744278` :

| Caractéristique | Sens | Contenu |
|---|---|---|
| `8f1e0002-…` | notification | position, 20 octets (voir ci-dessous) |
| `8f1e0003-…` | écriture | `[fréquence Hz, masque]` : GPS 1, Galileo 2, BeiDou 4, GLONASS 8 |
| `8f1e0004-…` | notification, toutes les 5 s | `[batterie %, en charge 0/1, tension mV (u16)]` (XIAO uniquement) |

Le service batterie Bluetooth standard (0x180F) est aussi présent sur la version XIAO.

**Paquet de position (20 octets, petit-boutiste) :**

| Octets | Champ |
|---|---|
| 0-3 | iTOW (ms, heure GPS de la semaine) |
| 4-7 | latitude × 1e7 |
| 8-11 | longitude × 1e7 |
| 12-13 | vitesse (cm/s) |
| 14-15 | cap (0,01°) |
| 16 | précision horizontale (dm, plafonnée à 25,5 m) |
| 17 | satellites |
| 18 | fixType (bits 0-3) + gnssFixOK (bit 4) |
| 19 | compteur (détection des pertes) |
