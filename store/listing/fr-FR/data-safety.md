# Google Play : Sécurité des données (réponses) — version avec comptes optionnels

À remplir à la soumission de la version qui contient les comptes. Si l'app est publiée **sans**
backend configuré (pas de `EXPO_PUBLIC_SUPABASE_*`), garder l'ancienne réponse « Aucune donnée
collectée » (historique git de ce fichier).

## Questions générales

| Question | Réponse |
| --- | --- |
| Votre appli collecte-t-elle ou partage-t-elle des données utilisateur des types requis ? | **Oui** (collecte seulement, uniquement pour les utilisateurs qui créent un compte) |
| Les données sont-elles chiffrées en transit ? | **Oui** (HTTPS/TLS vers Supabase) |
| Proposez-vous un moyen de demander la suppression des données ? | **Oui** : dans l'app (Réglages → Compte → Supprimer mon compte) et par la page web `docs/delete-account/` (URL à saisir dans « Suppression des données ») |
| Les utilisateurs peuvent-ils choisir si leurs données sont collectées ? | **Oui** : le compte est optionnel (« Continuer sans compte ») |

## Types de données collectés

Pour chaque type : collectées, **non partagées**, **traitement non éphémère**, **collecte facultative**,
finalités **Fonctionnement de l'appli** et **Gestion du compte**.

| Catégorie | Type | Finalités |
| --- | --- | --- |
| Informations personnelles | Adresse e-mail | Fonctionnement de l'appli, Gestion du compte |
| Informations personnelles | Nom (prénom du profil pilote) | Fonctionnement de l'appli |
| Informations personnelles | ID utilisateur | Fonctionnement de l'appli, Gestion du compte |
| Position | Position exacte (traces GPS des sessions sauvegardées) | Fonctionnement de l'appli |
| Activité dans l'appli | Autre contenu généré par l'utilisateur (sessions, tours, circuits, karts, notes de réglages) | Fonctionnement de l'appli |

**Non collectés** : position approximative, contacts, photos, audio, messages, informations
financières, santé, identifiant publicitaire, historique de navigation, diagnostics, plantages.

Résultat sur la fiche : « Aucune donnée partagée avec des tiers » · « Les données sont chiffrées en
transit » · « Vous pouvez demander la suppression des données ».

## Justification (à garder en cas de contrôle)

- **Sans compte**, rien ne quitte l'appareil, comme avant.
- **Avec compte**, l'envoi vers Supabase (sous-traitant, hébergement UE) sert uniquement à la
  sauvegarde et à la synchronisation. Google exclut les prestataires de service de la notion de
  partage.
- Connexion Google : l'appli reçoit un jeton d'identité ; Google n'est pas destinataire de données
  de l'appli.
- Localisation en arrière-plan : inchangée, traitée sur l'appareil. Seules les traces de sessions
  **enregistrées** sont sauvegardées avec le compte, pas la localisation basse précision du maintien KartBox.
- Aucun SDK d'analytics, de publicité ou de rapport de plantage. Permission `AD_ID` bloquée.
  Sauvegarde cloud Android désactivée (`allowBackup: false`).

## Apple : confidentialité de l'app (étiquette App Store)

« Données associées à vous » (_Data Linked to You_). Aucune donnée utilisée pour le suivi
(_tracking_). Finalité unique : **Fonctionnalités de l'app** (_App Functionality_).

| Catégorie Apple | Type |
| --- | --- |
| Coordonnées | Adresse e-mail ; Nom |
| Localisation | Localisation précise |
| Contenu utilisateur | Autre contenu utilisateur |
| Identifiants | Identifiant utilisateur |

Manifeste de confidentialité du binaire (`app.json` → `ios.privacyManifests`) : `NSPrivacyTracking = false`,
et les types `EmailAddress`, `Name`, `PreciseLocation`, `OtherUserContent`, `UserID`, chacun avec
« lié à l'utilisateur », sans suivi, finalité `AppFunctionality`.
