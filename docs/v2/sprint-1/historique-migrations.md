# Historique des migrations : passage à la migration de base

Rédigé le 3 décembre 2026 pour le sprint 1 de la v2. **Rien de ce document n'a été exécuté en production.** La bascule attend l'accord écrit d'Alvin et se fait juste avant la création de la branche de recette.

## En bref

- La production a enregistré 12 migrations entre juillet et novembre 2026. Aucune ne crée `projects`, `users`, `project_images` ni `config` : ces tables ont été faites à la main dans le dashboard. Rejoué sur une base vierge, cet historique échoue dès la deuxième migration.
- Une branche créée sans GitHub (dashboard ou outil MCP `create_branch`) se construit en rejouant cet historique. La branche de recette naîtrait donc en échec.
- La bascule remplace, dans la table d'historique de production, les 12 lignes par une seule : `20261203100000`, `schema_initial`, dont le texte est le fichier `supabase/migrations/20261203100000_schema_initial.sql`. Elle n'exécute rien sur le schéma : la base de production ne change pas.
- Les 12 lignes d'origine restent en production dans `supabase_migrations.schema_migrations_archive_20261203`. Une copie expurgée est dans `supabase/historique/`.
- Répétition sur le banc local, avec une copie de l'historique de production et la même image Postgres : la bascule, la vérification, le retour arrière et les trois gardes se comportent comme prévu, et les empreintes du schéma applicatif sont identiques avant et après.

## 1. Pourquoi l'ancien historique ne reconstruit pas la base

Chaque migration de 2026 a été rejouée seule, dans sa propre transaction, sur une base vierge du banc local (image `supabase/postgres:17.6.1.155`, rôle `postgres`, comme `apply_migration`) :

| Version | Nom | Contenu | Résultat sur base vierge |
|---|---|---|---|
| 20260716144448 | drop_unused_normalized_tables | supprime trois tables inutilisées, avec `if exists` | passe |
| 20260909142623 | add_localisation_photo_type | contrainte sur `project_images.type` | échec : `public.project_images` n'existe pas |
| 20260909142627 | add_commentaire_travaux | colonne de `projects` | échec : `public.projects` n'existe pas |
| 20260924073418 | handle_new_user_trigger | fonction et trigger d'inscription | passe |
| 20260928125012 | add_estime_toggles_charges_financement | six colonnes de `projects` | échec |
| 20260928133017 | add_frais_agence | colonne de `projects` | échec |
| 20260928144448 | add_scenario_comparaison | deux colonnes de `projects` | échec |
| 20261009153047 | secure_users_role | schéma `private`, `is_admin()`, droits et policies de `users` et `projects` | échec : `public.users` n'existe pas |
| 20261012142317 | add_users_phone | colonne `users.phone` et numéros | échec |
| 20261013102307 | normalize_users_full_name_casing | casse des noms | échec |
| 20261112094712 | create_villes_catalog | table `villes`, triggers, policies, 8 villes, bucket `villes` | échec : schéma `private` absent |
| 20261112122047 | add_projects_immeuble | colonne `projects.immeuble` | échec |

Joué dans l'ordre, comme le fait une branche, l'historique s'arrête à la deuxième migration. Même la quatrième, qui passe seule, laisserait un trigger sur `auth.users` qui écrit dans une table `public.users` absente : toute inscription échouerait.

