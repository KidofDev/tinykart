# Restaurer une sauvegarde de production

Les sauvegardes sont produites chaque nuit par `.github/workflows/backup.yml` (artefact GitHub
`production-backup`, conservé 30 jours) : un fichier `backup-AAAAMMJJTHHMMSSZ.tar.gz.age` qui
contient `roles.sql`, `schema.sql` et `data.sql`, chiffré avec `age`.

> **Règle absolue : on restaure toujours dans un projet NEUF** (ou un projet de test), jamais en
> écrasant la production. Une fois la restauration vérifiée, on bascule l'app (URL + clé publishable)
> vers le nouveau projet, ou on reprend les données voulues table par table.

## 0. Matériel nécessaire

- La **clé privée age** (`AGE-SECRET-KEY-…`), rangée hors GitHub (gestionnaire de mots de passe).
  Sans elle, la sauvegarde est illisible, par conception.
- `age`, `psql` (PostgreSQL 17) et la CLI Supabase (`npx supabase`).
- Un projet Supabase vide, même région (`eu-west-3`), et son URI de connexion (**pooler en mode
  session** si ta machine n'a pas d'IPv6) : `postgresql://postgres.<ref>:<mot-de-passe>@<hôte-pooler>:5432/postgres`.

## 1. Récupérer et déchiffrer

```sh
# téléchargé depuis Actions → Backup production → Artifacts (un zip contenant le .age)
age -d -i cle-privee.txt backup-20261201T031700Z.tar.gz.age | tar -xzf -
ls   # roles.sql  schema.sql  data.sql
```

## 2. Préparer le projet neuf

1. Crée le projet (région `eu-west-3`), note le mot de passe de la base.
2. Active les mêmes extensions que la production (Database → Extensions) : `postgis`, `pg_cron`,
   `pg_net` (voir `docs/BACKEND_SETUP.md`). Le dump référence ces extensions.
3. Ne lance **pas** `supabase db push` avant : le dump contient déjà le schéma.

## 3. Restaurer (dans l'ordre)

```sh
export DB_URL='postgresql://postgres.<ref>:<mot-de-passe>@<hôte-pooler>:5432/postgres'

# 1) rôles personnalisés (les rôles Supabase existent déjà ; les erreurs « already exists » sont normales)
psql "$DB_URL" -f roles.sql

# 2) schéma
psql "$DB_URL" -v ON_ERROR_STOP=0 -f schema.sql

# 3) données (utilisateurs auth.* inclus), triggers désactivés pendant le chargement
psql "$DB_URL" -v ON_ERROR_STOP=1 -c "set session_replication_role = replica;" -f data.sql
```

> `supabase db dump` exclut déjà les schémas gérés par Supabase hors `auth` et `storage`. Si
> `schema.sql` signale des objets déjà présents (`storage`, `auth`), c'est attendu.

## 4. Vérifier

```sh
psql "$DB_URL" -c "select count(*) from auth.users;"
psql "$DB_URL" -c "select count(*) from public.sessions;"
npx supabase db lint --remote="<ref>" --password "<mot-de-passe>" --level warning
```

- Compare les comptes de lignes avec la production (tableau de bord → Table Editor).
- Vérifie que **RLS est activé** sur toutes les tables de `public` (cadenas) et que les fonctions
  (`sync_upsert`, `delete_my_account`, …) existent.
- Rejoue le déploiement des Edge Functions et des secrets sur le nouveau projet :
  `supabase functions deploy --remote=<ref>` et `supabase secrets set --remote=<ref> --env-file …`.
- Les **fichiers du Storage** ne sont pas dans le dump (seulement leurs métadonnées) : restaurer les
  buckets depuis une copie séparée si besoin (les traces GPS sont dans la base, `fixes_gz`).

## 5. Bascule

Mets à jour `EXPO_PUBLIC_SUPABASE_URL` et `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (secrets EAS),
reconfigure l'Auth (`supabase config push --remote=<ref>`, fournisseurs Google / Apple, SMTP) puis
publie un nouveau build. Les sessions de connexion des appareils seront invalides : les
utilisateurs se reconnectent, leurs données locales sont conservées et se resynchronisent.

## Test de restauration

Fais cet exercice **une fois avant le lancement** puis chaque trimestre, sur un projet jetable :
une sauvegarde jamais restaurée n'est pas une sauvegarde.

## Clé age : génération et rotation

```sh
age-keygen -o cle-privee.txt        # affiche la clé publique « age1… »
```

Mets la clé **publique** dans le secret GitHub `BACKUP_AGE_PUBLIC_KEY`. Garde `cle-privee.txt` dans
deux endroits distincts hors dépôt. Pour renouveler la clé : génère-en une nouvelle, remplace le
secret ; les anciennes sauvegardes restent lisibles avec l'ancienne clé privée (garde-la 30 jours).
