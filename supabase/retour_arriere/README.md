# Annulation des migrations du sprint 1 de la v2

Rédigé le 3 décembre 2026. **Rien de ce dossier n'a été exécuté en production.** Les quatre scripts ont été éprouvés sur le banc local (image `supabase/postgres:17.6.1.155`, celle de la production), voir la section 10.

## En bref

| Ordre | Script de ce dossier | Nom pour `apply_migration` | Ce qu'il annule |
|---|---|---|---|
| 1 | `20261203100400_v2_rpc_clients.sql` | `annulation_rpc_clients` | `creer_client` et `clients_similaires` |
| 2 | `20261203100300_v2_droits_clients.sql` | `annulation_droits_clients` | policies, triggers de garde et fonctions de droits des clients, personnes, villes recherchées et partenaires |
| 3 | `20261203100200_v2_squelette.sql` | `annulation_squelette` | les 13 tables du suivi, `projects.client_id`, les journaux internes |
| 4 | `20261203100100_v2_socle.sql` | `annulation_socle` | le socle : retour exact à la migration de base |

- Chaque script porte le nom de la migration qu'il annule et s'applique **dans l'ordre inverse des migrations**. On peut s'arrêter après n'importe lequel (les RPC seules, puis aussi les droits, etc.), jamais en sauter un : le script refuse alors en nommant les annulations à appliquer d'abord.
- Chaque script tient en une transaction, en rôle `postgres`, avec les bornes de verrouillage des migrations en tête (5 s par attente de verrou, 6 s en tout), et se termine par un contrôle final. Il refuse, par une exception et sans rien changer :
  - s'il est joué une seconde fois, ou hors de l'ordre ;
  - en présence d'un objet qu'il ne connaît pas, d'une migration plus récente ou posé à la main. La section 8 dit exactement ce que chaque script examine, et ce qu'il ne voit pas ;
  - quand des données dont la perte compte existent : des lignes dans les tables du suivi ou une fiche rattachée à un client (`annulation_squelette`), un compte inactif (`annulation_socle`).
- `annulation_socle` efface aussi, **sans refus**, les fonctions des comptes et les lignes de `private.fiches_supprimees` (dernier propriétaire de chaque fiche supprimée pendant la v2), en plus des drapeaux d'activation (tous à vrai, puisqu'un compte inactif la fait refuser). Un avis compte les fonctions et les lignes effacées, mais `apply_migration` ne l'affiche peut-être pas : les relevés de la section 2 sont la vraie garantie.
- Deux garde-fous seulement se forcent, par la ligne `set local capsul.annulation_forcee = 'on';` : les données du suivi (`annulation_squelette`) et les comptes inactifs (`annulation_socle`). Voir la section 4.
- L'historique va toujours de l'avant : la migration reste dans l'historique de la production et son annulation s'y ajoute, sous la version que `apply_migration` lui donne. Le texte appliqué est copié dans `supabase/migrations/` sous cette version, pour que le dépôt et la production gardent le même historique, et qu'une branche rejoue la migration puis son annulation.
- **L'annulation du socle rouvre les failles d'avant la v2** (section 7) : c'est le dernier recours.
- Les noms de fichiers, les en-têtes et les messages citent les versions provisoires des migrations (`20261203100100` à `20261203100400`). Quand les migrations prennent leur version de production (`git mv`, `docs/v2/sprint-1/historique-migrations.md`, section 6), renommer ces fichiers de la même façon ; leur texte n'a pas besoin de changer.

## 1. Quand annuler

Une annulation est un dernier recours. Chercher d'abord une migration corrective : une nouvelle migration, sous un nouveau nom, garde les données et les droits.

Annuler quand une migration du sprint 1 casse l'application en service et qu'aucune correction ne peut passer à temps :

| Problème | Annulations à appliquer |
|---|---|
| L'écran « Nouveau client » ou la détection des doublons échoue | `annulation_rpc_clients` seule |
| Les droits des clients sont faux (un chargé ne peut pas modifier un client qu'il devrait, ou peut modifier celui d'un autre) | 1 et 2 ; les données restent, mais plus personne n'y accède par l'API |
| Une table du suivi ou `projects.client_id` gêne | 1, 2 et 3 |
| Fiches, photos, villes, inscription ou connexion cassées depuis le socle | les quatre |

Tant que les écrans du suivi ne sont pas en service (tables du suivi vides) et qu'aucun compte n'est inactif, les quatre annulations passent sans réglage (constaté sur les données de la répétition, section 10, essais (e) et (f)). Sont alors perdus, sans refus : les drapeaux d'activation (tous à vrai), les fonctions des comptes et les lignes de `private.fiches_supprimees`. D'où les relevés de la section 2.