Ce que les outils font de cet historique :
- **Branche sans GitHub** : elle rejoue les migrations enregistrées en production (section 2).
- **`supabase db push`** compare les versions des fichiers locaux à celles de la production. Une version présente seulement en production le fait refuser : « Remote migration versions not found in local migrations directory ».
- **`supabase db pull`** compare d'abord les deux listes de versions. Au moindre écart, il s'arrête : « The remote database's migration history does not match local files in supabase/migrations directory », en proposant des commandes `migration repair`. Si l'on recopiait les 12 fichiers pour mettre les listes d'accord, il construirait sa base fantôme à partir des fichiers locaux, et celle-ci échouerait à la deuxième migration, comme ci-dessus.
- **`supabase db diff`** ne lit pas l'historique distant, mais construit aussi sa base fantôme avec les fichiers de `supabase/migrations/` : même échec avec l'ancien historique, aucun problème avec la migration de base.
- Quand l'historique distant est vide (et le dossier local aussi), `db pull` fait un premier relevé complet : `pg_dump` du schéma avec le moteur migra, ou différence avec une base fantôme vide avec pg-delta. C'est la manière documentée de créer une migration de base. La nôtre a été construite à partir du catalogue de production et vérifiée par empreintes, ce qui évite le bruit d'un relevé automatique (droits redondants, extensions retirées).

## 2. Ce qu'une branche créée sans GitHub reçoit

État de la documentation Supabase fin 2026 (sources en fin de document).

