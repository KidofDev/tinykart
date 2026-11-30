# Publier Chrono Karting (Android + iOS)

Ce guide donne **les commandes exactes, dans l'ordre**. Tout ce qui est préparé dans le dépôt (configuration, profils de build, fiches, CI) est prêt ; il reste les étapes liées à tes comptes, à la signature et aux questionnaires des stores (voir [Ce qui reste manuel et pourquoi](#ce-qui-reste-manuel-et-pourquoi)).

Repères :

| Élément              | Valeur                                                                                 |
| -------------------- | -------------------------------------------------------------------------------------- |
| Nom                  | Chrono Karting                                                                         |
| Package Android      | `io.github.kidofdev.chronokart` (le même que la TWA déjà publiée : c'est une **mise à jour** de la fiche existante) |
| Bundle id iOS        | `io.github.kidofdev.chronokart` (nouvelle appli)                                       |
| Version              | `2.0.0` (`expo.version` dans `app/app.json`)                                           |
| Numéros de build     | gérés par EAS (`appVersionSource: remote`), +1 automatique à chaque build `production` |
| versionCode Android  | doit être **≥ 2** (la TWA publiée est en 1)                                             |
| Profils (`app/eas.json`) | `development` (dev client, APK), `development-simulator` (dev client simulateur iOS), `preview` (APK interne), `preview-simulator` (appli autonome pour simulateur iOS, captures), `production` (AAB / IPA store) |

> Toutes les commandes `eas` se lancent **depuis `app/`**, avec `npx eas-cli@latest` (pas besoin d'installer EAS CLI). `eas build --local` ne marche pas sous Windows : les builds se font dans le cloud EAS (ou via la CI).

---

## 0. Prérequis (une fois)

1. Compte Expo gratuit : <https://expo.dev/signup>.
2. Compte **Google Play Console** : tu l'as déjà (la TWA est publiée).
3. Compte **Apple Developer Program** (99 USD/an) : <https://developer.apple.com/programs/enroll/>. Compte une à deux journées de validation.
4. Le keystore d'upload de la TWA (`android/android.keystore`, alias `kartbox`) et son mot de passe, **sur ta machine seulement**. Ne le copie jamais dans le dépôt.
5. Dépôt propre : `eas.json` impose `requireCommit` (le build part du dernier commit).

```bash
npm ci
cd app
```

## 1. Créer le projet EAS

```bash
npx eas-cli@latest login
npx eas-cli@latest init
```

`eas init` crée le projet sur expo.dev et ajoute `extra.eas.projectId` et `owner` dans `app/app.json`. Ce ne sont pas des secrets : **commite-les**.

```bash
git add app.json && git commit -m "eas: projectId"
```

Vérifie la configuration :

```bash
npx expo config --type public
npx expo-doctor
```

## 2. Numéros de version (une fois)

Avec `appVersionSource: remote`, EAS garde `versionCode` (Android) et `buildNumber` (iOS). Au premier build, il reprend les valeurs de `app.json` (`versionCode: 2`, `buildNumber: "1"`). Pour le vérifier ou le forcer :

```bash
npx eas-cli@latest build:version:get
npx eas-cli@latest build:version:set --platform android   # saisir 2 (ou plus que le dernier versionCode publié)
```

## 3. Signature Android : deux options

Play App Signing est actif sur la fiche (obligatoire depuis 2021) : Google signe l'appli finale, et toi tu signes les AAB que tu envoies avec ta **clé d'upload**. La TWA a été envoyée avec `android.keystore`.

### Option A (recommandée) : importer le keystore d'upload existant dans EAS

```bash
npx eas-cli@latest credentials --platform android
```

Puis dans le menu :

1. profil `production` ;
2. **Keystore: Manage everything needed to build your project** ;
3. **Set up a new keystore** → **I want to upload my own file** (selon la version : « Upload a keystore ») ;
4. chemin du fichier `android.keystore`, mot de passe du keystore, alias `kartbox`, mot de passe de la clé.

EAS le stocke chiffré sur ses serveurs ; le fichier ne passe jamais par Git. Garde une copie de sauvegarde hors du dépôt.

### Option B : laisser EAS générer une nouvelle clé d'upload

Si le keystore est perdu ou si tu préfères qu'EAS gère tout :

```bash
npx eas-cli@latest credentials --platform android   # production → Set up a new keystore → Generate new keystore
```

Ensuite, dans Play Console → **Test et publication → Intégrité de l'application → Signature d'application** → **Demander la réinitialisation de la clé d'importation**, et fournis le certificat de la nouvelle clé (EAS affiche ses empreintes ; télécharge le keystore depuis `eas credentials` puis exporte le certificat en PEM avec `keytool -export -rfc -keystore <fichier> -alias <alias> -file upload_certificate.pem`). Google valide en quelques jours ; d'ici là, impossible d'envoyer un AAB.

## 4. Identifiants Apple

Le plus simple est de laisser EAS tout créer au premier build iOS (il te demande de te connecter à ton compte Apple) :

- enregistrement du bundle id `io.github.kidofdev.chronokart` avec les capacités nécessaires ;
- certificat de distribution et profil de provisionnement.

Pour les gérer à part : `npx eas-cli@latest credentials --platform ios`.

Pour que `eas submit` (et la CI) n'aient pas besoin de ton mot de passe Apple : App Store Connect → **Utilisateurs et accès → Intégrations → Clés API App Store Connect** → générer une clé (rôle « App Manager »), puis l'ajouter à EAS avec `npx eas-cli@latest credentials --platform ios` → **App Store Connect: Manage your API Key**. Le fichier `.p8` reste hors du dépôt (`*.p8` est dans `.gitignore`).

## 5. Vérifier le code avant un build

Depuis la racine du dépôt :

```bash
npm run ci            # format, types, lint, tests Jest, puis vérifications statiques
npm run test:static   # seul : testIDs utilisés par Maestro présents dans le code, clés i18n FR/EN complètes (aussi lancé par la CI)
npm run test:e2e      # flows Maestro de app/.maestro sur un émulateur/téléphone où l'appli est installée (Maestro requis)
```

## 5 bis. Builds de test (`preview`)

```bash
npx eas-cli@latest build --profile preview --platform android
```

APK installable directement (lien et QR code donnés par EAS). Teste sur un vrai téléphone : onboarding, permissions, simulateur, appairage KartBox, session réelle, écran verrouillé, partage, export.

iOS : un build interne (ad hoc) exige d'enregistrer les iPhone de test :

```bash
npx eas-cli@latest device:create
npx eas-cli@latest build --profile preview --platform ios
```

Plus simple : passer directement par TestFlight (étapes 6 et 7).

## 6. Builds de production

```bash
npx eas-cli@latest build --profile production --platform all
```

- Android : AAB signé avec la clé d'upload, `versionCode` +1 automatique.
- iOS : IPA pour l'App Store, `buildNumber` +1 automatique.

Ou par la CI : ajoute le secret `EXPO_TOKEN` (expo.dev → Account settings → Access tokens) dans GitHub → Settings → Secrets and variables → Actions, puis pousse un tag :

```bash
git tag v2.0.0
git push origin v2.0.0
```

Le workflow `.github/workflows/eas-build.yml` lance les deux builds sur EAS (sans attendre la fin, et **sans jamais soumettre**).

## 7. Soumettre (toujours à la main, après vérification)

Le profil `submit.production` de `eas.json` est un squelette sans identifiant. Les valeurs propres à ton compte se donnent en ligne de commande ou par `eas credentials`, jamais dans le dépôt. Champs disponibles si tu veux les écrire dans `eas.json` (ce ne sont pas des secrets, mais ils sont personnels) :

| Plateforme | Champ                    | Rôle                                                                         |
| ---------- | ------------------------ | ---------------------------------------------------------------------------- |
| Android    | `serviceAccountKeyPath`  | chemin local du JSON du compte de service (à garder hors Git) ; inutile si la clé est stockée dans EAS |
| Android    | `track`                  | `internal` (déjà mis), puis `alpha`, `beta`, `production`                    |
| Android    | `releaseStatus`          | `draft` (déjà mis) : la version attend ta validation dans Play Console      |
| iOS        | `appleId`                | e-mail du compte Apple                                                       |
| iOS        | `ascAppId`               | identifiant numérique de l'appli dans App Store Connect (Infos sur l'app → Identifiant Apple) |
| iOS        | `appleTeamId`            | identifiant d'équipe (developer.apple.com → Membership)                      |

### Android : piste de test interne d'abord

1. Compte de service Google (une fois) : Google Cloud Console → projet lié à Play Console → **IAM → Comptes de service** → créer → **Clés → Ajouter une clé JSON**. Dans Play Console → **Utilisateurs et autorisations** → inviter l'e-mail du compte de service avec les droits de publication sur l'appli.
2. Donner la clé à EAS (une fois) : `npx eas-cli@latest credentials --platform android` → **Google Service Account** → envoyer le JSON. Supprime ensuite le fichier téléchargé ou range-le hors du dépôt.
3. Soumettre le dernier build :

```bash
npx eas-cli@latest submit --platform android --profile production --latest
```

La version arrive en **brouillon** sur la piste **test interne**. Dans Play Console : vérifie, publie en interne, teste via le lien d'inscription, puis **promeus** vers la production (déploiement progressif conseillé : 20 % → 100 %).

### iOS : TestFlight

```bash
npx eas-cli@latest submit --platform ios --profile production --latest
```

EAS crée la fiche App Store Connect si elle n'existe pas (sinon : App Store Connect → Apps → « + » → Nouvelle app, bundle id `io.github.kidofdev.chronokart`, SKU libre, par ex. `chronokart`). Le build apparaît dans **TestFlight** après traitement (10 à 30 min) : teste-le, puis rattache-le à la version 2.0.0 et **soumets pour vérification**.

## 8. Checklist Google Play Console

Textes prêts dans [`store/listing/fr-FR/`](../store/listing/fr-FR/) et [`store/listing/en-US/`](../store/listing/en-US/).

- [ ] **Fiche Play Store** (principale fr-FR, traduction en-US) : titre, description courte, description longue, icône 512 px, image de présentation 1024×500, captures téléphone (≥ 2, paysage accepté) et tablette 7"/10" si possible. Remplace l'ancienne fiche « PWA » (mentionne l'appli native et le boîtier).
- [ ] **Catégorie** : Sports. Coordonnées : e-mail de contact (obligatoire, public), site facultatif.
- [ ] **Règles relatives aux applis → Contenu de l'appli** :
  - [ ] **Politique de confidentialité** : URL publique de `docs/privacy.md` (par ex. `https://github.com/KidofDev/tinykart/blob/main/docs/privacy.md` une fois fusionné, ou une page GitHub Pages).
  - [ ] **Sécurité des données** : réponses dans `store/listing/*/data-safety.md` : avec les comptes optionnels, e-mail, nom, ID utilisateur, position exacte (traces de sessions) et contenu utilisateur collectés, facultatifs, non partagés, chiffrés en transit, suppression possible. Renseigner aussi l'**URL de suppression de compte** (page `docs/delete-account/` publiée, voir `docs/AUTH_SETUP.md`).
  - [ ] **Autorisations de localisation en arrière-plan** : formulaire de déclaration avec le texte de `store/listing/*/background-location.md` et une **vidéo** (YouTube non répertoriée, ≤ 30 s) qui montre : l'option « Continuer écran éteint » et son écran d'explication → la demande système « Toujours autoriser » → une session lancée → écran verrouillé avec la notification du service visible → retour dans l'appli, tour compté → arrêt de la session ; puis, si un boîtier est disponible, le même scénario avec le KartBox (notification visible écran verrouillé, boîtier éteint → bascule sur le GPS du téléphone). La déclaration couvre **les deux cas** : GPS du téléphone en pleine précision, et avec le KartBox une localisation basse précision (≈ 1 mise à jour/min) qui porte le service de premier plan gardant la session et la liaison Bluetooth actives écran verrouillé, et permet le repli automatique sur le GPS du téléphone ; toujours seulement pendant une session active et si « Continuer écran éteint » est activé. **Pas en mode simulateur** (ni localisation réelle, ni service, ni notification) : GPS du téléphone, dehors, sur un petit circuit créé à la main sur un parking. Procédure pas à pas dans `store/listing/*/background-location.md`.
  - [ ] **Service de premier plan** (`FOREGROUND_SERVICE_LOCATION`) : déclarer l'usage « Localisation — chronométrage d'une session lancée par l'utilisateur, écran verrouillé : GPS du téléphone, ou maintien de la liaison avec le boîtier GPS Bluetooth et repli sur le GPS du téléphone », même vidéo.
  - [ ] **Classification du contenu** (questionnaire IARC) : aucune violence, aucun contenu sensible, pas d'interaction entre utilisateurs, pas d'achat → PEGI 3 / Tout public attendu.
  - [ ] **Public cible et contenu** : 13 ans et plus (choisir des tranches sous 13 ans soumet l'appli au programme Familles, inutile ici). L'appli n'attire pas spécialement les enfants.
  - [ ] **Annonces** : « Non, mon application ne contient pas d'annonces ».
  - [ ] **Accès à l'appli** : « Toutes les fonctionnalités sont disponibles sans accès spécial » (pas de compte). Préciser que le mode simulateur permet de tout tester sans circuit ni boîtier.
  - [ ] **Identifiant publicitaire** : non utilisé (permission `AD_ID` bloquée).
  - [ ] **Applications gouvernementales / financières / santé** : non.
- [ ] **Version** : notes de version depuis `store/listing/*/release-notes.txt`.
- [ ] **Appareils** : l'appli ne réclame pas de BLE obligatoire, elle reste installable sur les appareils sans Bluetooth LE (GPS du téléphone).

## 8 bis. Captures d'écran (Maestro)

Appli `preview` installée sur un émulateur Android (ou un simulateur iOS avec le profil `preview-simulator`), Maestro installé. **Depuis la racine du dépôt** (les captures sont écrites relativement au dossier courant) :

```bash
npm run screenshots -- -e LANG=fr-FR -e PLATFORM=android
npm run screenshots -- -e LANG=en-US -e PLATFORM=android
npm run screenshots -- -e LANG=fr-FR -e PLATFORM=ios      # sur Mac
npm run screenshots -- -e LANG=en-US -e PLATFORM=ios
```

(équivaut à `maestro test app/.maestro/screenshots.yaml -e LANG=… -e PLATFORM=…`). Résultat dans `store/screenshots/<LANG>/<PLATFORM>/` : `01-live`, `02-live-lap-flash`, `03-summary`, `04-session-detail`, `04-session-analysis`, `05-compare`, `06-tracks`, `06-track-detail`, `07-share`. Le flow règle lui-même la langue et le thème sombre dans l'appli et refuse de tourner si `LANG` ou `PLATFORM` manque. La capture **08 (appairage KartBox) est manuelle** : elle demande un vrai boîtier. Préparation de la barre d'état et détails : [`store/screenshots/README.md`](../store/screenshots/README.md).

## 9. Checklist App Store Connect

- [ ] **Informations sur l'app** : nom « Chrono Karting », sous-titre, catégorie principale **Sports** (secondaire : Utilitaires ou Santé et forme), classification par âge **4+** (aucun contenu à déclarer).
- [ ] **Confidentialité de l'app** : URL de la politique, puis l'étiquette décrite dans `store/listing/*/data-safety.md` (« Données associées à vous » : e-mail, nom, localisation précise, autre contenu utilisateur, ID utilisateur ; finalité Fonctionnalités de l'app ; aucun suivi). Le manifeste de confidentialité du binaire (`app.json`) déclare les mêmes types. Sign in with Apple est proposé dès que Google l'est (règle 4.8) et la suppression du compte se fait dans l'app (règle 5.1.1(v)).
- [ ] **Version 2.0.0** : captures 6,9" (obligatoires) et 13" iPad (car `supportsTablet: true`), texte promotionnel, description, mots-clés (`store/listing/*/keywords-ios.txt`), URL d'assistance (par ex. la page Issues du dépôt), notes de version.
- [ ] **Informations pour la vérification** (_App Review Information_), à coller depuis `store/listing/*/review-notes.txt` : pas de compte nécessaire ; le boîtier KartBox est un accessoire facultatif ; **mode simulateur** pour tester sans circuit (Accueil → Simulateur, ou lien `chronokart://simulator?autostart=1&speed=4`) ; pourquoi la localisation « Toujours » et le mode de fond `bluetooth-central` (session en cours écran verrouillé uniquement).
- [ ] **Conformité à l'exportation** : déjà réglée dans le binaire (`ITSAppUsesNonExemptEncryption = false` : l'appli n'utilise que le chiffrement du système, HTTPS). Rien à fournir.
- [ ] **Tarification et disponibilité** : gratuit, pays au choix.
- [ ] **Accord des programmes** et informations fiscales/bancaires : seulement si l'appli devient payante.

## 10. Versions suivantes

1. Monter `expo.version` dans `app/app.json` (par ex. `2.0.1` pour un correctif, `2.1.0` pour une nouveauté). Les numéros de build montent seuls.
2. Mettre à jour `store/listing/*/release-notes.txt`.
3. Commit, tag `vX.Y.Z`, push du tag (ou `eas build --profile production --platform all`).
4. `eas submit` Android (interne → production) et iOS (TestFlight → vérification).

### Mises à jour OTA (`eas update`) : pas pour l'instant

Les canaux (`development`, `preview`, `production`) et `runtimeVersion` (politique `appVersion`) sont déjà configurés, mais le module **`expo-updates` n'est pas installé** : la version 2.0.0 n'en a pas besoin et ça évite une requête réseau au démarrage (cohérent avec la promesse « hors ligne, sans serveur »). Pour l'activer plus tard :

```bash
cd app
npx expo install expo-updates
npx eas-cli@latest update:configure
# puis, pour un correctif JavaScript sans changement natif :
npx eas-cli@latest update --channel production --message "Correctif"
```

Avec la politique `appVersion`, une mise à jour OTA ne vise que les builds de la même `version` : toute modification native impose de monter la version et de refaire un build. Mets alors à jour `docs/privacy.md` (l'appli contactera les serveurs Expo pour vérifier les mises à jour).

## Ce qui reste manuel et pourquoi

| Étape                                                            | Pourquoi ce n'est pas automatisé                                                                                     |
| ---------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Création des comptes Expo, Google Play, Apple Developer          | Identité légale, acceptation de contrats, vérification d'identité : seul le titulaire peut le faire.                 |
| Paiement des frais (Apple 99 USD/an ; Google déjà réglé)         | Moyen de paiement personnel.                                                                                         |
| `eas init`, connexion aux comptes                                | Lie le projet à **ton** compte ; aucun jeton n'est stocké dans le dépôt.                                              |
| Import du keystore Android / clés Apple / compte de service      | Ce sont des secrets de signature et d'accès : ils ne doivent jamais passer par Git ni par un agent automatique.      |
| Lancement des builds                                             | Consomme ton quota EAS ; la CI le fait seulement sur un tag que tu pousses.                                           |
| `eas submit` et promotion en production                          | Une mise en ligne est irréversible pour les utilisateurs : décision humaine après test interne / TestFlight.         |
| Questionnaires (Sécurité des données, IARC, public cible, confidentialité Apple, localisation en arrière-plan) | Déclarations légales engageant l'éditeur ; les réponses sont préparées dans `store/`, à relire et valider. |
| Vidéo de démonstration de la localisation en arrière-plan        | Doit être filmée sur un vrai appareil et hébergée sur ton compte YouTube.                                            |
| Captures d'écran                                                 | Générées par `npm run screenshots` (flow Maestro `app/.maestro/screenshots.yaml`, voir § 8 bis) puis vérifiées à l'œil ; la 08 (appairage KartBox) se fait à la main avec un vrai boîtier. |
| Mentions légales (`docs/legal.md`)                               | Informations sur l'éditeur que toi seul peux fournir (champs `<À COMPLÉTER>`).                                        |
| Publication des pages confidentialité / mentions légales          | Les stores exigent une URL publique : à fusionner sur `main` ou à héberger.                                           |
