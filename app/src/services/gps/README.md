# Couche GPS — fournisseurs et LocationHub

## Fichiers

| Fichier | Rôle |
|---|---|
| `KartBoxGpsProvider.ts` | Fixes du boîtier ; `t` = `createItowClock().toSession(iTOW)` (timing-core), **jamais** l'heure de réception BLE |
| `PhoneGpsProvider.ts` | GPS du téléphone, API plateforme injectée (`LocationApi`) |
| `expoLocationApi.ts` | `LocationApi` sur expo-location 58 (`BestForNavigation`, `timeInterval: 0`, `distanceInterval: 0`) |
| `backgroundTask.ts` | Tâche d'arrière-plan (`expo-task-manager`), à importer depuis le layout racine |
| `ReplayGpsProvider.ts` | Rejoue des `GpsFix[]` à ×N, boucle optionnelle, horloge injectable |
| `LocationHub.ts` | Choix de la source, repli automatique, horloge de session continue |
| `quality.ts` | Seuils de qualité du signal |
| `hooks.ts` | `useGpsStatus()`, `useGpsFixes()` |
| `index.ts` | Point d'entrée : `getLocationHub()` (singleton) |
| `testing/` | Fausse horloge, faux fournisseurs, fausse `LocationApi` |

## Politique de source (mode `auto`, par défaut)

1. Le KartBox démarre et devient actif dès son premier fix valide (fixType ≥ 2 et gnssFixOK).
2. **Repli** : après **2 s sans fix KartBox** (boîtier absent, muet ou déconnecté), le GPS du téléphone
   démarre et prend le relais à son premier fix.
3. **Retour** : le premier fix KartBox rebascule aussitôt sur le boîtier. Le téléphone reste allumé en
   secours chaud pendant 30 s de KartBox ininterrompu, puis s'arrête pour économiser la batterie.
4. `start({ preferred: 'phone' })` : téléphone seul. `start({ replay })` : relecture seule.

## Horloge de session

Chaque source a sa base de temps (KartBox : iTOW → ms depuis le premier fix ; téléphone : `timestamp`
epoch ; relecture : `t` enregistré). La première source de la session est transmise telle quelle. À
chaque bascule, la nouvelle source reçoit un décalage pour que son premier fix tombe à
`dernier t + durée réelle écoulée depuis ce fix` (≥ 1 ms). Les écarts gardent leur vraie durée, et un fix
qui ferait reculer `t` est écarté : **`t` ne recule jamais**. Les échantillons IMU suivent le même
décalage que les fixes KartBox.

## Statut (`GpsSourceStatus`)

- `rateHz` : fixes valides par seconde sur une fenêtre glissante de 2 s (tend vers 0 si le flux s'arrête).
- `lostFrames` : trames perdues d'après le compteur `seq` du boîtier depuis le démarrage, cumulées sur
  les reconnexions (le compteur repart de 0 quand le boîtier redémarre : ce n'est pas une perte).
- `state` : `starting` (pas encore de fix), `active`, `lost` (> 2 s sans trame pour le KartBox, > 3 s pour
  le téléphone), `error` (permission refusée, localisation coupée), `idle`.
- `quality` :

| Source | good | fair | poor |
|---|---|---|---|
| KartBox | hAcc ≤ 2 m **et** ≥ 10 Hz | hAcc ≤ 5 m et ≥ 5 Hz | le reste |
| Téléphone | hAcc ≤ 5 m et ≥ 0,8 Hz | hAcc ≤ 10 m et ≥ 0,5 Hz | le reste |
| Relecture | hAcc ≤ 5 m (ou inconnue) | hAcc ≤ 10 m | le reste |

`none` quand aucun fix valide n'est arrivé depuis 2 s. Les tours restent chronométrés en `poor`, mais
l'UI doit prévenir : l'erreur GPS dépasse alors la précision de l'interpolation du moteur.

Pourquoi ces seuils : à 25 Hz et 100 km/h, un fix tombe tous les 1,1 m ; avec hAcc ≤ 2 m l'erreur sur le
passage de ligne reste sous ~0,05 s. Un téléphone à 1 Hz (28 m entre deux fixes à 100 km/h) ne peut pas
viser mieux que « good » à 5 m.

## Arrière-plan

Le GPS du téléphone utilise les mises à jour d'arrière-plan (service de premier plan Android avec
notification `kartbox:gps.notification*`, `killServiceOnDestroy: true` ; iOS `AutomotiveNavigation` sans
pause automatique) **seulement** quand le fournisseur tourne, c'est-à-dire pendant une session, et
seulement si la permission d'arrière-plan est déjà accordée. Le fournisseur ne la demande jamais :
l'écran d'onboarding (agent `app`) décide quand la demander.

## Utilisation

```ts
import { getLocationHub } from '@/services/gps';
const hub = getLocationHub();
await hub.start();                 // KartBox + repli téléphone
const off = hub.onFix((fix) => engine.push(fix));
// UI : const { status, active, fallback } = useGpsStatus();
await hub.stop();
```
