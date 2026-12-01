# Fiches confidentialité des stores — Chrono Karting

_Brouillon du 1er décembre 2026, à relire avant saisie. Source : [`privacy.md`](privacy.md) et
[`backend/SECURITY.md`](backend/SECURITY.md) §9. Ce n'est pas un avis juridique._

## Principes communs

- **Sans compte** : rien ne quitte le téléphone, donc rien n'est collecté. Seule exception : le
  fournisseur de tuiles de carte voit l'adresse IP (déclaré ci-dessous comme non partagé, à confirmer).
- **Avec compte** (optionnel) : les données listées ci-dessous sont collectées et stockées chez
  Supabase (UE, Paris). Aucune donnée n'est partagée avec un tiers pour son propre usage (les
  sous-traitants agissent pour nous).
- **Suppression** : dans l'appli (Réglages → Compte → « Supprimer mon compte ») et sans l'appli via
  la page `docs/delete-account/` (URL probable : `https://kidofdev.github.io/tinykart/delete-account/`,
  à vérifier après publication). Les deux stores l'exigent pour les appli avec compte : c'est couvert.
- **Politique de confidentialité** : URL publique de `docs/privacy.md` à renseigner (non connue ici).

---

## 1. Google Play — « Data safety » (sécurité des données)

### 1.1 Réponses générales

| Question | Réponse à saisir |
| --- | --- |
| L'appli collecte-t-elle des données utilisateur ? | **Oui** (uniquement si l'utilisateur crée un compte et active la synchro ou une fonction en ligne). |
| Des données sont-elles partagées avec des tiers ? | **Non** (les sous-traitants Supabase et GitHub agissent pour notre compte). |
| Les données sont-elles chiffrées en transit ? | **Oui** (HTTPS/TLS). |
| Les utilisateurs peuvent-ils demander la suppression de leurs données ? | **Oui** : dans l'appli et via la page web de suppression. |
| Le compte est-il obligatoire ? | **Non**. Sans compte, aucune donnée n'est collectée. |
| Données « éphémères » (traitées en mémoire, non stockées) | Seulement pour les messages du mode stand (voir tableau). |

### 1.2 Types de données

| Catégorie Play | Type | Collectée | Partagée | Facultative | Éphémère | Finalités |
| --- | --- | --- | --- | --- | --- | --- |
| Informations personnelles | **Nom** (prénom du profil, nom transmis par Google/Apple) | Oui | Non | Oui | Non | Gestion du compte, fonctionnalités de l'appli |
| Informations personnelles | **Adresse e-mail** | Oui | Non | Oui (requise pour créer un compte) | Non | Gestion du compte, communications de service (réinitialisation du mot de passe) |
| Informations personnelles | **Identifiants utilisateur** (identifiant de compte, pseudo) | Oui | Non | Oui | Non | Gestion du compte, classements, amis |
| Informations personnelles | **Autres informations** (niveau, type de kart, catégorie, unités, langue) | Oui | Non | Oui | Non | Fonctionnalités de l'appli |
| Localisation | **Localisation précise** (traces GPS des sessions) | Oui | Non | Oui | Non | Fonctionnalités de l'appli (sauvegarde et synchronisation des sessions) |
| Messages | **Autres messages dans l'appli** (consignes et temps du mode stand) | Oui | Non | Oui | **Oui** (non stockés) | Fonctionnalités de l'appli (mode stand) |
| Photos et vidéos | **Photos** (photo de profil) | Oui | Non | Oui | Non | Fonctionnalités de l'appli (profil) |
| Activité dans l'appli | **Autres actions** (sessions, tours, secteurs, amitiés, tours vérifiés) | Oui | Non | Oui | Non | Fonctionnalités de l'appli, gestion du compte |
| Activité dans l'appli | **Autres contenus générés par l'utilisateur** (circuits, noms, notes de réglage, numéros de kart, sessions en direct) | Oui | Non | Oui | Non | Fonctionnalités de l'appli |
| Identifiants d'appareil ou autres | **Autres identifiants** (numéro de série du boîtier KartBox ; adresse IP dans les journaux de connexion) | Oui | Non | Oui | Non | Fonctionnalités de l'appli, sécurité du compte |
| Informations et performances de l'appli | Diagnostics, journaux de plantage | **Non** | Non | — | — | Aucun outil de diagnostic ni de plantage n'est intégré à l'appli |

