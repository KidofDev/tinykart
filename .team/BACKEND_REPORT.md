# Rapport final — mission « backend » (Supabase)

Branche : `backend` (depuis `redesign`), poussée sur GitHub (jamais `main`, jamais de push forcé, aucun déploiement). Date : 1er décembre 2026.
Équipe : lead + 4 agents Sonnet en panes wmux (`db`, `api`, `client`, `ops`), subagents `architect` (Opus : modèle de données, 2 audits de sécurité), `reviewer`, `test-runner`, `doc-writer`.

## En bref

L'app a un backend Supabase complet, versionné et testé :
- comptes (e-mail, Google natif, Apple), profils avec pseudo et profil public (non par défaut) ;
- synchro hors ligne d'abord (file locale, envoi par lots idempotent, curseurs, dernier modifié gagne, tombes) ;
- traces GPS/IMU compressées au format binaire `CKT1` (126 Ko pour 15 min à 25 Hz, ÷ 3,7) dans Storage ;
- suppression de compte et export RGPD (Edge Functions + page web de suppression pour Google Play) ;
- vérification anti-triche des tours (`verify-lap` recalcule avec `timing-core`, le même code que l'app) ;
- classements par circuit (tours vérifiés), classement des karts de location, amis, mode stand en direct (Realtime privé, consignes BOX / +2 tours / Pousse affichées en grand sur le Live) ;
- CI/CD, sauvegarde chiffrée, supervision des quotas.

**Sans compte et sans réseau, l'app se comporte exactement comme avant.**

## Où regarder

| Quoi | Où |
|---|---|
| Ce que tu dois faire (création des projets, clés, Google/Apple, secrets, déploiement) | `docs/BACKEND_SETUP.md` (checklist A, mise en prod L) |
| Architecture, environnements, synchro, dimensionnement | `docs/backend/ARCHITECTURE.md` |
| Modèle de données (tables, RLS, fonctions) | `docs/backend/DATA_MODEL.md` |
| Audit de sécurité (2 passes + relecture) | `docs/backend/SECURITY.md` |
| Mode stand (protocole) | `docs/backend/STAND.md` |
| Politique de confidentialité, fiches Play / App Store | `docs/privacy.md`, `docs/store-privacy.md` |
| Décisions (une ligne chacune) | `.team/DECISIONS.md` |

## Ce qui est fait (Definition of Done)

- [x] **Schéma** : 17 migrations (v1 publiée intacte + v2), PostGIS (`nearest_tracks`), seed local, types générés (`@chrono/db-types`, vérifiés en CI), RLS sur toutes les tables, quotas par utilisateur.
- [x] **Storage** `traces` (privé, ≤ 5 Mo/fichier, ≤ 100 Mo/utilisateur) et `avatars` (public, 1 par utilisateur) ; **Edge Functions** `delete-account`, `export-data`, `verify-lap`, `storage-gc` ; page web de suppression (`docs/delete-account/`).
- [x] **App branchée** : auth réelle (liens en PKCE), synchro v2, import des sessions locales, option Wi-Fi uniquement, erreurs de synchro visibles, suppression/export/profil, changement de mot de passe avec réauthentification.
- [x] **Fonctions en ligne** : classements, karts de location, mode stand, amis (demande / acceptation / blocage).
- [x] **Tests** : 688 tests app, 579 tests pgTAP (isolation entre utilisateurs pour chaque table et bucket, anonyme sans accès), 70 tests Deno des fonctions, 41 tests RLS v1, test de **bout en bout sur la vraie pile Supabase (vert sur GitHub)** : inscription → session hors ligne → synchro → 2e appareil → vérification → classement → accès croisé refusé → suppression → plus aucune donnée.
- [x] **CI/CD** : workflow `Backend` (gitleaks, `supabase start`, `db reset`, lint SQL, pgTAP, types, Deno, smoke test, e2e), staging automatique sur `main`, production **manuelle** (`workflow_dispatch` + saisie du ref + environnement protégé, depuis `main` uniquement), sauvegarde quotidienne chiffrée (age) en rôle lecture seule, supervision des quotas.
- [x] **Sécurité** : audit `architect` (3 bloquants + 6 importants corrigés, revalidation, relecture ciblée — verdict dans `SECURITY.md`).
- [x] **Docs** : BACKEND_SETUP, ARCHITECTURE, DATA_MODEL, SECURITY, STAND, confidentialité.

## Limites connues

- **Rien n'a tourné sur un vrai projet hébergé** (aucun projet créé : c'est à toi). La pile locale complète a tourné en CI GitHub ; ce poste n'a pas Docker.
- **Pas de test sur téléphone** : mode stand réel (Realtime), liens profonds, connexion Google/Apple native.
- **Anti-triche** : `verify-lap` prouve que les tours concordent avec la trace, pas que la trace est authentique.
- **Mode stand** : un invité malveillant peut diffuser de faux temps aux autres invités (signalé « Non vérifié » s'il se déclare pilote) ; les droits Realtime sont mis en cache jusqu'à 15 min après une exclusion.
- **Écrans non faits** (services prêts) : choix de l'avatar, recherche de profils publics, choix du centre d'un kart de location dans le catalogue.
- **Plan Free** : aucune sauvegarde automatique (d'où `backup.yml`) et mise en pause après 7 jours sans activité.
- Liens vérifiés (App Links / Universal Links) à ajouter pour qu'aucune autre appli ne revendique `chronokart://`.

## Ce qu'il te reste à faire

1. Suivre `docs/BACKEND_SETUP.md` section A : créer **staging** et **production** en `eu-west-3` (Paris), récupérer URL + clé publishable, SMTP, Google/Apple, secrets GitHub (environnements `staging`, `production`, `production-backup`), secrets Vault, rôle `backup_ro`, désactiver l'accès public Realtime.
2. Fusionner `backend` dans `main` quand tu veux publier → déploiement staging automatique ; puis lancer à la main le workflow **Deploy production**.
3. Mettre `EXPO_PUBLIC_SUPABASE_URL` et `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` dans EAS, faire un build et tester sur téléphone (auth, synchro, mode stand).
4. Recopier `docs/store-privacy.md` dans les fiches Play et App Store ; vérifier les points marqués « propriétaire » (durée des journaux, DPA Supabase).

## Coûts estimés

Hypothèse : 8 sessions de 15 min par pilote et par mois (dimensionnement dans `ARCHITECTURE.md` §7). Le premier goulot est le **Storage des traces KartBox** (~ 1 Mo / pilote / mois ; 60 Ko au téléphone à 1 Hz).

| Pilotes actifs | Plan | Coût mensuel estimé |
|---|---|---|
| jusqu'à ~ 80 avec KartBox (un an d'historique) ou quelques centaines au téléphone | Free (2 projets : staging + production) | **0 €**, mais pas de sauvegarde Supabase (backup.yml la remplace) et pause après 7 jours d'inactivité |
| lancement public, ou > 70 % d'un quota Free | Pro | **~ 25 $** (100 Go de Storage, 250 Go d'egress, 8 Go de base, sauvegardes 7 jours) |
| ~ 1 000 à 5 000 pilotes KartBox | Pro | ~ 25 à 35 $ (Storage 12-60 Go/an inclus jusqu'à 100 Go, egress dans les 250 Go) |
| > ~ 8 000 pilotes KartBox | Pro + dépassements | ~ 0,021 $/Go de Storage et 0,09 $/Go d'egress au-delà des quotas (à vérifier sur supabase.com/pricing) |

Le staging peut rester sur Free. PITR (restauration à la minute) : option à 100 $/mois, inutile au début.