## 2. Avant d'annuler

1. Accord écrit d'Alvin. Heure creuse : les annulations verrouillent des tables de l'application quelques instants (une requête anonyme, comme celle du PDF diagnostic, échoue au-delà de 3 s d'attente), et une connexion en cours peut échouer une fois pendant les annulations des droits et du socle, un envoi de photo pendant celle du socle (section 3, étape 2).
2. Sauvegarde : la sauvegarde quotidienne de l'offre Pro, et un `pg_dump` juste avant (spécification, section 13, Alvin n°9).
3. L'application d'abord : redéployer une version qui ne se sert plus de ce qu'on retire.
   - `annulation_rpc_clients` : aucun appel à `creer_client` ni à `clients_similaires` (drapeau `SUIVI_ACTIF` éteint).
   - `annulation_droits_clients`, `annulation_squelette` : aucun écran du suivi (`SUIVI_ACTIF` éteint).
   - `annulation_socle` : aucune lecture de `users.actif` ni de `users.fonctions` (écran d'attente, `estAdministrateur`, libellé « Admin ») ; sinon toute lecture de `users` échoue (42703) pour tout le monde.
   Le code en service le 3 décembre ne lit aucun de ces objets.
4. Avant `annulation_socle`, relevés gardés hors du dépôt (données personnelles) ; ils servent si le socle est appliqué de nouveau, qui active tous les comptes, vide les fonctions et repart d'une table `private.fiches_supprimees` vide (section 9) :
   ```sql
   -- Comptes : qui est actif, fonctions de chacun.
   select id, email, full_name, role, actif, fonctions from public.users order by email;
   -- Dernier propriétaire de chaque fiche supprimée pendant la v2 (nettoyage de son dossier de photos).
   select id, charge_id, supprimee_le from private.fiches_supprimees order by supprimee_le;
   ```
5. Avant `annulation_squelette`, si les tables du suivi ont des lignes (le script donne leur nombre en refusant) ou si une fiche est rattachée à un client : exporter les tables du suivi **et les rattachements des fiches**, qui vivent dans `projects.client_id` (une colonne de `projects`, qu'aucun export des tables du suivi ne contient ; sans eux, les opérations rattachées à une fiche ne se réimportent pas). Avec `pg_dump` et `psql` en version 17, la chaîne de connexion du dashboard (Connect, « Session pooler », rôle `postgres`) dans `$BASE`, depuis un dossier de travail hors du dépôt :
   ```bash
   # 1. Tables des clients
   pg_dump "$BASE" --data-only --table=public.partenaires --table=public.clients --table=public.contacts \
     --table=public.client_villes > suivi_clients.sql
   # 2. Rattachements des fiches (date de modification comprise, pour la reposer telle quelle)
   psql "$BASE" -X -v ON_ERROR_STOP=1 -c "\copy (select id, client_id, updated_at from public.projects where client_id is not null order by id) to 'rattachements.csv' with (format csv, header)"
   # 3. Le reste du suivi et les journaux internes
   pg_dump "$BASE" --data-only --table=public.operations --table=public.operation_membres \
     --table=public.operation_partenaires --table=public.modeles_taches --table=public.activites --table=public.taches \
     --table=public.documents --table=public.notifications --table=public.emails --table=private.journal_erreurs \
     --table=private.journal_cron --table=private.resumes_envoyes > suivi_reste.sql
   ```
   `pg_dump` avertit d'une clé étrangère circulaire sur `clients` (le parrain est un autre client) : sans conséquence, la table se recharge en une seule commande et la clé est vérifiée à la fin de celle-ci (constaté sur le banc local). Les trois fichiers contiennent des données personnelles : ne jamais les mettre dans le dépôt.
6. Avant `annulation_socle` : traiter les comptes inactifs (section 6).
7. Si la branche de recette existe, y répéter d'abord l'annulation.

## 3. Appliquer une annulation par `apply_migration`

1. `apply_migration` avec `name` = le nom donné dans le tableau « En bref » (`annulation_rpc_clients`, par exemple) et `query` = le contenu du fichier, **à l'identique** (ou sa version forcée, section 4). La plateforme l'exécute en rôle `postgres`, dans une seule transaction, et l'enregistre dans `supabase_migrations.schema_migrations` sous sa propre version, l'heure UTC de l'exécution : elle ne laisse pas choisir la version.
2. Si le script refuse, son message dit pourquoi et quoi faire ; rien n'a changé dans le schéma. Vérifier avec `list_migrations` qu'aucune ligne n'a été ajoutée à l'historique. Relancer à l'identique quand le message est l'un de ceux-ci (rien n'a changé non plus) :
   - « canceling statement due to lock timeout » ou « terminating connection due to transaction timeout » : une autre session tenait une table ;
   - « deadlock detected » : interblocage avec une connexion en cours (`annulation_droits_clients`, `annulation_socle`) ou un envoi de photo en cours (`annulation_socle`). Ces deux annulations touchent à des policies, et supautils 3.4.0 (corrigé en 3.4.4) verrouille alors les tables d'auth, de storage et de realtime une par une, dans son propre ordre. PostgreSQL annule l'une des deux transactions : le plus souvent la connexion ou l'envoi, qui échoue une fois et passe quand la personne recommence (constaté sur le banc local, section 10) ; si c'est l'annulation, elle n'a rien changé.
   `annulation_rpc_clients` et `annulation_squelette` ne touchent à aucune policy : une connexion en cours ne les gêne pas.
3. Relever la version donnée par la production :
   ```sql
   select version, name, md5(statements[1]) from supabase_migrations.schema_migrations order by version desc limit 5;
   ```
4. Copier le texte appliqué dans `supabase/migrations/`, sous cette version, et comparer les empreintes :
   ```bash
   cp supabase/retour_arriere/20261203100400_v2_rpc_clients.sql supabase/migrations/<version>_annulation_rpc_clients.sql
   md5sum supabase/migrations/<version>_annulation_rpc_clients.sql   # sous macOS : md5 -q ; même valeur que ci-dessus
   ```
   Pour une annulation forcée, copier le texte forcé, celui qui a été appliqué. Les fichiers de ce dossier ne changent pas : ils resservent si la migration est appliquée de nouveau, puis annulée encore.
5. Dans le même commit, adapter les tests : le banc local applique désormais aussi l'annulation (et `test/rls/lancer.sh` vérifie qu'elle commence par ses deux lignes de bornes). Constaté sur le banc :
   - après `annulation_rpc_clients` seule, seul `05_rpc.sql` échoue (28 tests sur 39) ;
   - après `annulation_droits_clients`, aussi `03_clients.sql` (66 sur 88), `04_partenaires.sql` (14 sur 23) et `08_session_api.sql` (8 sur 13) ;
   - après `annulation_squelette`, `donnees_test.sql` ne se charge plus (`public.partenaires` absente), ni après `annulation_socle` (`users.actif` absente) ;
   - `test/rls/essai_sur_existant.sh` applique aussi les annulations : après les quatre, 12 vérifications sur 52 du scénario 1 échouent (elles décrivent la v2), les autres scénarios passent.
6. Contrôler l'alignement du dépôt et de la production comme pour toute migration (`docs/v2/sprint-1/historique-migrations.md`, section 6).

Une fois les quatre annulations faites, l'historique de la production se lit : `schema_initial`, `v2_socle`, `v2_squelette`, `v2_droits_clients`, `v2_rpc_clients`, `annulation_rpc_clients`, `annulation_droits_clients`, `annulation_squelette`, `annulation_socle`. Une branche neuve le rejoue sans erreur (constaté sur le banc, section 10).

## 4. Forcer une annulation

Seuls deux garde-fous se forcent :
- `annulation_squelette` : des lignes dans les tables du suivi ou dans les journaux internes, ou une fiche rattachée à un client. Le réglage les supprime avec les tables ; les exporter d'abord (section 2, étape 5) ;
- `annulation_socle` : un compte inactif, banni ou non (section 6). Le réglage atteste qu'ils ont été traités.

Jamais : l'ordre des annulations, une annulation déjà faite, un objet inattendu. Pour ceux-là, le réglage ne change rien.

Le réglage est une ligne ajoutée **juste après** les deux lignes de bornes, jamais avant (le banc vérifie que tout fichier de `supabase/migrations/` commence par elles) :

```sql
set local lock_timeout = '5s';
set local transaction_timeout = '6s';
set local capsul.annulation_forcee = 'on';
```

Pour produire la version forcée sans erreur de copie, depuis la racine du dépôt :

```bash
awk '{ print } /^set local transaction_timeout = .6s.;$/ && !fait { print "set local capsul.annulation_forcee = '\''on'\'';"; fait = 1 }' \
  supabase/retour_arriere/20261203100200_v2_squelette.sql > /tmp/annulation_squelette_forcee.sql
```

C'est ce texte qu'on passe à `apply_migration` et qu'on copie dans `supabase/migrations/`. Rejoué sur une branche neuve, sans données, il passe de la même façon.

## 5. Voie de secours : éditeur SQL du dashboard

Quand `apply_migration` n'est pas disponible. On joue alors le script et sa ligne d'historique dans une seule transaction, avec un contrôle de l'empreinte du texte enregistré. Pour produire ce fichier sans copier-coller à la main, depuis la racine du dépôt (remplacer le fichier et le nom, ou donner le fichier forcé) :

```bash
python3 - supabase/retour_arriere/20261203100400_v2_rpc_clients.sql annulation_rpc_clients > /tmp/annulation_editeur.sql <<'FIN'
import hashlib, pathlib, sys
fichier, nom = sys.argv[1], sys.argv[2]
texte = pathlib.Path(fichier).read_text(encoding='utf-8')
assert '$annulation$' not in texte
empreinte = hashlib.md5(texte.encode('utf-8')).hexdigest()
version = "to_char(now() at time zone 'UTC', 'YYYYMMDDHH24MISS')"
print('begin;')
print(texte, end='' if texte.endswith('\n') else '\n')
print(f"""
-- Ligne d'historique, comme apply_migration l'aurait écrite (version : heure UTC de la transaction).
insert into supabase_migrations.schema_migrations (version, name, statements)
values ({version}, '{nom}', array[$annulation${texte}$annulation$]);
do $$
begin
  if (select md5(statements[1]) from supabase_migrations.schema_migrations where version = {version})
     is distinct from '{empreinte}' then
    raise exception 'texte enregistré différent du fichier : rien n''est appliqué';
  end if;
end $$;
select version, name, md5(statements[1]) from supabase_migrations.schema_migrations where version = {version};
commit;""")
FIN
```

Coller le contenu de `/tmp/annulation_editeur.sql` dans l'éditeur SQL (ou `psql "<chaîne de connexion>" -X -v ON_ERROR_STOP=1 -f /tmp/annulation_editeur.sql`, rôle `postgres`). La dernière requête affiche la version enregistrée. Si le script refuse, toute la transaction est annulée, ligne d'historique comprise. La ligne écrite a la forme de celles d'`apply_migration` (tout le texte dans un seul élément de `statements`) ; `created_by` reste vide, comme avec la CLI. Puis reprendre la section 3, étapes 3 à 6.

Ne jamais jouer le script seul dans l'éditeur sans sa ligne d'historique : le dépôt et la production n'auraient plus le même historique, et une branche ne rejouerait pas l'annulation.

## 6. Comptes inactifs, avant d'annuler le socle

Après l'annulation du socle, il n'y a plus de compte inactif : tout compte qui se connecte retrouve les droits d'avant la v2 (ses fiches, toutes les villes en lecture et en écriture, tout le bucket `project-images` en liste, dépôt et suppression). **Un admin désactivé redevient admin**, avec toutes les fiches et tous les comptes : la `private.is_admin()` de la migration de base ne regarde pas `actif`. Le script refuse donc tant qu'un compte est inactif (inscrit en attente d'activation, ou désactivé), banni ou non, et signale les admins par « (admin) » après leur adresse.

1. Les lister (production, lecture seule) :
   ```sql
   select u.id, u.email, u.role, u.fonctions, a.banned_until,
          (select count(*) from public.projects p where p.charge_id = u.id) as fiches,
          (select count(*) from private.fiches_supprimees f where f.charge_id = u.id) as fiches_supprimees
     from public.users u
     join auth.users a on a.id = u.id
    where not u.actif
    order by u.email;
   ```
2. Pour chacun, admin ou non :
   - sans fiche et sans fiche supprimée : le supprimer (dashboard, Authentication, Users, « Delete user »). Les clés en RESTRICT de `projects` et de `private.fiches_supprimees` empêchent de supprimer les autres ;
   - sinon le bannir par l'API d'administration d'Auth, depuis un script local avec la clé `service_role` : `await supabase.auth.admin.updateUserById('<uuid>', { ban_duration: '876000h' })` (environ cent ans). Un jeton d'accès déjà délivré reste valable jusqu'à son expiration : attendre ce délai (une heure par défaut, réglage de durée des jetons d'Auth) avant d'annuler. Pour un admin désactivé, retirer aussi son rôle admin depuis le dashboard (`role = 'charge'`), si l'on garde son compte.
3. Garder la liste, hors du dépôt : si le socle est appliqué de nouveau, il active tous les comptes. Redésactiver alors ceux-là (`update public.users set actif = false where id = '<uuid>';`) et reposer les fonctions d'après le relevé de la section 2.
4. Appliquer `annulation_socle` avec le réglage (section 4). L'avis « annulation_socle forcée : les comptes inactifs (...) retrouvent les droits d'avant la v2 » les nomme, admins signalés.

## 7. Ce que perd chaque annulation

| Annulation | Données perdues | Objets retirés | Forçable |
|---|---|---|---|
| `annulation_rpc_clients` | aucune (les clients créés par `creer_client` restent) | `creer_client`, `clients_similaires` | sans objet |
| `annulation_droits_clients` | aucune : les lignes restent, mais plus personne ne les lit ni ne les écrit par l'API | 14 policies, 5 triggers (`b_audit` sur clients et partenaires, `b_clients_avant`, `b_figer_reprise`, `b_dates`), 8 fonctions de droits et de garde, l'usage de `private` par `service_role` et ses droits sur 5 fonctions | sans objet |
| `annulation_squelette` | tout le contenu des 13 tables du suivi et des journaux `private.journal_erreurs`, `journal_cron`, `resumes_envoyes` ; le rattachement des fiches (`projects.client_id`). Refus tant qu'il y en a | les 16 tables, la colonne `projects.client_id`, `private.rang_etape()` | oui, pour les données |
| `annulation_socle` | `users.actif` (qui est activé, qui est désactivé) ; **sans refus, avec un avis qui les compte** : `users.fonctions` et `private.fiches_supprimees` (dernier propriétaire de chaque fiche supprimée ; les fichiers restés dans son dossier ne sont pas touchés, mais si le socle est rétabli sans reposer ces lignes, seuls les admins et l'auteur de chaque fichier peuvent les effacer) | 12 fonctions, les triggers `on_auth_user_email_change` (auth.users), `b_projects_avant` et `c_fiche_supprimee`, les 19 policies du socle (remplacées par les 16 d'origine), les versions durcies de `private.is_admin()` et `public.handle_new_user()`, les extensions `pg_trgm` et `unaccent` si plus rien ne s'en sert | oui, pour les comptes inactifs |

**Failles rouvertes par l'annulation du socle** (celles qu'il fermait) :
- tout compte connecté liste, dépose et supprime n'importe quel fichier du bucket `project-images`, y compris les photos des fiches de ses collègues (policies « to public » d'origine) ;
- tout compte connecté ajoute et modifie les villes du catalogue ;
- une inscription avec n'importe quelle adresse, hors du domaine `capsul-france.com` et même par appel direct à l'API, crée un compte qui a aussitôt ces droits ; un changement d'adresse de connexion n'est plus contrôlé, ni recopié dans `users.email` ;
- un compte désactivé pendant la v2 et resté là (même banni, dès que le bannissement est levé) retrouve ses droits, et un admin désactivé ses droits d'admin (section 6) ;
- l'identifiant d'une fiche redevient modifiable depuis l'API, et une fiche peut être créée sous l'identifiant d'un dossier de photos encore occupé ;
- l'annuaire de l'équipe n'est plus lisible (chacun lit sa ligne de `users`, les admins toutes) ; `handle_new_user` retrouve son `search_path` « public ».

Le droit d'exécution de `public` sur `private.villes_avant_ecriture()` et `private.villes_propager_nom()`, retiré par le socle, est rendu : ce sont des fonctions de trigger, qu'on ne peut pas appeler directement, et le catalogue redevient identique à la production d'avant la v2.

## 8. Objets inattendus : ce que voient les garde-fous

Chaque script refuse, en les nommant et sans rien changer, ce qui n'est ni de la migration de base ni des migrations qu'il suppose en place :

| Script | Il examine |
|---|---|
| tous les quatre | tout objet que PostgreSQL enregistre comme dépendant de ce que le script supprime : vue, clé étrangère, policy, index, défaut de colonne, contrainte, fonction écrite en SQL standard (`begin atomic`) |
| tous les quatre | toute fonction de `public` et de `private` (hors extensions) absente de sa liste, et tout trigger inconnu sur `projects`, `project_images`, `villes` et `users`, quel que soit le schéma de sa fonction |
| `annulation_rpc_clients`, `annulation_droits_clients` | tout trigger inconnu sur les 16 tables du suivi |
| `annulation_droits_clients` | toute policy des tables des clients (`clients`, `contacts`, `client_villes`, `partenaires`) qui n'est pas de sa migration |
| `annulation_squelette` | toute policy et tout trigger restés sur les 16 tables du suivi |
| `annulation_socle` | toute policy de `projects`, `project_images`, `villes`, `users` et `storage.objects` qui n'est ni du socle ni de la migration de base ; toute table, vue ou séquence de `public` et de `private` hors de ces deux migrations |

La liste des fonctions et des triggers compte, parce qu'une fonction écrite en plpgsql, ou en SQL dans une chaîne, n'enregistre aucune dépendance sur ce que cite son corps. Sans elle, une fonction de trigger posée sur `projects`, qui lit `new.client_id` ou écrit dans une table du suivi, passerait le garde-fou d'`annulation_squelette`, et tout enregistrement de fiche échouerait ensuite pour tout le monde (constat de la revue, reproduit et refusé sur le banc, section 10).

**Ce qu'ils ne voient pas** : une fonction d'un autre schéma (schéma `extensions`, hook d'Auth, schéma ajouté plus tard) qui cite dans son corps un objet supprimé, sauf si elle sert à un trigger des tables examinées ; un appel extérieur (Edge Function, scénario Make, tâche planifiée d'un sprint suivant). Après l'annulation, seul cet appel échoue. Avant d'annuler en production, chercher ces usages :

```sql
-- Fonctions hors de public et private, hors extensions, qui citent un objet du sprint 1 (recherche sur le texte).
select p.oid::regprocedure
  from pg_proc p
 where p.pronamespace not in ('pg_catalog'::regnamespace, 'information_schema'::regnamespace,
                              'public'::regnamespace, 'private'::regnamespace)
   and not exists (select 1 from pg_depend e where e.classid = 'pg_proc'::regclass and e.objid = p.oid and e.deptype = 'e')
   and p.prosrc ~* '(creer_client|clients_similaires|peut_(voir|modifier)_|est_intervenant_client|client_id|est_membre_actif|compte_actif|fiches_supprimees|fonctions|\mactif\M|partenaires|operations|activites|taches|notifications)';
```

La recherche porte sur le texte : examiner chaque fonction rendue, un mot comme `operations` ou `notifications` peut appartenir à une fonction de la plateforme sans rapport avec le suivi. Sur l'image locale, elle ne rend rien après les quatre migrations.

Quand un script refuse pour un objet inattendu : annuler d'abord la migration qui l'a créé ; s'il a été posé à la main, l'examiner, puis le supprimer s'il ne sert plus, avant de relancer. Le réglage de forçage ne fait jamais passer ce garde-fou.

## 9. Après l'annulation

- Vérifier : `list_migrations` montre la migration et son annulation ; la copie est dans `supabase/migrations/` sous la bonne version.
- Après les quatre annulations : jouer `test/rls/empreintes.sql` en production (lecture seule, `execute_sql`) et comparer à `test/rls/empreintes_production.tsv` : identiques, 94 empreintes. Les empreintes ne voient pas les triggers d'`auth.users` autres que `on_auth_user_created` : `select tgname from pg_trigger where tgrelid = 'auth.users'::regclass and not tgisinternal;` ne doit plus rendre `on_auth_user_email_change`.
- Après `annulation_socle` : couper les inscriptions (Authentication, réglage « Allow new users to sign up ») tant que le socle n'est pas rétabli.
- Un avis « extension pg_trgm gardée, elle sert encore à ... » (ou unaccent) signale un objet qui s'en sert encore : l'extension reste, sans autre effet. La recherche des fonctions qui la citent se fait sur leur texte, au mieux.

**Rétablir.** Appliquer la migration corrigée comme une nouvelle migration, sous un nouveau nom (`v2_socle_bis`, par exemple), dans l'ordre socle, squelette, droits, RPC, puis la copier dans `supabase/migrations/`. Le fichier d'origine et son annulation restent dans l'historique. Les prérequis du socle valent toujours (exactement deux admins, aucun compte hors du domaine).

1. Juste après le socle, d'après les relevés de la section 2 (éditeur SQL, rôle `postgres`) :
   ```sql
   -- Comptes qui étaient inactifs (le socle les a activés) :
   update public.users set actif = false where id in ('<uuid>', '<uuid>');
   -- Fonctions, une requête par valeur relevée :
   update public.users set fonctions = '{charge}' where id in ('<uuid>', '<uuid>');
   -- Dernier propriétaire des fiches supprimées, si la fiche n'existe toujours pas et le compte toujours là :
   insert into private.fiches_supprimees (id, charge_id, supprimee_le)
   select r.id, r.charge_id, r.supprimee_le
     from (values ('<id>'::uuid, '<charge_id>'::uuid, '<supprimee_le>'::timestamptz)) as r(id, charge_id, supprimee_le)
    where not exists (select 1 from public.projects p where p.id = r.id)
      and exists (select 1 from public.users u where u.id = r.charge_id)
   on conflict (id) do nothing;
   ```
2. Juste après le squelette, **avant les droits** (le squelette ne pose aucun trigger : les colonnes d'audit et les dates sont reprises telles quelles), réimporter l'export de la section 2, étape 5, en une seule transaction et dans cet ordre : tables des clients, rattachements des fiches, reste du suivi. Depuis le dossier des trois fichiers :
   ```bash
   psql "$BASE" -X -q -v ON_ERROR_STOP=1 -1 -f - <<'SQL'
   \i suivi_clients.sql
   create temporary table rattachements (id uuid primary key, client_id uuid not null, updated_at timestamptz not null);
   \copy pg_temp.rattachements from 'rattachements.csv' with (format csv, header)
   alter table public.projects disable trigger trg_projects_updated_at;
   update public.projects p set client_id = r.client_id, updated_at = r.updated_at from pg_temp.rattachements r where p.id = r.id;
   alter table public.projects enable trigger trg_projects_updated_at;
   \i suivi_reste.sql
   SQL
   ```
   Les rattachements passent avant les opérations : la clé `operations_fiche_du_client` exige que la fiche d'une opération soit rattachée au même client (sinon « violates foreign key constraint "operations_fiche_du_client" », et rien n'est importé). Le trigger `trg_projects_updated_at` est suspendu le temps de cette mise à jour, pour que la date de modification des fiches reste celle d'avant. Les identifiants des activités et des notifications reprennent après les derniers importés (`setval` de l'export).