| Élément | Sur la branche | Source |
|---|---|---|
| Schéma | Les migrations enregistrées en production sont rejouées dans l'ordre des versions. | Outil MCP `create_branch` : « This will apply all migrations from the main project to a fresh branch database. » Branching, étape Pull : « Retrieves database migrations from your main project (also initialises the migration history table when Branching via Dashboard) », puis étape Migrate. Branching via the dashboard, limites : « If you have run migrations on main, new branches will be created from existing migrations instead of a full schema dump. » |
| Données | Aucune : ni comptes, ni fiches, ni villes. | Branching : « Data-less: New branches do not start with any data from your main project. » `create_branch` : « production data will not carry over ». |
| Fichiers de seed | Aucun sans GitHub. Le seed vient de `supabase/seed.sql` par l'intégration GitHub, et doit être activé dans `config.toml` pour une branche persistante. | Branching (« Data-less » et étape Seed), GitHub integration (« Seeding »). |
| Buckets | Seulement ceux qu'une migration rejouée insère. La migration de base crée `project-images` et `villes`. | Database migrations (développement local) : « The buckets and objects themselves are rows in the storage tables so they won't appear in your schema ». Les buckets déclarés dans `config.toml` ne sont déployés qu'avec GitHub (Deployment & Branching). |
| Fichiers stockés | Aucun : photos des fiches, photos et cartes des villes absentes. | Working with branches, isolation : « Storage objects ». |
| Réglages Auth | Propres à la branche, non recopiés : confirmation d'email, SMTP Resend, modèles de mails en français, URL du site et URL de redirection sont à régler à la main. | Working with branches : « Each branch has its own: [...] Authentication settings ». Branching, étape Configure : « only available for Branching via GitHub ». |
| Secrets Vault | À poser sur la branche. | Configuration : « Secrets set for one branch are not automatically available in other branches. » |
| Rôles créés au dashboard | Non recopiés (le projet n'en a pas). | Branching via the dashboard, limites. |
| Extensions | Celles de la plateforme. La migration de base crée `uuid-ossp` s'il manque. La production n'a pas `pg_graphql` : une branche peut différer sur ce point, sans effet sur l'application, qui passe par PostgREST. | Constat en production. |

Conséquence pour la recette : après sa création, la branche reçoit les données d'essai par le script de peuplement prévu par la spécification (comptes de test, villes, échantillon de fiches), et ses réglages Auth et sa Vault à la main.

## 3. Ce que les 12 migrations contenaient et que la migration de base ne reprend pas

La comparaison a été faite objet par objet. Tout ce que ces migrations ont créé ou modifié dans le schéma est repris par la migration de base, vérifiée par 94 empreintes identiques à la production : colonnes, contraintes, index, fonctions et leurs droits, triggers, policies (`public`, `private`, `storage`), droits de table et de colonne, commentaires, buckets, schéma `private`, extensions.

Ne sont pas repris :
1. **Les 8 lignes de référence de `villes`** (Reims, Paris, Toulouse, Amiens, Nancy, Troyes, Épernay, Châlons-en-Champagne), insérées par `create_villes_catalog`. L'application en a besoin : select du wizard, page « La ville » de la fiche, chiffres de marché du PDF diagnostic (test R4). La production en compte 9 aujourd'hui, avec des valeurs retouchées depuis l'écran Villes. Elles relèvent du script de peuplement de la recette, pas d'une migration. Sans les fichiers du stockage, la page « La ville » retombe sur la composition typographique.
2. **Les mises à jour de lignes existantes** : téléphones et noms des comptes, rattachement des projets à leur ville. Sans objet sur une base vide.
3. **Les suppressions conditionnelles** : tables `financing`, `charges` et `scenarios`, policies `users_self` et `users_admin_all`. Sans objet.

Vérifié aussi : ces migrations ne créent aucune fonction hors de `public` et `private`, aucune extension, aucune tâche planifiée (`pg_cron` n'est pas installé) et ne touchent pas aux publications Realtime (`supabase_realtime` est vide). Le bucket `villes` est créé par `create_villes_catalog` et par la migration de base ; le bucket `project-images`, créé à la main, seulement par la migration de base.

Hors historique et hors migration de base : les 21 lignes de `public.config` (valeurs par défaut : honoraires, vacance, amortissements LMNP, etc.). Aucun fichier du dépôt ne lit cette table ; une branche n'en a pas besoin.

## 4. La bascule

### Principe

Dans une seule transaction : copier les 12 lignes dans une table d'archive, les supprimer de l'historique, puis enregistrer la migration de base comme appliquée, avec le texte exact du fichier. Le schéma de production n'est pas touché. Trois gardes annulent tout en cas de surprise : un historique qui n'est pas exactement celui attendu, une table d'archive déjà présente, un texte enregistré dont l'empreinte md5 diffère de celle du fichier.

### Prérequis

1. **Offre Pro active.** Les branches demandent un plan payant (Deployment & Branching : « Branching [...] requires the Pro Plan » ; Supabase MCP Server : « Branching (experimental) Requires a paid plan »).
2. **Accord écrit d'Alvin**, le jour même.
3. **Juste avant de créer la branche de recette**, sans aucune migration appliquée entre les deux. Une branche créée avant la bascule naît en échec : la supprimer et la recréer après.
4. **Schéma de production inchangé depuis le relevé des empreintes.** Le jour même, relancer `test/rls/empreintes.sql` en production (lecture seule, par `execute_sql`), comparer le résultat à `test/rls/empreintes_production.tsv`, puis lancer `test/rls/lancer.sh --empreintes`. Au moindre écart, la migration de base n'est plus fidèle : on s'arrête.
5. **Fichier de la migration de base inchangé.** `md5sum supabase/migrations/20261203100000_schema_initial.sql` (sous macOS : `md5 -q`) doit donner `755f50fab5465e16bf0b824af7737d15`, pour 17 723 octets. Le script contrôle cette empreinte.
6. **Exécution par psql**, depuis la racine du dépôt, avec la chaîne de connexion de production (bouton Connect du dashboard, « Session pooler » ou connexion directe), rôle `postgres`. **Jamais par `apply_migration`** : l'outil ajouterait sa propre ligne d'historique, avec une version à lui.
7. **Une sauvegarde récente** (sauvegarde quotidienne de l'offre Pro). Les 12 lignes sont de toute façon copiées dans la table d'archive.

### Script

Copier le script dans un fichier temporaire, par exemple `/tmp/bascule.sql`, puis :

```bash
cd ~/chemin/vers/Capsul-studio      # la racine du dépôt : le script lit le fichier par un chemin relatif
psql "<chaîne de connexion de production>" -X -f /tmp/bascule.sql
```

```sql
-- Bascule de l'historique des migrations : la migration de base remplace les 12 migrations de 2026.
-- Rien n'est exécuté sur le schéma : seule la table supabase_migrations.schema_migrations change.
-- À lancer avec psql depuis la racine du dépôt, jamais avec apply_migration (qui ajouterait sa propre ligne).
\set ON_ERROR_STOP on
\set contenu `cat supabase/migrations/20261203100000_schema_initial.sql; echo x`

begin;

-- 1. Garde : l'historique contient exactement les 12 versions attendues et l'archive n'existe pas encore.
do $$
declare
  attendues constant text[] := array[
    '20260716144448', '20260909142623', '20260909142627', '20260924073418',
    '20260928125012', '20260928133017', '20260928144448', '20261009153047',
    '20261012142317', '20261013102307', '20261112094712', '20261112122047'];
  presentes text[];
begin
  select coalesce(array_agg(version order by version), '{}') into presentes
    from supabase_migrations.schema_migrations;
  if presentes is distinct from attendues then
    raise exception 'Historique inattendu, bascule annulée : %', presentes;
  end if;
  if to_regclass('supabase_migrations.schema_migrations_archive_20261203') is not null then
    raise exception 'La table d''archive existe déjà, bascule annulée';
  end if;
end;
$$;

-- 2. Copie des 12 lignes, toutes colonnes comprises (auteur, clé d'idempotence, retour arrière).
create table supabase_migrations.schema_migrations_archive_20261203
  (like supabase_migrations.schema_migrations including all);
insert into supabase_migrations.schema_migrations_archive_20261203
  select * from supabase_migrations.schema_migrations;

-- 3. Suppression des 12 lignes de l'historique.
delete from supabase_migrations.schema_migrations
 where version in (select version from supabase_migrations.schema_migrations_archive_20261203);

-- 4. La migration de base est enregistrée comme appliquée, sans être exécutée.
--    psql retire le dernier saut de ligne d'une commande entre accents graves : le « x » ajouté par echo
--    le protège, et left(..., -1) retire ce « x ». Le texte enregistré est donc le fichier, octet pour octet.
insert into supabase_migrations.schema_migrations (version, name, statements)
values ('20261203100000', 'schema_initial', array[left(:'contenu', -1)]);

-- 5. Contrôles : au moindre écart, tout est annulé.
do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations_archive_20261203) <> 12 then
    raise exception 'Archive incomplète, bascule annulée';
  end if;
  if (select array_agg(version) from supabase_migrations.schema_migrations)
     is distinct from array['20261203100000'] then
    raise exception 'Historique inattendu après la bascule, bascule annulée';
  end if;
  if (select md5(statements[1]) from supabase_migrations.schema_migrations where version = '20261203100000')
     is distinct from '755f50fab5465e16bf0b824af7737d15' then
    raise exception 'Le texte enregistré diffère du fichier de la migration de base, bascule annulée';
  end if;
end;
$$;

commit;
```

La ligne enregistrée a la même forme que celles d'`apply_migration` : tout le texte dans un seul élément de `statements`. Les colonnes `created_by`, `idempotency_key` et `rollback` restent vides, comme avec la CLI.

### Vérification

```sql
-- Vérification après la bascule (lecture seule).
-- Attendu : une seule ligne, 20261203100000 | schema_initial | 1 | 17663 | 755f50fab5465e16bf0b824af7737d15
select version, name, array_length(statements, 1) as elements,
       length(statements[1]) as longueur, md5(statements[1]) as empreinte
  from supabase_migrations.schema_migrations
 order by version;

-- Attendu : 12 | 20260716144448 | 20261112122047
select count(*) as lignes_archivees, min(version) as premiere, max(version) as derniere
  from supabase_migrations.schema_migrations_archive_20261203;
```

`list_migrations` (MCP) ne montre plus qu'une migration, `schema_initial`. Avec la CLI, `supabase migration list` affiche `20261203100000` dans les colonnes LOCAL et REMOTE ; les fichiers du sprint 1 pas encore appliqués n'apparaissent que dans LOCAL, ce qui est normal.

### Retour arrière

Possible tant qu'aucune autre migration n'a été enregistrée en production depuis la bascule. Une branche déjà créée n'est pas concernée (elle est isolée) ; si le retour arrière vient d'un problème, la supprimer.

```sql
-- Retour arrière : remet les 12 lignes d'origine et retire la ligne de la migration de base.
-- Possible seulement tant qu'aucune autre migration n'a été enregistrée depuis la bascule.
\set ON_ERROR_STOP on

begin;

do $$
begin
  if to_regclass('supabase_migrations.schema_migrations_archive_20261203') is null then
    raise exception 'Table d''archive absente : rien à restaurer';
  end if;
  if (select count(*) from supabase_migrations.schema_migrations_archive_20261203) <> 12 then
    raise exception 'Archive incomplète : retour arrière refusé';
  end if;
  if (select coalesce(array_agg(version), '{}') from supabase_migrations.schema_migrations)
     is distinct from array['20261203100000'] then
    raise exception 'D''autres migrations sont enregistrées depuis la bascule : retour arrière refusé';
  end if;
end;
$$;

delete from supabase_migrations.schema_migrations where version = '20261203100000';
insert into supabase_migrations.schema_migrations
  select * from supabase_migrations.schema_migrations_archive_20261203;

do $$
begin
  if (select count(*) from supabase_migrations.schema_migrations) <> 12 then
    raise exception 'Restauration incomplète : retour arrière annulé';
  end if;
end;
$$;

drop table supabase_migrations.schema_migrations_archive_20261203;

commit;
```

### Sans psql (éditeur SQL du dashboard, ou `execute_sql` par Claude)

Retirer les lignes qui commencent par `\set`, et remplacer `left(:'contenu', -1)` par le contenu exact du fichier entre deux balises `$schema_initial$` (cette balise n'apparaît pas dans le fichier). Pour produire ce script sans copier-coller à la main, depuis la racine du dépôt :

```bash
python3 - > /tmp/bascule_editeur.sql <<'FIN'
import pathlib
script = pathlib.Path('/tmp/bascule.sql').read_text(encoding='utf-8')
contenu = pathlib.Path('supabase/migrations/20261203100000_schema_initial.sql').read_text(encoding='utf-8')
assert '$schema_initial$' not in contenu
script = ''.join(l for l in script.splitlines(keepends=True) if not l.startswith('\\set'))
script = script.replace("left(:'contenu', -1)", '$schema_initial$' + contenu + '$schema_initial$')
print(script, end='')
FIN
```

Le contrôle md5 de l'étape 5 refuse toute différence (une espace perdue, un saut de ligne final retiré par le copier-coller, des fins de ligne Windows) et annule alors toute la bascule. Pour le retour arrière, retirer de même la ligne `\set`. Même règle : jamais `apply_migration`.

### Équivalent avec la CLI Supabase, pour mémoire

```bash
supabase link --project-ref atgedsxwrbatrntupuwe
supabase migration list
supabase migration repair --status reverted 20260716144448 20260909142623 20260909142627 20260924073418 20260928125012 20260928133017 20260928144448 20261009153047 20261012142317 20261013102307 20261112094712 20261112122047
supabase migration repair --status applied 20261203100000
supabase migration list
```

Ce que font ces commandes en SQL (code source de la CLI, commit `7e95031` du 2 décembre 2026) :
- Elles créent au besoin le schéma `supabase_migrations` et la table (`version text primary key`, puis `statements text[]` et `name text`), puis travaillent dans une transaction.
- `--status reverted <versions>` : `DELETE FROM supabase_migrations.schema_migrations WHERE version = ANY($1)`. Les lignes sont perdues, sans archive.
- `--status applied <version>` : la CLI lit `supabase/migrations/<version>_*.sql` (refus si le fichier manque, avant toute écriture), le découpe en instructions, puis `INSERT INTO supabase_migrations.schema_migrations(version, name, statements) VALUES($1, $2, $3) ON CONFLICT (version) DO UPDATE SET name = EXCLUDED.name, statements = EXCLUDED.statements`. `statements` contient alors une instruction par élément, et non le fichier en un seul élément.
- Sans aucune version, `repair` vide la table (`TRUNCATE`) et, avec `--status applied`, y inscrit tous les fichiers locaux. Une fois les fichiers du sprint 1 présents dans `supabase/migrations/`, ce serait les déclarer appliqués sans les avoir joués : toujours donner les versions.
- Aucune des deux n'exécute le SQL des migrations : la page Database Migrations précise que `migration repair` ne modifie que la table de suivi (« updates the tracking table only »), sans appliquer ni annuler aucun SQL.

Le script SQL est préféré : il garde les 12 lignes complètes dans la table d'archive, contrôle l'empreinte du texte enregistré et permet un retour arrière exact. Avec la CLI, un retour arrière à l'identique est impossible : `--status applied` relit des fichiers de `supabase/migrations/` et les découpe, alors que les copies de `supabase/historique/` sont expurgées et que les lignes d'origine contenaient le texte en un seul élément.

## 5. Juste après la bascule

1. Créer la branche de recette, persistante, car une branche d'aperçu se met en pause après inactivité (Branching : « Preview Branches [...] are automatically paused after inactivity »). Au choix : `supabase --experimental branches create --persistent` (page Configuration), ou le dashboard, qui demande d'activer l'aperçu « Branching via dashboard » et dont le premier clic est réservé au propriétaire ou à un administrateur, puis une conversion en branche persistante. L'outil MCP `create_branch` crée une branche d'aperçu, facturée à l'heure, et ne s'utilise qu'avec l'accord d'Alvin.
2. Vérifier que son premier déploiement a réussi (étape Migrate dans les journaux de la branche), que son historique ne contient que `20261203100000`, et que `test/rls/empreintes.sql` y donne les mêmes lignes qu'en production, extensions de plateforme mises à part.
3. Peupler la branche (script de peuplement), régler son Auth et sa Vault, puis y appliquer les migrations du sprint 1.
4. Garder la table d'archive : elle sert au retour arrière et documente l'ancien historique. Aucun outil ne la lit, et le schéma `supabase_migrations` n'est pas exposé par l'API (propriétaire `postgres`, aucun droit pour `anon` ni `authenticated`).

## 6. Nommer les migrations suivantes

### Règles

1. **Un fichier par migration** : `supabase/migrations/AAAAMMJJHHMMSS_nom.sql`. Les 14 chiffres sont la version enregistrée dans `supabase_migrations.schema_migrations`, en heure UTC ; le reste est la colonne `name`, en snake_case sans accent. La CLI ne reconnaît que ce motif (`^([0-9]+)_(.*)\.sql$`) et ne compare que les versions (migration list : « Only the timestamps are compared »).
2. **La version de référence est celle de la production** : c'est elle que rejouent les nouvelles branches et que compare la CLI.
3. **`apply_migration` ne laisse pas choisir la version.** L'outil ne prend que `name` et `query`, et l'API sous-jacente (`POST /v1/projects/{ref}/database/migrations`) seulement `query`, `name` et `rollback`. La plateforme prend l'heure UTC de l'exécution, à la seconde : les 8 villes de `create_villes_catalog` portent la date de création du 12 novembre 2026 à 09:47:12 UTC, pour la version `20261112094712`. Le texte entier est enregistré en un seul élément de `statements`, avec l'adresse du compte qui l'a appliqué dans `created_by`.
4. **Un fichier appliqué ne se modifie plus** : une branche rejoue le texte enregistré, pas le fichier du dépôt. Une correction est une nouvelle migration.
5. **Versions strictement croissantes**, toutes postérieures à `20261203100000`, jamais deux fichiers avec la même version. Le banc local applique les fichiers dans l'ordre de leur nom.
6. **Données** : une donnée de référence dont l'application a besoin partout (par exemple les modèles de tâches) passe par une migration, donc par chaque branche. Les données d'essai (comptes, villes, fiches) passent par le script de peuplement.

### Déroulé par défaut (`apply_migration`, section 13 de la spécification, Alvin n°5)

1. Créer le fichier avec une version provisoire, l'heure UTC du moment : `date -u +%Y%m%d%H%M%S` (par exemple `20261208143000_socle.sql`). Le tester sur le banc local.
2. L'appliquer sur la branche de recette par `apply_migration` : `name` = la partie nom du fichier, `query` = le contenu du fichier, à l'identique.
3. Après validation, l'appliquer en production de la même façon.
4. Relever la version donnée par la production et renommer le fichier (`git mv`) dans le même commit :
   ```sql
   select version, name from supabase_migrations.schema_migrations order by version desc limit 5;
   ```
   Quand la migration a un script d'annulation dans `supabase/retour_arriere/` (c'est le cas des quatre migrations du sprint 1), le renommer dans le même commit, avec la même nouvelle version, pour qu'il porte toujours le nom de fichier de sa migration. Par exemple, pour le socle :
   ```bash
   git mv supabase/migrations/20261203100100_v2_socle.sql supabase/migrations/<version>_v2_socle.sql
   git mv supabase/retour_arriere/20261203100100_v2_socle.sql supabase/retour_arriere/<version>_v2_socle.sql
   ```
   Rien d'autre à changer : les scripts d'annulation citent les migrations par leur nom, les commandes de `supabase/retour_arriere/README.md` trouvent leurs fichiers par ce nom, `test/rls/lancer.sh` applique les fichiers dans l'ordre de leur nom et `test/rls/essai_sur_existant.sh` trouve le socle par son nom (essayé sur une copie du dépôt renommée avec des versions de production fictives : README, banc et répétition passent sans changement).
5. Contrôler l'alignement : les deux listes suivantes doivent être identiques, ligne pour ligne (ou `supabase migration list`, colonnes LOCAL et REMOTE) :
   ```bash
   ls supabase/migrations | grep -E '^[0-9]{14}_.*\.sql$'
   ```
   ```sql
   select version || '_' || name || '.sql' from supabase_migrations.schema_migrations order by version;
   ```

### La branche de recette après une application en production

Avec ce déroulé, le même contenu porte une version sur la branche (heure de l'étape 2) et une autre en production (heure de l'étape 3). Il ne faut alors ni « Update branch » dans le dashboard, ni `rebase_branch` : ils rejoueraient la version de production par-dessus le contenu déjà présent, et la branche échouerait (« Migration conflicts must be manually resolved on the preview branch »). Deux remèdes : recréer la branche puis la repeupler, ou réaligner son historique sur la branche elle-même (`update supabase_migrations.schema_migrations set version = '<version de production>' where version = '<version de la branche>';`). La remise à zéro prévue avant chaque démonstration (`reset_branch`) doit être suivie d'une vérification : l'historique de la branche est-il bien celui de la production ?

### Deux variantes qui évitent le renommage, à trancher par Alvin

- **Passer en production par la fusion de la branche** (demande de fusion du dashboard, ou `merge_branch`) au lieu d'un second `apply_migration` : la plateforme applique à la production les migrations de la branche, qui devraient alors garder leur version. Le fichier prend la version de la branche dès l'étape 2. À vérifier sur une première migration sans risque, car la gestion des branches par le dashboard est encore en alpha publique.
- **Appliquer avec la CLI** (`supabase db push`, sur la branche avec sa chaîne de connexion, puis en production) : la CLI enregistre la version du nom de fichier (db push : « a new row will be inserted into the migration history table with timestamp as its unique id »), sans renommage. Il faut la CLI et les mots de passe des bases, que Claude n'a pas dans une session en ligne.

## 7. Points d'attention

- L'en-tête de la migration de base renvoie à `supabase/historique/` et à ce document depuis le 3 décembre (il citait d'anciens emplacements). L'empreinte md5 et les longueurs de ce document ont été mises à jour en même temps. Toute modification du fichier, même d'un commentaire, change son empreinte : avant la bascule, il faut alors mettre à jour l'empreinte et les longueurs de ce document ; après la bascule, ne plus jamais le modifier, puisque les branches rejouent le texte enregistré.
- La table d'historique de production, puis la table d'archive, contiennent des données personnelles (adresses et téléphones de l'équipe dans deux migrations), comme aujourd'hui. Elles ne sont lisibles que par `postgres`.
- Le texte passé à `apply_migration` doit être le contenu du fichier, sans reformatage : c'est ce texte que les branches rejoueront, et la comparaison avec le dépôt n'a de sens qu'à cette condition.
- Le banc local (`test/rls/lancer.sh`) ne lit pas la table d'historique : il applique les fichiers de `supabase/migrations/` dans l'ordre de leur nom. La bascule ne change rien pour lui.

## Sources

Documentation Supabase consultée le 3 décembre 2026 :
- Branching : https://supabase.com/docs/guides/deployment/branching
- Branching via the dashboard : https://supabase.com/docs/guides/deployment/branching/dashboard
- Working with branches : https://supabase.com/docs/guides/deployment/branching/working-with-branches
- Configuration (branches) : https://supabase.com/docs/guides/deployment/branching/configuration
- GitHub integration : https://supabase.com/docs/guides/deployment/branching/github-integration
- Troubleshooting (branches) : https://supabase.com/docs/guides/deployment/branching/troubleshooting
- Deployment & Branching : https://supabase.com/docs/guides/deployment
- Supabase MCP Server : https://supabase.com/docs/guides/ai-tools/mcp
- Database Migrations : https://supabase.com/docs/guides/deployment/database-migrations
- Database migrations (développement local) : https://supabase.com/docs/guides/local-development/database-migrations
- Local development workflow : https://supabase.com/docs/guides/local-development/cli-workflows
- CLI, migration repair : https://supabase.com/docs/reference/cli/supabase-migration-repair
- CLI, migration list : https://supabase.com/docs/reference/cli/supabase-migration-list
- CLI, migration new : https://supabase.com/docs/reference/cli/supabase-migration-new
- CLI, db push : https://supabase.com/docs/reference/cli/supabase-db-push
- CLI, db pull : https://supabase.com/docs/reference/cli/supabase-db-pull
- CLI, db diff : https://supabase.com/docs/reference/cli/supabase-db-diff
- API de gestion, Apply a database migration : https://supabase.com/docs/reference/api/v1-apply-a-migration
- Supabase for Platforms (comportement de l'API de migration et de la fusion) : https://supabase.com/docs/guides/integrations/supabase-for-platforms

Descriptions des outils du serveur MCP Supabase : `create_branch`, `apply_migration`, `rebase_branch`, `reset_branch`, `merge_branch`.

Code source de la CLI Supabase (https://github.com/supabase/cli, commit `7e95031`, 2 décembre 2026) : `apps/cli/src/command-internal/migration-history.ts` (requêtes de l'historique, rapprochement des versions), `apps/cli/src/commands/migration/repair/repair.handler.ts`, `apps/cli/src/command-internal/db-pull-run.ts`, `apps/cli/src/command-internal/migration-pending.ts` (refus de `db push`), `packages/api/src/generated/openapi.json` (corps des requêtes de migration de l'API de gestion).

Constats en production, en lecture seule, le 3 décembre 2026 : contenu et structure de `supabase_migrations.schema_migrations`, extensions, publications, fonctions, triggers, lignes de `config`, date de création des villes. Répétition locale : banc `test/rls/` (image `supabase/postgres:17.6.1.155`), base dédiée.