Non collectées : finances, contacts, santé et forme (voir point d'attention 1.3), audio, fichiers,
calendrier, navigation web, historique de recherche, applications installées.

### 1.3 Points d'attention Play

1. **Localisation en arrière-plan** : les traces sont enregistrées aussi écran verrouillé pendant une
   session (chronométrage). Il faut le déclarer comme collecte en arrière-plan, le justifier par le
   chronométrage, et afficher l'information à l'utilisateur dans l'appli avant de demander l'accès.
2. **Capteur de mouvement** (accélération, rotation, si le boîtier les envoie) : Play n'a pas de
   catégorie dédiée. Le déclarer dans « Localisation précise » (partie de la trace) et « Autres actions ».
   Ne pas le déclarer comme « Santé et forme » sauf si la fonction devient un suivi de performance physique.
3. **Adresse IP** : Play ne la liste pas explicitement ; elle est transmise à chaque requête serveur.
   Déclaration prudente sous « Autres identifiants ». À confirmer avec le support Play.
4. **Lien de suppression** : renseigner l'URL de la page `docs/delete-account/` dans le formulaire.

---

## 2. Apple — « App Privacy » (étiquettes de confidentialité)

Apple définit « collecté » comme « transmis hors de l'appareil **et conservé** au-delà du temps
nécessaire pour répondre à la requête ». Les messages du mode stand ne sont pas conservés : ils ne
sont donc pas déclarés. Tout le reste (compte, sessions, traces) l'est.

### 2.1 Données collectées (« liées à l'utilisateur », **pas de suivi**)

| Catégorie Apple | Type | Liée à l'utilisateur | Utilisée pour le suivi | Finalités |
| --- | --- | --- | --- | --- |
| Coordonnées | **Nom** | Oui | Non | Fonctionnalités de l'appli |
| Coordonnées | **Adresse e-mail** | Oui | Non | Fonctionnalités de l'appli (compte, réinitialisation du mot de passe) |
| Identifiants | **Identifiant utilisateur** (identifiant de compte, pseudo) | Oui | Non | Fonctionnalités de l'appli |
| Identifiants | **Identifiant d'appareil** (numéro de série du boîtier KartBox) | Oui | Non | Fonctionnalités de l'appli |
| Position | **Position précise** (traces GPS) | Oui | Non | Fonctionnalités de l'appli |
| Contenu utilisateur | **Photos ou vidéos** (photo de profil) | Oui | Non | Fonctionnalités de l'appli |
| Contenu utilisateur | **Autre contenu utilisateur** (circuits, noms, notes de réglage, sessions en direct) | Oui | Non | Fonctionnalités de l'appli |
| Données d'utilisation | **Autres données d'utilisation** (sessions, tours, amitiés, classements) | Oui | Non | Fonctionnalités de l'appli |

Toutes les finalités se limitent à « Fonctionnalités de l'appli ». Ne pas cocher « Analyse » ni
« Personnalisation du produit » : il n'y a ni statistiques ni profilage.

### 2.2 Réponses générales

- **Suivi (« Tracking »)** : **Non**. Aucune donnée n'est utilisée pour suivre l'utilisateur entre
  applis et sites appartenant à d'autres entreprises. Aucun SDK publicitaire.
- **Données non collectées** : achats, contacts, santé et forme, données sensibles, historique de
  navigation, historique de recherche, diagnostics, autres données.
- **Suppression de compte dans l'appli** : présente (exigence Apple 5.1.1(v)).
- **Sign in with Apple** : pris en charge ; l'adresse peut être masquée (relais Apple).

### 2.3 Point d'attention Apple

Si la fonction « capteur de mouvement » est considérée comme un suivi de forme physique, ajouter
« Santé et forme → Fitness » avec les mêmes réponses (liée, pas de suivi).

---

## 3. Incohérences à corriger avant publication

Ces points ont été relevés en comparant `privacy.md` et `backend/SECURITY.md`. Je n'ai rien modifié
dans le code ni dans la base.

1. **Avatar** : le brief dit que seuls le pseudo et les meilleurs tours sont publics. Le code expose
   aussi la photo de profil (`search_public_profiles`, `list_friends`, bucket `avatars` public par URL).
   `privacy.md` le dit ; à trancher. De plus `avatar_path` contient l'identifiant de l'utilisateur
   (SECURITY S7, non corrigé).
2. **Nom et photo Google/Apple** : stockés dans `raw_user_meta_data` (SECURITY §9), absents de l'ancienne
   politique, ajoutés dans la nouvelle. L'export ne les inclut pas (SECURITY S11) : le droit d'accès
   est incomplet tant que ce n'est pas corrigé.
3. **Sauvegardes** : l'ancienne politique annonçait 7 jours ; SECURITY et DATA_MODEL disent
   30 jours (artefacts GitHub). La politique est passée à 30 jours. L'équipe ops doit confirmer la
   durée réelle de rétention.
4. **Sous-traitants et transferts** : GitHub (sauvegardes) n'était pas listé. Supabase est une société
   américaine : confirmer le DPA, la liste des sous-traitants et la région `eu-west-3` à la création du
   projet (ARCHITECTURE §2 : « à vérifier »). Le fournisseur de tuiles reçoit l'IP.
5. **Capteur de mouvement (IMU)** : `privacy.md` et les deux fiches le déclarent dans les traces. Or
   CLAUDE.md classe le LSM6DS3 dans les prochaines étapes. Si l'IMU n'est pas encore envoyé, retirer
   les mentions correspondantes.
6. **Journaux de connexion (IP, user-agent)** : DATA_MODEL indique « selon le plan », sans durée
   précise. Il faut fixer une durée avant publication.
7. **Export et suppression** : `privacy.md` promet l'export. SECURITY S16 signalait un tri cassé sur
   `setups` ; le code semble corrigé (tri sur `session_id`), mais l'audit n'a pas été rejoué. À vérifier
   par le test e2e.
8. **Mode stand, pseudo** : STAND.md §1 dit que le pseudo transite dans le canal, alors que le tableau
   des messages ne le prévoit pas. Si le pseudo transite, « Éphémère » reste vrai mais il faut le noter.
9. **Localisation en arrière-plan** : Play exige une information dans l'appli et une justification ;
   rien de cela n'est vérifié ici.
10. **Âge** : la politique réserve la création de compte aux 15 ans et plus ; le public cible déclaré
    dans Play et App Store doit rester cohérent avec cette limite.

## 4. Décisions du lead (2026-12-01)

1. **Avatar** : public **uniquement si le profil est public** (avec le pseudo), sinon visible des seuls amis acceptés — c'est le comportement du code ; `privacy.md` le dit. L'uid dans le chemin de l'avatar est accepté (décision S7, `.team/DECISIONS.md`).
2. **Nom et photo Google/Apple** : l'export (`export-data`) doit inclure l'identité du compte (e-mail, fournisseurs, métadonnées utilisateur) → corrigé par `api` (tâche A10).
3. **Sauvegardes** : 30 jours (artefacts GitHub chiffrés, `backup.yml`) — valeur retenue.
4. **Sous-traitants / région** : à confirmer par le propriétaire à la création des projets (`docs/BACKEND_SETUP.md`) : région `eu-west-3`, DPA Supabase, GitHub pour les sauvegardes chiffrées.
5. **IMU** : l'app enregistre les mesures de mouvement **quand le boîtier KartBox les fournit** (trame `0006` du protocole, `imu_gz` / format CKT1) ; formulation « si votre boîtier en est équipé » conservée.
6. **Journaux de connexion** : durée fixée par Supabase selon le plan ; à reporter dans la politique par le propriétaire après vérification sur la page des tarifs.
7. **Export** : couvert par le test de bout en bout (exécution en CI).
8. **Mode stand** : le pseudo du pilote peut transiter dans le canal privé (éphémère, non conservé) ; mention ajoutée ci-dessus.
9. **Localisation en arrière-plan** : écran d'information existant (`app/permissions/background.tsx`, S19) ; justification Play à rédiger par le propriétaire lors de la soumission.
10. **Âge** : public cible des fiches = 15 ans et plus pour le compte (l'app sans compte reste tous publics).