3. Puis les droits et les RPC.

## 10. Essais sur le banc local, le 3 décembre 2026

Chaque script appliqué comme `apply_migration` le fait (`psql -1`, rôle `postgres`), sur des bases dédiées, supprimées ensuite. Les scripts d'essai n'ont pas été gardés dans le dépôt ; l'essai (a) se rejoue ainsi :

```bash
test/rls/lancer.sh --db capsul_retour --migrations-seules
for f in 20261203100400_v2_rpc_clients 20261203100300_v2_droits_clients 20261203100200_v2_squelette 20261203100100_v2_socle; do
  docker exec -i capsul-pg psql -X -q -v ON_ERROR_STOP=1 -U postgres -h localhost -d capsul_retour -1 -f - < supabase/retour_arriere/$f.sql
done
docker exec -i capsul-pg psql -X -q -U postgres -h localhost -d capsul_retour -At -F $'\t' < test/rls/empreintes.sql \
  | grep -v '^SET$' | sort > /tmp/empreintes-retour.tsv
diff <(sort test/rls/empreintes_production.tsv) /tmp/empreintes-retour.tsv && echo "identiques"
```

| Essai | Résultat |
|---|---|
| (a) Migration de base, quatre migrations, quatre annulations dans l'ordre inverse | empreintes identiques à la production (94) ; `auth.users` ne garde que `on_auth_user_created` |
| (b) Données de la répétition (`essai_sur_existant.sh` : 7 comptes, 11 fiches, 22 photos, 24 fichiers), puis usage de la v2 : Enzo inscrit, confirmé et activé, second compte d'Alvin désactivé, un compte en attente, fonctions posées, fiche de Jules supprimée (notée dans `private.fiches_supprimees`), client créé par Quentin pour Eloïse avec deux personnes, partenaire, fiche rattachée | les requêtes des sections 2 et 6 rendent ce qu'on attend (la colonne `auth.users.banned_until`, absente de l'image locale, ajoutée pour l'essai) ; RPC et droits annulés sans réglage ; `annulation_squelette` refuse (lignes par table), rien ne change, puis passe forcée ; `annulation_socle` refuse (les deux comptes inactifs), rien ne change, puis passe forcée, avec les avis « comptes inactifs (...) » et « effacés avec le socle, sans refus : les fonctions de 7 compte(s), 1 ligne(s) de private.fiches_supprimees ». Ensuite : comptes Auth (9), comptes (9), fiches (10), photos (20), villes (3) et fichiers (24) identiques à l'avant-annulation, sur leurs colonnes d'origine, empreintes identiques à la production, et 28 vérifications : chaque propriétaire lit et modifie ses fiches et ses photos, un collègue non, l'admin lit tout, le PDF diagnostic lit Reims sans compte, et les failles annoncées sont bien revenues |
| (c) `annulation_rpc_clients` seule, puis la migration des RPC appliquée de nouveau | suite complète : 440 tests, 0 échec. Sans nouvelle application : seul `05_rpc.sql` échoue (28 sur 39). Les quatre annulations puis les quatre migrations de nouveau : 446 tests, 0 échec |
| (d) Chaque annulation jouée une seconde fois, et hors de l'ordre, à chaque étape | 37 vérifications : refus au message clair, schéma identique avant et après |
| (e) Données de la répétition juste après les migrations (comptes tous actifs, tables du suivi vides) : `essai_sur_existant.sh` sur une copie du dépôt où les quatre annulations suivent les migrations | les quatre annulations passent sans réglage ; 12 vérifications sur 52 du scénario 1, qui décrivent la v2, échouent ensuite comme prévu ; les scénarios 2 à 10 passent |
| (f) Comptes tous actifs, fonctions posées pour 7 comptes, une fiche supprimée, tables du suivi vides (constat 3 de la revue) | les quatre annulations passent sans réglage ; `annulation_socle` donne l'avis « effacés avec le socle, sans refus : les fonctions de 7 compte(s), 1 ligne(s) de private.fiches_supprimees » |
| (g) Lucas, admin, désactivé (constat 5 de la revue) | refus « comptes inactifs (lucas.test@capsul-france.com (admin)) », avec « un admin désactivé redevient admin, avec toutes les fiches et tous les comptes » ; l'avis de la version forcée le dit aussi ; après elle, Lucas lit bien les 10 fiches et les 7 comptes |
| (h) Export et réimport des sections 2 et 9, avec des lignes dans les 16 tables (identités comprises), une opération sur une fiche rattachée, un client parrainé | sans les rattachements, le réimport échoue sur `operations_fiche_du_client` et n'importe rien (constat 4 de la revue) ; dans l'ordre du README, les 16 tables, `projects` (toutes colonnes, dates de modification comprises) et les séquences sont identiques à l'avant-annulation, une nouvelle activité prend l'identifiant suivant, et Eloïse lit et modifie ses clients par l'API après les droits |
| (i) Cycle complet avec les blocs de code de ce README extraits tels quels (seuls `$BASE` et les chemins de `/tmp` remplacés) : relevés et export (section 2), comptes inactifs (section 6), versions forcées produites par la commande `awk` (section 4), les quatre annulations, puis rétablissement (section 9) avec les modèles de l'étape 1 remplis d'après les relevés | 29 vérifications : après le rétablissement, comptes (actif et fonctions compris), `private.fiches_supprimees`, les 16 tables du suivi, fiches, photos, villes, fichiers, comptes Auth et séquences sont identiques à l'avant-annulation |
| Objets inattendus : vue, policy (sur une table du suivi, sur clients, sur projects), trigger, clé étrangère, index, fonction, d'une migration plus récente ou posés à la main | 46 vérifications : refus en les nommant, rien ne change ; une policy d'origine remise à la main est recréée à l'identique ; `pg_trgm` est gardée si un index s'en sert. Dont le constat 1 de la revue, reproduit à l'identique (fonction `private.fil_fiche_modifiee()` et trigger `d_fil_fiche` sur `projects`, qui lit `new.client_id`) : refusé par chacune des trois premières annulations ; une fonction de `public` qui appelle `creer_client` ; un trigger sur `operations` ou sur `projects` dont la fonction est dans un autre schéma. L'angle mort annoncé (fonction d'un autre schéma sans trigger examiné) est vérifié : l'annulation passe, seule cette fonction échoue ensuite, et la requête de la section 8 la trouve. Une fonction écrite en SQL standard (`begin atomic`) dans un autre schéma est vue par les dépendances enregistrées |
| Bornes | un verrou tenu au-delà de 5 s sur `users`, `storage.objects` ou `projects` : « canceling statement due to lock timeout », rien ne change |
| Ordre des verrous | une page qui lit des fiches, des photos ou des fichiers puis `users` pendant `annulation_squelette` ou `annulation_socle` : les deux aboutissent. Sans la ligne `lock table` d'`annulation_squelette`, l'annulation échoue en interblocage |
| Connexions et envois de photos en cours (constat 2 de la revue) | une connexion qui a mis à jour `auth.users` et écrit ensuite un jeton ou le journal d'audit : avec `annulation_droits_clients` (4 essais sur 4) et `annulation_socle` (4 sur 4), « deadlock detected » pour la connexion, l'annulation passe ; avec `annulation_rpc_clients` et `annulation_squelette` (3 sur 3 chacune), la connexion aboutit. Un envoi de photo qui lit le bucket puis écrit dans `storage.objects` : « deadlock detected » avec `annulation_socle`, abouti avec `annulation_droits_clients` |
| Voie de secours | le générateur de la section 5, extrait tel quel, pour `annulation_rpc_clients` puis `annulation_droits_clients` : chaque fichier enregistre sa ligne d'historique au md5 du fichier (table `supabase_migrations.schema_migrations` recréée sur le banc) ; rejoué, il refuse, n'ajoute aucune ligne et ne change rien ; la requête de la section 3, étape 3, rend les deux lignes |
| Durée | sans attente de verrou, de 105 à 170 ms par annulation de bout en bout, dont environ 100 ms de lancement de `psql` |

Non couvert par le banc : `apply_migration` lui-même (enregistrement, affichage des avis), le dashboard, l'API d'administration d'Auth (bannissement), la durée et la charge réelles en production, la liste complète des tables d'auth que supautils verrouille en production (plus longue que sur l'image locale).
