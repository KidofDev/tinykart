# Couche BLE — client KartBox

Relie l'appli au boîtier KartBox (protocole : `packages/kartbox-protocol/README.md`).

## Fichiers

| Fichier | Rôle |
|---|---|
| `adapter.ts` | Interface `BleAdapter` (octets bruts) + `KeyValueStore`, `memoryStore()` |
| `blePlxAdapter.ts` | **Seul** fichier qui importe `react-native-ble-plx` 3.x (base64, permissions Android, priorité de connexion) |
| `KartBoxClient.ts` | `KartBoxClientImpl` (contrat `KartBoxClient`) : logique pure, testable |
| `kvStore.ts` | Mémorisation du boîtier appairé (`expo-sqlite/kv-store`) |
| `firmware.ts` | Version embarquée (`LATEST_FIRMWARE`), comparaison, parcours de mise à jour guidée |
| `hooks.ts` | `useKartBox()`, `useKartBoxScan()`, `useKartBoxAutoConnect()` |
| `index.ts` | Point d'entrée : `getKartBoxClient()` (singleton paresseux) |
| `testing/fakeBle.ts` | Faux adaptateur (boîtiers v0/v1, notifications, coupures) pour les tests |

## Comportement du client

- `ensureReady({ request: false })` vérifie seulement, sans jamais afficher de demande système (utilisé
  par `useKartBoxAutoConnect` au démarrage ; la demande ne se fait que depuis l'écran KartBox).
- `ensureReady()` : permissions (Android 12+ : `BLUETOOTH_SCAN` + `BLUETOOTH_CONNECT` ; Android ≤ 11 :
  localisation fine ; iOS : invite système à la création du `BleManager`), puis état du Bluetooth
  (attend jusqu'à 2 s qu'iOS sorte de l'état `unknown`).
- `scan()` : filtré par l'UUID de service KartBox, arrêt automatique (15 s par défaut).
- `connect(id)` : connexion avec **MTU 247**, **priorité haute** sur Android, découverte, détection
  **v0/v1** (présence de la caractéristique info `0005`), abonnements (position, statut, IMU si la
  fonction existe, info), lecture immédiate du statut batterie, mémorisation de l'id.
- Reconnexion automatique après une coupure : délai 1 s doublé jusqu'à 10 s, indéfiniment tant que
  l'utilisateur n'a pas demandé `disconnect()`/`forget()`. `autoConnect()` au démarrage de l'appli.
- Batterie : `snapshot.status`, alerte `lowBattery` à ≤ 15 % hors charge, levée au-dessus de 25 % ou en
  charge (hystérésis).
- Commandes : `setRate(hz, mask)` (v0 : trame de 2 octets ; v1 : opcode `A1`), `setImu()` (v1 avec IMU),
  `factoryReset()` (v1), `enterDfu()` (v1 avec DFU).
- Erreurs : `Error(code)` avec `code` ∈ `KartBoxErrorCode` → texte `t('kartbox:errors.<code>')`.

## Mise à jour du firmware (décision : DFU guidée)

`updateFirmware?()` (optionnel au contrat) n'est **pas** implémenté. L'appli passe le boîtier en mode
DFU (`enterDfu()`, il s'annonce « AdaDFU »), puis guide l'utilisateur vers l'appli officielle Nordic
« nRF Device Firmware Update » ; sans DFU (v0), procédure USB/UF2. `firmwareUpdateInfo(info)` donne le
parcours (`upToDate` / `ota` / `usb`) et les clés i18n des étapes (`kartbox:dfu.*`).

## Configuration native (app.json — propriété de `release`)

Bloc attendu (déjà présent dans `app/app.json`, à ne pas modifier) :

```json
[
  "react-native-ble-plx",
  {
    "isBackgroundEnabled": false,
    "modes": ["central"],
    "neverForLocation": true,
    "bluetoothAlwaysPermission": "Chrono Karting connects over Bluetooth to your KartBox GPS unit to receive 25 positions per second."
  }
]
```

- Le plugin ajoute `BLUETOOTH_SCAN` avec `usesPermissionFlags="neverForLocation"` et
  `NSBluetoothAlwaysUsageDescription`.
- Il ajoute aussi `ACCESS_FINE/COARSE_LOCATION` en `uses-permission-sdk-23` avec `maxSdkVersion=30`.
  Le GPS du téléphone a besoin de la localisation sur toutes les versions : `ACCESS_FINE_LOCATION` reste
  donc déclarée sans limite dans `android.permissions`. À vérifier dans le manifeste fusionné après
  `expo prebuild`.
- Le module natif n'est pas dans Expo Go : il faut un *development build*.

## Tests

`KartBoxClient.test.ts`, `../hooks.test.tsx` : faux adaptateur + fausse horloge, sans matériel.
