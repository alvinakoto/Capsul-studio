# Annulation des migrations du sprint 1 de la v2

Rédigé le 3 décembre 2026. **Rien de ce dossier n'a été exécuté en production.** Les quatre scripts ont été éprouvés sur le banc local (image `supabase/postgres:17.6.1.155`, celle de la production), voir la section 10.

## En bref

| Ordre | Script de ce dossier | Nom pour `apply_migration` | Ce qu'il annule |
|---|---|---|---|
| 1 | `*_v2_rpc_clients.sql` | `annulation_rpc_clients` | `creer_client` et `clients_similaires` |
| 2 | `*_v2_droits_clients.sql` | `annulation_droits_clients` | policies, triggers de garde et fonctions de droits des clients, personnes, villes recherchées et partenaires |
| 3 | `*_v2_squelette.sql` | `annulation_squelette` | les 13 tables du suivi, `projects.client_id`, les journaux internes |
| 4 | `*_v2_socle.sql` | `annulation_socle` | le socle : retour exact à la migration de base |

- Chaque script porte le nom de fichier de la migration qu'il annule, version comprise (`*` ci-dessus), et s'applique **dans l'ordre inverse des migrations**. On peut s'arrêter après n'importe lequel (les RPC seules, puis aussi les droits, etc.), jamais en sauter un : le script refuse alors en nommant les annulations à appliquer d'abord.
- Chaque script tient en une transaction, en rôle `postgres`, avec les bornes de verrouillage des migrations en tête (5 s par attente de verrou, 6 s en tout), et se termine par un contrôle final. Il refuse, par une exception et sans rien changer :
  - s'il est joué une seconde fois, ou hors de l'ordre ;
  - en présence d'un objet qu'il ne connaît pas, d'une migration plus récente ou posé à la main. La section 8 dit exactement ce que chaque script examine, et ce qu'il ne voit pas ;
  - quand des données dont la perte compte existent : des lignes dans les tables du suivi ou une fiche rattachée à un client (`annulation_squelette`, qui les compte une fois ces tables verrouillées), un compte inactif (`annulation_socle`, qui les compte de nouveau une fois `users` verrouillée). Une telle écriture, validée pendant l'annulation, est ainsi comptée : elle n'est jamais perdue sans refus.
- `annulation_socle` efface aussi, **sans refus**, les fonctions des comptes et les lignes de `private.fiches_supprimees` (dernier propriétaire de chaque fiche supprimée pendant la v2), en plus des drapeaux d'activation (tous à vrai, puisqu'un compte inactif la fait refuser). Un avis compte les fonctions et les lignes effacées, mais `apply_migration` ne l'affiche peut-être pas : les relevés de la section 2 sont la vraie garantie.
- Deux garde-fous seulement se forcent, par la ligne `set local capsul.annulation_forcee = 'on';` : les données du suivi (`annulation_squelette`) et les comptes inactifs (`annulation_socle`). Voir la section 4.
- Données du suivi à garder : l'export de la section 2 (étape 5) les sauve avec la liste des comptes qu'elles citent ; aucun compte de cette liste ne se supprime ensuite (section 6) ; le réimport de la section 9 contrôle tout avant d'importer, et donne une issue pour chaque ligne qui cite un compte, une fiche ou une ville disparus.
- L'historique va toujours de l'avant : la migration reste dans l'historique de la production et son annulation s'y ajoute, sous la version que `apply_migration` lui donne. Le texte appliqué est copié dans `supabase/migrations/` sous cette version, pour que le dépôt et la production gardent le même historique, et qu'une branche rejoue la migration puis son annulation.
- **L'annulation du socle rouvre les failles d'avant la v2** (section 7) : c'est le dernier recours.
- Les en-têtes et les messages des scripts citent les migrations par leur nom (`v2_socle`, `v2_squelette`, `v2_droits_clients`, `v2_rpc_clients`), et chaque commande de ce README trouve son fichier par ce nom, en vérifiant qu'un seul fichier convient. Quand les migrations prennent leur version de production (`docs/v2/sprint-1/historique-migrations.md`, section 6), une seule chose change ici : chaque fichier de ce dossier est renommé comme sa migration, par `git mv`, dans le même commit que les migrations (`<version de production>_v2_socle.sql`, et ainsi de suite). Ni ce README, ni le texte des scripts, ni le banc (`test/rls/lancer.sh`, `test/rls/essai_sur_existant.sh`) ne sont à modifier (essayé sur une copie renommée, section 10).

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

1. Accord écrit d'Alvin. Heure creuse : les annulations verrouillent des tables de l'application quelques instants (une requête anonyme, comme celle du PDF diagnostic, échoue au-delà de 3 s d'attente), et une requête en cours peut échouer une fois en interblocage (section 3, étape 2) : une connexion pendant les annulations des droits et du socle, un envoi de photo pendant celle du socle, une suppression de ville par un admin pendant celles du squelette et du socle.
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
5. Avant `annulation_squelette`, si les tables du suivi ont des lignes (le script donne leur nombre en refusant) ou si une fiche est rattachée à un client : exporter, pendant que les tables existent encore, les 16 tables, les rattachements des fiches (ils vivent dans `projects.client_id`, une colonne de `projects` qu'aucun export des tables du suivi ne contient ; sans eux, les opérations rattachées à une fiche ne se réimportent pas), le dernier identifiant donné par chaque colonne identity, et la liste des comptes que ces tables citent. Avec `psql` (version 17), la chaîne de connexion du dashboard (Connect, « Session pooler », rôle `postgres`) dans `$BASE`, depuis un dossier de travail hors du dépôt :
   ```bash
   psql "$BASE" -X -q -v ON_ERROR_STOP=1 <<'SQL'
   -- Une seule transaction, en lecture répétable : tous les fichiers décrivent le même instant.
   begin transaction isolation level repeatable read;
   set local datestyle = 'ISO, YMD';
   \copy public.partenaires to 'partenaires.csv' with (format csv, header)
   \copy public.clients to 'clients.csv' with (format csv, header)
   \copy public.contacts to 'contacts.csv' with (format csv, header)
   \copy public.client_villes to 'client_villes.csv' with (format csv, header)
   \copy public.operations to 'operations.csv' with (format csv, header)
   \copy public.operation_membres to 'operation_membres.csv' with (format csv, header)
   \copy public.operation_partenaires to 'operation_partenaires.csv' with (format csv, header)
   \copy public.modeles_taches to 'modeles_taches.csv' with (format csv, header)
   \copy public.activites to 'activites.csv' with (format csv, header)
   \copy public.taches to 'taches.csv' with (format csv, header)
   \copy public.documents to 'documents.csv' with (format csv, header)
   \copy public.notifications to 'notifications.csv' with (format csv, header)
   \copy public.emails to 'emails.csv' with (format csv, header)
   \copy private.journal_erreurs to 'journal_erreurs.csv' with (format csv, header)
   \copy private.journal_cron to 'journal_cron.csv' with (format csv, header)
   \copy private.resumes_envoyes to 'resumes_envoyes.csv' with (format csv, header)
   -- Rattachements des fiches (projects.client_id), date de modification comprise, pour la reposer telle quelle.
   \copy (select id, client_id, updated_at from public.projects where client_id is not null order by id) to 'rattachements.csv' with (format csv, header)
   -- Dernier identifiant donné par chaque colonne identity, et comptes cités par ces tables (clés vers users).
   create temporary table export_identifiants (table_name text, column_name text, last_value bigint, is_called boolean);
   create temporary table export_comptes (id uuid, citation text);
   do $$
   declare
     v_tables constant regclass[] := array['public.partenaires', 'public.clients', 'public.contacts', 'public.client_villes',
       'public.operations', 'public.operation_membres', 'public.operation_partenaires', 'public.modeles_taches',
       'public.activites', 'public.taches', 'public.documents', 'public.notifications', 'public.emails',
       'private.journal_erreurs', 'private.journal_cron', 'private.resumes_envoyes'];
     r record;
     v_dernier bigint;
     v_appele boolean;
   begin
     for r in select pg_catalog.format('%I.%I', n.nspname, c.relname) as t, a.attname::text as c,
                     pg_catalog.pg_get_serial_sequence(pg_catalog.format('%I.%I', n.nspname, c.relname), a.attname) as s
                from pg_catalog.pg_attribute a
                join pg_catalog.pg_class c on c.oid = a.attrelid
                join pg_catalog.pg_namespace n on n.oid = c.relnamespace
               where a.attrelid = any (v_tables) and a.attidentity <> '' and not a.attisdropped loop
       execute pg_catalog.format('select last_value, is_called from %s', r.s) into v_dernier, v_appele;
       insert into pg_temp.export_identifiants values (r.t, r.c, v_dernier, v_appele);
     end loop;
     for r in select pg_catalog.format('%I.%I', n.nspname, c.relname) as t, a.attname::text as c
                from pg_catalog.pg_constraint k
                join pg_catalog.pg_class c on c.oid = k.conrelid
                join pg_catalog.pg_namespace n on n.oid = c.relnamespace
                join pg_catalog.pg_attribute a on a.attrelid = k.conrelid and a.attnum = k.conkey[1]
               where k.contype = 'f' and k.conrelid = any (v_tables) and k.confrelid = 'public.users'::regclass loop
       execute pg_catalog.format('insert into pg_temp.export_comptes select %I, %L || '' ('' || count(*) || '')'' from %s where %I is not null group by 1',
                                 r.c, r.t || '.' || r.c, r.t, r.c);
     end loop;
   end $$;
   \copy pg_temp.export_identifiants to 'identifiants.csv' with (format csv, header)
   \copy (select c.id, u.email, pg_catalog.string_agg(c.citation, ', ' order by c.citation) as citations from pg_temp.export_comptes c left join public.users u on u.id = c.id group by c.id, u.email order by u.email) to 'comptes_cites.csv' with (format csv, header)
   commit;
   SQL
   ```
   Un fichier CSV par table (ligne d'en-tête comprise), plus `rattachements.csv`, `identifiants.csv` et `comptes_cites.csv` (identifiant, adresse et colonnes qui citent chaque compte), tous du même instant, puisqu'ils sortent d'une seule transaction. Garder `comptes_cites.csv` avec l'export : tant que l'export peut servir, aucun compte qui y figure ne se supprime (section 6). Ces fichiers contiennent des données personnelles : ne jamais les mettre dans le dépôt.
6. Avant `annulation_socle` : traiter les comptes inactifs (section 6).
7. Si la branche de recette existe, y répéter d'abord l'annulation.

## 3. Appliquer une annulation par `apply_migration`

1. `apply_migration` avec `name` = le nom donné dans le tableau « En bref » (`annulation_rpc_clients`, par exemple) et `query` = le contenu du fichier de ce dossier qui porte le nom de la migration (`*_v2_rpc_clients.sql`), **à l'identique** (ou sa version forcée, section 4). La plateforme l'exécute en rôle `postgres`, dans une seule transaction, et l'enregistre dans `supabase_migrations.schema_migrations` sous sa propre version, l'heure UTC de l'exécution : elle ne laisse pas choisir la version.
2. Si le script refuse, son message dit pourquoi et quoi faire ; rien n'a changé dans le schéma. Vérifier avec `list_migrations` qu'aucune ligne n'a été ajoutée à l'historique. Relancer à l'identique quand le message est l'un de ceux-ci (rien n'a changé non plus) :
   - « canceling statement due to lock timeout » ou « terminating connection due to transaction timeout » : une autre session tenait une table ;
   - « deadlock detected » : interblocage avec une requête en cours. PostgreSQL annule l'une des deux transactions : la requête, qui échoue une fois sans rien enregistrer et passe quand la personne recommence, ou l'annulation, qui n'a rien changé. Constaté sur le banc local (section 10) :
     - `annulation_droits_clients` et `annulation_socle` touchent à des policies, et supautils 3.4.0 (corrigé en 3.4.4) verrouille alors les tables d'auth, de storage et de realtime une par une, dans son propre ordre : une connexion en cours (sa transaction a mis à jour `auth.users` et doit encore écrire un jeton) échoue une fois ; pendant `annulation_socle`, un envoi de photo peut échouer au dépôt du fichier, sa première requête (aucun fichier ne reste dans le dossier), ou faire échouer l'annulation ; aucun fichier n'est jamais resté sans sa ligne `project_images` ;
     - pendant `annulation_squelette` et `annulation_socle`, une suppression de ville par un admin au même instant échoue une fois (la même chose arrivait avec la version précédente des scripts) ;
     - `annulation_squelette` échoue si un traitement lit `operations` puis `projects` au même instant (voir l'ordre de ses verrous, en tête du script).
   `annulation_rpc_clients` et `annulation_squelette` ne touchent à aucune policy : une connexion en cours ne les gêne pas.
3. Relever la version donnée par la production :
   ```sql
   select version, name, md5(statements[1]) from supabase_migrations.schema_migrations order by version desc limit 5;
   ```
4. Copier le texte appliqué dans `supabase/migrations/`, sous cette version, et comparer les empreintes (depuis la racine du dépôt ; remplacer `<version>`, et `rpc_clients`, partout, par la fin du nom de l'annulation : `droits_clients`, `squelette` ou `socle`) :
   ```bash
   f=$(ls supabase/retour_arriere/*_v2_rpc_clients.sql)
   if [ "$(printf '%s\n' "$f" | grep -c .)" = 1 ]; then
     cp "$f" supabase/migrations/<version>_annulation_rpc_clients.sql
     md5sum supabase/migrations/<version>_annulation_rpc_clients.sql   # sous macOS : md5 -q ; même valeur que ci-dessus
   else
     echo "Il faut exactement un fichier supabase/retour_arriere/*_v2_rpc_clients.sql ; trouvé : ${f:-aucun}"
   fi
   ```
   Pour une annulation forcée, copier le texte forcé, celui qui a été appliqué (section 4) : mettre son fichier à la place de `"$f"`. Les fichiers de ce dossier ne changent pas : ils resservent si la migration est appliquée de nouveau, puis annulée encore.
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

Pour produire la version forcée sans erreur de copie, depuis la racine du dépôt (pour le socle, remplacer `v2_squelette` par `v2_socle` et `squelette` par `socle` dans le nom du fichier produit) :

```bash
f=$(ls supabase/retour_arriere/*_v2_squelette.sql)
if [ "$(printf '%s\n' "$f" | grep -c .)" = 1 ]; then
  awk '{ print } /^set local transaction_timeout = .6s.;$/ && !fait { print "set local capsul.annulation_forcee = '\''on'\'';"; fait = 1 }' \
    "$f" > /tmp/annulation_squelette_forcee.sql
else
  echo "Il faut exactement un fichier supabase/retour_arriere/*_v2_squelette.sql ; trouvé : ${f:-aucun}"
fi
```

C'est ce texte qu'on passe à `apply_migration` et qu'on copie dans `supabase/migrations/`. Rejoué sur une branche neuve, sans données, il passe de la même façon.

## 5. Voie de secours : éditeur SQL du dashboard

Quand `apply_migration` n'est pas disponible. On joue alors le script et sa ligne d'historique dans une seule transaction, avec un contrôle de l'empreinte du texte enregistré. Pour produire ce fichier sans copier-coller à la main, depuis la racine du dépôt (remplacer `v2_rpc_clients` et `annulation_rpc_clients` par la migration et le nom de l'annulation ; pour une version forcée, mettre son fichier, par exemple `f=/tmp/annulation_squelette_forcee.sql`, à la place de la première ligne) :

```bash
f=$(ls supabase/retour_arriere/*_v2_rpc_clients.sql)
if [ "$(printf '%s\n' "$f" | grep -c .)" = 1 ]; then
python3 - "$f" annulation_rpc_clients > /tmp/annulation_editeur.sql <<'FIN'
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
else
  echo "Il faut exactement un fichier supabase/retour_arriere/*_v2_rpc_clients.sql ; trouvé : ${f:-aucun}"
fi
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
   - sans fiche, sans fiche supprimée, et absent de `comptes_cites.csv` si un export de la section 2, étape 5, a été fait : le supprimer (dashboard, Authentication, Users, « Delete user »). Les clés en RESTRICT de `projects` et de `private.fiches_supprimees` empêchent de supprimer un compte qui a des fiches. Celles des tables du suivi, qui protégeaient aussi les comptes que ces tables citent (auteur d'un commentaire, intervenant, chargé d'un client... ; les notifications, elles, partaient avec leur destinataire), ont disparu avec `annulation_squelette` : seule la liste de l'export les protège encore ;
   - sinon le bannir par l'API d'administration d'Auth, depuis un script local avec la clé `service_role` : `await supabase.auth.admin.updateUserById('<uuid>', { ban_duration: '876000h' })` (environ cent ans). Un jeton d'accès déjà délivré reste valable jusqu'à son expiration : attendre ce délai (une heure par défaut, réglage de durée des jetons d'Auth) avant d'annuler. Pour un admin désactivé, retirer aussi son rôle admin depuis le dashboard (`role = 'charge'`), si l'on garde son compte.

   Supprimer un compte ne se défait pas : son identifiant ne revient pas, et les lignes de l'export qui le citent ne se réimportent plus telles quelles. Il faudra les réattribuer à un autre compte ou les retirer (section 9). Dans le doute, bannir.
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
| tous les quatre | tout objet que PostgreSQL enregistre comme dépendant (dépendance normale) de ce que le script supprime : vue, clé étrangère, policy, contrainte CHECK, colonne générée, index ou statistique dont l'expression appelle une fonction supprimée, fonction écrite en SQL standard (`begin atomic`) |
| `annulation_squelette`, `annulation_socle` | sur les colonnes qu'ils suppriment (`projects.client_id` ; `users.actif` et `users.fonctions`), aussi ce que PostgreSQL emporterait avec la colonne sans rien dire (dépendance automatique) : index sur la colonne, une expression ou une condition, statistique étendue, contrainte (unique, par exemple), séquence liée à la colonne. Seuls ceux des migrations sont attendus : `projects_client_id_fkey`, `projects_id_client_uniq` et `projects_client_id_idx` ; `users_fonctions_check` et le défaut de chaque colonne |
| tous les quatre | toute fonction de `public` et de `private` (hors extensions) absente de sa liste, et tout trigger inconnu sur `projects`, `project_images`, `villes` et `users`, quel que soit le schéma de sa fonction |
| `annulation_rpc_clients`, `annulation_droits_clients` | tout trigger inconnu sur les 16 tables du suivi |
| `annulation_droits_clients` | toute policy des tables des clients (`clients`, `contacts`, `client_villes`, `partenaires`) qui n'est pas de sa migration |
| `annulation_squelette` | toute policy et tout trigger restés sur les 16 tables du suivi |
| `annulation_socle` | toute policy de `projects`, `project_images`, `villes`, `users` et `storage.objects` qui n'est ni du socle ni de la migration de base ; toute table, vue ou séquence de `public` et de `private` hors de ces deux migrations |

La liste des fonctions et des triggers compte, parce qu'une fonction écrite en plpgsql, ou en SQL dans une chaîne, n'enregistre aucune dépendance sur ce que cite son corps. Sans elle, une fonction de trigger posée sur `projects`, qui lit `new.client_id` ou écrit dans une table du suivi, passerait le garde-fou d'`annulation_squelette`, et tout enregistrement de fiche échouerait ensuite pour tout le monde (constat de la revue, reproduit et refusé sur le banc, section 10).

**Ce qu'ils ne voient pas** :
- une fonction d'un autre schéma (schéma `extensions`, hook d'Auth, schéma ajouté plus tard) qui cite dans son corps un objet supprimé, sauf si elle sert à un trigger des tables examinées ; un appel extérieur (Edge Function, scénario Make, tâche planifiée d'un sprint suivant). Après l'annulation, seul cet appel échoue ;
- ce qui appartient à une table que le script supprime (index, contrainte, statistique ou défaut d'une des 16 tables du suivi, ou de `private.fiches_supprimees`) : il disparaît avec elle, comme son contenu, sans refus ni avis. Une policy ou un trigger d'une table du suivi, eux, sont refusés ;
- les droits accordés sur une colonne supprimée et son commentaire, qui disparaissent avec elle sans rien emporter d'autre.

Avant d'annuler en production, chercher les fonctions des autres schémas :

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
2. Juste après le squelette, **avant les droits** (le squelette ne pose aucun trigger : les colonnes d'audit et les dates sont reprises telles quelles), réimporter l'export de la section 2, étape 5. Le script tient en une seule transaction, qui importe tout ou rien, en deux temps : il charge d'abord l'export dans des tables de préparation (`pg_temp.import_*`, tables temporaires propres à cette session, invisibles de l'API et des autres sessions, effacées à la fin), puis contrôle que chaque ligne cite un compte, une fiche ou une ville qui existe encore, et seulement alors importe. Depuis le dossier de l'export :
   ```bash
   psql "$BASE" -X -q -v ON_ERROR_STOP=1 -1 -f - <<'SQL'
   set local datestyle = 'ISO, YMD';
   -- 1. Préparation : l'export chargé dans des tables temporaires (propres à cette session, invisibles de l'API et des
   --    autres sessions, effacées à la fin), colonnes vérifiées par leur nom (header match).
   do $$
   declare
     v_table text;
   begin
     foreach v_table in array array['public.partenaires', 'public.clients', 'public.contacts', 'public.client_villes',
         'public.operations', 'public.operation_membres', 'public.operation_partenaires', 'public.modeles_taches',
         'public.activites', 'public.taches', 'public.documents', 'public.notifications', 'public.emails',
         'private.journal_erreurs', 'private.journal_cron', 'private.resumes_envoyes'] loop
       execute pg_catalog.format('create temporary table %I (like %s) on commit drop',
                                 'import_' || pg_catalog.split_part(v_table, '.', 2), v_table);
     end loop;
   end $$;
   create temporary table import_rattachements (id uuid primary key, client_id uuid not null, updated_at timestamptz not null) on commit drop;
   create temporary table import_identifiants (table_name text, column_name text, last_value bigint, is_called boolean) on commit drop;
   \copy pg_temp.import_partenaires from 'partenaires.csv' with (format csv, header match)
   \copy pg_temp.import_clients from 'clients.csv' with (format csv, header match)
   \copy pg_temp.import_contacts from 'contacts.csv' with (format csv, header match)
   \copy pg_temp.import_client_villes from 'client_villes.csv' with (format csv, header match)
   \copy pg_temp.import_operations from 'operations.csv' with (format csv, header match)
   \copy pg_temp.import_operation_membres from 'operation_membres.csv' with (format csv, header match)
   \copy pg_temp.import_operation_partenaires from 'operation_partenaires.csv' with (format csv, header match)
   \copy pg_temp.import_modeles_taches from 'modeles_taches.csv' with (format csv, header match)
   \copy pg_temp.import_activites from 'activites.csv' with (format csv, header match)
   \copy pg_temp.import_taches from 'taches.csv' with (format csv, header match)
   \copy pg_temp.import_documents from 'documents.csv' with (format csv, header match)
   \copy pg_temp.import_notifications from 'notifications.csv' with (format csv, header match)
   \copy pg_temp.import_emails from 'emails.csv' with (format csv, header match)
   \copy pg_temp.import_journal_erreurs from 'journal_erreurs.csv' with (format csv, header match)
   \copy pg_temp.import_journal_cron from 'journal_cron.csv' with (format csv, header match)
   \copy pg_temp.import_resumes_envoyes from 'resumes_envoyes.csv' with (format csv, header match)
   \copy pg_temp.import_rattachements from 'rattachements.csv' with (format csv, header match)
   \copy pg_temp.import_identifiants from 'identifiants.csv' with (format csv, header match)
   -- 2. Issues des cas signalés par le contrôle qui suit (d'ordinaire aucun) : coller ici les blocs de la liste du README.
   -- 3. Contrôle : une ligne qui cite un compte, une fiche ou une ville qui n'existe plus arrête tout, sans rien importer.
   do $$
   declare
     v_tables constant regclass[] := array['public.partenaires', 'public.clients', 'public.contacts', 'public.client_villes',
       'public.operations', 'public.operation_membres', 'public.operation_partenaires', 'public.modeles_taches',
       'public.activites', 'public.taches', 'public.documents', 'public.notifications', 'public.emails',
       'private.journal_erreurs', 'private.journal_cron', 'private.resumes_envoyes'];
     r record;
     v_cas text;
     v_liste text;
   begin
     select pg_catalog.string_agg(pg_catalog.format('rattachement de la fiche %s : fiche absente', i.id), ', ' order by i.id)
       into v_liste
       from pg_temp.import_rattachements i
      where not exists (select 1 from public.projects p where p.id = i.id);
     -- Chaque clé étrangère d'une table du suivi vers une table hors de l'export (comptes, fiches, villes), comparée
     -- sur la clé primaire de la table visée (projects.client_id, lui, vient des rattachements).
     for r in
       select pg_catalog.format('%I.%I', n.nspname, c.relname) as nom_table, 'import_' || c.relname as preparation,
              pg_catalog.format('%I.%I', nv.nspname, cv.relname) as cible,
              pg_catalog.string_agg(a.attname::text, ', ' order by x.n) as colonnes,
              pg_catalog.string_agg(pg_catalog.format('s.%I', a.attname), ', ' order by x.n) as source,
              pg_catalog.string_agg(pg_catalog.format('t.%I', f.attname), ', ' order by x.n) as visee
         from pg_catalog.pg_constraint k
         join pg_catalog.pg_class c on c.oid = k.conrelid
         join pg_catalog.pg_namespace n on n.oid = c.relnamespace
         join pg_catalog.pg_class cv on cv.oid = k.confrelid
         join pg_catalog.pg_namespace nv on nv.oid = cv.relnamespace
         cross join lateral rows from (pg_catalog.unnest(k.conkey), pg_catalog.unnest(k.confkey)) with ordinality as x(col, col_visee, n)
         join pg_catalog.pg_attribute a on a.attrelid = k.conrelid and a.attnum = x.col
         join pg_catalog.pg_attribute f on f.attrelid = k.confrelid and f.attnum = x.col_visee
         join pg_catalog.pg_index i on i.indrelid = k.confrelid and i.indisprimary and f.attnum = any (i.indkey::pg_catalog.int2[])
        where k.contype = 'f' and k.conrelid = any (v_tables) and k.confrelid <> all (v_tables)
        group by k.oid, n.nspname, c.relname, nv.nspname, cv.relname
     loop
       execute pg_catalog.format(
         'select pg_catalog.string_agg(pg_catalog.format(%L, x.v, x.n), '', '' order by x.v)
            from (select pg_catalog.concat_ws('','', %s) as v, count(*) as n from pg_temp.%I s
                   where row(%s) is not null and not exists (select 1 from %s t where row(%s) = row(%s))
                   group by 1) x',
         r.nom_table || '.' || r.colonnes || ' = %s (%s ligne(s)) : absent de ' || r.cible,
         r.source, r.preparation, r.source, r.cible, r.visee, r.source)
         into v_cas;
       if v_cas is not null then
         v_liste := pg_catalog.concat_ws(', ', v_liste, v_cas);
       end if;
     end loop;
     if v_liste is not null then
       raise exception 'réimport arrêté, rien n''est importé : l''export cite des lignes qui n''existent plus (%). Issue de chaque cas : supabase/retour_arriere/README.md, section 9.', v_liste;
     end if;
   end $$;
   -- 4. Import, dans l'ordre des clés étrangères ; dates et identifiants repris tels quels.
   insert into public.partenaires overriding system value select * from pg_temp.import_partenaires;
   insert into public.clients overriding system value select * from pg_temp.import_clients;
   insert into public.contacts overriding system value select * from pg_temp.import_contacts;
   insert into public.client_villes overriding system value select * from pg_temp.import_client_villes;
   alter table public.projects disable trigger trg_projects_updated_at;
   update public.projects p set client_id = r.client_id, updated_at = r.updated_at from pg_temp.import_rattachements r where p.id = r.id;
   alter table public.projects enable trigger trg_projects_updated_at;
   insert into public.operations overriding system value select * from pg_temp.import_operations;
   insert into public.operation_membres overriding system value select * from pg_temp.import_operation_membres;
   insert into public.operation_partenaires overriding system value select * from pg_temp.import_operation_partenaires;
   insert into public.modeles_taches overriding system value select * from pg_temp.import_modeles_taches;
   insert into public.activites overriding system value select * from pg_temp.import_activites;
   insert into public.taches overriding system value select * from pg_temp.import_taches;
   insert into public.documents overriding system value select * from pg_temp.import_documents;
   insert into public.notifications overriding system value select * from pg_temp.import_notifications;
   insert into public.emails overriding system value select * from pg_temp.import_emails;
   insert into private.journal_erreurs overriding system value select * from pg_temp.import_journal_erreurs;
   insert into private.journal_cron overriding system value select * from pg_temp.import_journal_cron;
   insert into private.resumes_envoyes overriding system value select * from pg_temp.import_resumes_envoyes;
   select count(pg_catalog.setval(pg_catalog.pg_get_serial_sequence(i.table_name, i.column_name), i.last_value, i.is_called))
          as identifiants_repris
     from pg_temp.import_identifiants i;
   SQL
   ```
   L'ordre d'avant est gardé : clients avant leurs personnes ; rattachements avant les opérations, car la clé `operations_fiche_du_client` exige que la fiche d'une opération soit rattachée au même client ; identifiants repris tels quels (`overriding system value`), et séquences reposées d'après `identifiants.csv`, pour que les suivants reprennent après les derniers exportés ; date de modification des fiches gardée (le trigger `trg_projects_updated_at` est suspendu le temps de la mise à jour). Si le squelette rétabli n'a plus exactement les colonnes des tables exportées, le chargement s'arrête sur « column name mismatch in header line » ou « wrong number of fields in header line », sans rien importer : adapter alors la préparation à la main.

   **Quand le contrôle arrête le réimport.** Entre l'export et le rétablissement, l'application reste en service : un chargé a pu supprimer une fiche rattachée, un admin retirer une ville du catalogue, et un compte a pu être supprimé (ce que la section 6 interdit pour un compte cité par l'export). Le contrôle s'arrête alors sur « réimport arrêté, rien n'est importé », en nommant chaque cas : table et colonne, valeur, nombre de lignes, table où elle manque. Pour chaque cas, coller le bloc qui convient à l'endroit marqué « 2. Issues » du script, valeurs remplies, puis relancer tout le script :
   - fiche absente (`rattachement de la fiche ...`, `public.operations.fiche_id`). On perd le lien de l'opération avec sa fiche d'analyse, qui n'existe plus ; l'opération et tout le reste sont importés :
     ```sql
     -- Fiche supprimée depuis l'export : son rattachement est retiré, et l'opération qui la citait est réimportée sans
     -- fiche (seul ce lien est perdu).
     delete from pg_temp.import_rattachements where id = '<id de la fiche>';
     update pg_temp.import_operations set fiche_id = null where fiche_id = '<id de la fiche>';
     ```
   - ville absente (`public.client_villes.ville_id`, `public.operations.ville_id`). On perd cette ville recherchée, et la ville de l'opération (à ressaisir dans `ville_autre` au besoin) :
     ```sql
     -- Ville retirée du catalogue depuis l'export : elle sort des villes recherchées, et l'opération qui la citait est
     -- réimportée sans ville du catalogue.
     delete from pg_temp.import_client_villes where ville_id = '<id de la ville>';
     update pg_temp.import_operations set ville_id = null where ville_id = '<id de la ville>';
     ```
   - compte absent (`... absent de public.users`). Ses lignes passent à un compte existant que choisit Alvin, le sien ou celui qui reprend les dossiers du compte supprimé :
     ```sql
     -- Compte supprimé depuis l'export : ses lignes passent au compte choisi par Alvin. Ce qui ne vaut que pour le compte
     -- supprimé est retiré : ses notifications, ses résumés du matin, et sa place d'intervenant sur une opération où le
     -- compte choisi intervient déjà.
     do $$
     declare
       v_supprime constant uuid := '<uuid du compte supprimé>';
       v_choisi constant uuid := '<uuid du compte choisi>';
       r record;
     begin
       if not exists (select 1 from public.users u where u.id = v_choisi) then
         raise exception 'compte choisi introuvable : %', v_choisi;
       end if;
       delete from pg_temp.import_notifications where destinataire_id = v_supprime;
       delete from pg_temp.import_resumes_envoyes where user_id = v_supprime;
       delete from pg_temp.import_operation_membres m
        where m.user_id = v_supprime
          and exists (select 1 from pg_temp.import_operation_membres o where o.operation_id = m.operation_id and o.user_id = v_choisi);
       for r in select 'import_' || c.relname as preparation, a.attname::text as colonne
                  from pg_catalog.pg_constraint k
                  join pg_catalog.pg_class c on c.oid = k.conrelid
                  join pg_catalog.pg_attribute a on a.attrelid = k.conrelid and a.attnum = k.conkey[1]
                 where k.contype = 'f' and k.confrelid = 'public.users'::regclass
                   and c.relnamespace in ('public'::regnamespace, 'private'::regnamespace)
                   and pg_catalog.to_regclass('pg_temp.import_' || c.relname) is not null loop
         execute pg_catalog.format('update pg_temp.%I set %I = $1 where %I = $2', r.preparation, r.colonne, r.colonne)
           using v_choisi, v_supprime;
       end loop;
     end $$;
     ```
     Pour retirer une ligne plutôt que la réattribuer, la supprimer de sa table de préparation, avant ce bloc. Un commentaire ne peut pas perdre son auteur (contrainte `activites_auteur_check`) : le réattribuer, ou le retirer ainsi, avec ce qui le cite :
     ```sql
     -- Commentaire à retirer plutôt qu'à réattribuer (un commentaire garde toujours un auteur, contrainte
     -- activites_auteur_check) : ce qui le cite suit, comme l'aurait fait sa suppression.
     delete from pg_temp.import_activites where id = <id du commentaire>;
     update pg_temp.import_taches set activite_source_id = null where activite_source_id = <id du commentaire>;
     update pg_temp.import_documents set activite_id = null where activite_id = <id du commentaire>;
     delete from pg_temp.import_notifications where activite_id = <id du commentaire>;
     ```
3. Puis les droits et les RPC.

## 10. Essais sur le banc local, le 3 décembre 2026

Chaque script appliqué comme `apply_migration` le fait (`psql -1`, rôle `postgres`), sur des bases dédiées, supprimées ensuite. Les scripts d'essai n'ont pas été gardés dans le dépôt ; l'essai (a) se rejoue ainsi, depuis la racine du dépôt :

```bash
test/rls/lancer.sh --db capsul_retour --migrations-seules
for nom in v2_rpc_clients v2_droits_clients v2_squelette v2_socle; do
  f=$(ls supabase/retour_arriere/*_$nom.sql)
  [ "$(printf '%s\n' "$f" | grep -c .)" = 1 ] || { echo "Il faut exactement un fichier supabase/retour_arriere/*_$nom.sql"; break; }
  docker exec -i capsul-pg psql -X -q -v ON_ERROR_STOP=1 -U postgres -h localhost -d capsul_retour -1 -f - < "$f"
done
docker exec -i capsul-pg psql -X -q -U postgres -h localhost -d capsul_retour -At -F $'\t' < test/rls/empreintes.sql \
  | grep -v '^SET$' | sort > /tmp/empreintes-retour.tsv
diff <(sort test/rls/empreintes_production.tsv) /tmp/empreintes-retour.tsv && echo "identiques"
```

| Essai | Résultat |
|---|---|
| (a) Migration de base, quatre migrations, quatre annulations dans l'ordre inverse (bloc ci-dessus) | empreintes identiques à la production (94) ; `auth.users` ne garde que `on_auth_user_created` |
| (b) Données de la répétition (`essai_sur_existant.sh` : 7 comptes, 11 fiches, 22 photos, 24 fichiers), puis usage de la v2 : Enzo inscrit, confirmé et activé, second compte d'Alvin désactivé, un compte en attente, fonctions posées, fiche de Jules supprimée (notée dans `private.fiches_supprimees`), client créé par Quentin pour Eloïse avec deux personnes, partenaire, fiche rattachée | 52 vérifications : les requêtes des sections 2 et 6 rendent ce qu'on attend (la colonne `auth.users.banned_until`, absente de l'image locale, ajoutée pour l'essai) ; RPC et droits annulés sans réglage ; `annulation_squelette` refuse (lignes par table), rien ne change, puis passe forcée ; `annulation_socle` refuse (les deux comptes inactifs), rien ne change, puis passe forcée, avec les avis « comptes inactifs (...) » et « effacés avec le socle, sans refus : les fonctions de 7 compte(s), 1 ligne(s) de private.fiches_supprimees ». Ensuite : comptes Auth (9), comptes (9), fiches (10), photos (20), villes (3) et fichiers (24) identiques à l'avant-annulation, sur leurs colonnes d'origine, empreintes identiques à la production, et 28 vérifications : chaque propriétaire lit et modifie ses fiches et ses photos, un collègue non, l'admin lit tout, le PDF diagnostic lit Reims sans compte, et les failles annoncées sont bien revenues |
| (c) Annulations copiées dans `supabase/migrations/` comme après `apply_migration`, sur des copies du dépôt | `annulation_rpc_clients` seule, puis la migration des RPC de nouveau : 440 tests, 0 échec ; sans nouvelle application : seul `05_rpc.sql` échoue (28 sur 39) ; RPC et droits : 116 échecs (section 3, étape 5) ; après le squelette puis le socle, `donnees_test.sql` ne se charge plus. Les quatre annulations puis les quatre migrations de nouveau : 446 tests, 0 échec |
| (d) Chaque annulation jouée une seconde fois, et hors de l'ordre, à chaque étape | 37 vérifications : refus au message clair, schéma identique avant et après |
| (e) Données de la répétition juste après les migrations (comptes tous actifs, tables du suivi vides) : `essai_sur_existant.sh` sur une copie du dépôt où les quatre annulations suivent les migrations | les quatre annulations passent sans réglage ; 12 vérifications sur 52 du scénario 1, qui décrivent la v2, échouent ensuite comme prévu ; les scénarios 2 à 10 passent (81 vérifications, 12 échecs) |
| (f) Comptes tous actifs, fonctions posées pour 7 comptes, une fiche supprimée, tables du suivi vides | les quatre annulations passent sans réglage ; `annulation_socle` donne l'avis « effacés avec le socle, sans refus : les fonctions de 7 compte(s), 1 ligne(s) de private.fiches_supprimees » |
| (g) Lucas, admin, désactivé | refus « comptes inactifs (lucas.test@capsul-france.com (admin)) », avec « un admin désactivé redevient admin, avec toutes les fiches et tous les comptes » ; l'avis de la version forcée le dit aussi ; après elle, Lucas lit bien les 10 fiches et les 7 comptes ((f) et (g) : 11 vérifications) |
| (h) Cycle complet avec les blocs de code de ce README extraits tels quels (seuls `$BASE` et les chemins de `/tmp` remplacés), sur les données de la répétition et l'usage de la v2 (fonctions posées, Enzo inscrit et activé, second compte d'Alvin désactivé, fiche de Jules supprimée, client avec deux personnes, partenaire, fiche rattachée, opération dessus, une ligne dans chacune des 16 tables) : export (section 2), relevés et comptes inactifs (section 6), versions forcées produites par la commande `awk` (section 4), les quatre annulations, puis rétablissement (section 9), modèles de l'étape 1 remplis d'après les relevés | 27 vérifications : après le rétablissement, les 16 tables, `projects` (rattachement et date de modification compris), photos, villes, fichiers, comptes Auth, comptes (actif et fonctions compris), `private.fiches_supprimees` et séquences sont identiques à l'avant-annulation ; une nouvelle activité prend l'identifiant qui suit le dernier exporté |
| (i) Même cycle avec les cas d'échec du réimport (constat N2) : Enzo, cité par l'export (auteur d'un commentaire, intervenant, destinataire d'une notification), désactivé puis supprimé après l'export ; une fiche rattachée, avec son opération, supprimée par sa chargée après l'export ; une ville retirée du catalogue par un admin | le contrôle les trouve tous (rattachement de la fiche, `operations.fiche_id`, `client_villes.ville_id`, `operations.ville_id`, `operation_membres.user_id`, `activites.auteur_id`, `notifications.destinataire_id`) et n'importe rien. Avec les issues de la section 9 collées à l'endroit marqué, l'import est complet (26 vérifications) : opération sans fiche ni ville du catalogue, Nancy retirée des villes recherchées, Alvin à la place d'Enzo comme intervenant et auteur du commentaire, la notification d'Enzo retirée, tout le reste identique. Variante où le commentaire d'Enzo est retiré au lieu d'être réattribué : import complet aussi, la tâche créée depuis ce commentaire perd seulement ce lien (26 vérifications). La contre-vérification avait constaté que le réimport précédent, sans préparation ni contrôle, échouait en entier dans les deux premiers cas, sans rien importer |
| (j) Écriture validée pendant l'annulation (constat N3), 3 essais par cas, comparés à la version précédente des scripts | une notification insérée par `service_role`, validée 2 s plus tard, pendant `annulation_squelette` sans réglage : refus « public.notifications : 1 », la ligne reste (avant : l'annulation passait et la ligne disparaissait avec la table) ; une désactivation validée pendant `annulation_socle` : refus « comptes inactifs (alvin.charge.test@capsul-france.com) » (avant : l'annulation passait, la désactivation était perdue) |
| Objets inattendus : vue, policy (sur une table du suivi, sur clients, sur projects), trigger, clé étrangère, index, statistique, contrainte, séquence, fonction, d'une migration plus récente ou posés à la main | 56 vérifications : refus en les nommant, rien ne change ; une policy d'origine remise à la main est recréée à l'identique ; `pg_trgm` est gardée si un index s'en sert. Dont le constat 1 de la revue, reproduit à l'identique (fonction `private.fil_fiche_modifiee()` et trigger `d_fil_fiche` sur `projects`, qui lit `new.client_id`) : refusé par chacune des trois premières annulations ; une fonction de `public` qui appelle `creer_client` ; un trigger sur `operations` ou sur `projects` dont la fonction est dans un autre schéma. L'angle mort annoncé (fonction d'un autre schéma sans trigger examiné) est vérifié : l'annulation passe, seule cette fonction échoue ensuite, et la requête de la section 8 la trouve. Une fonction écrite en SQL standard (`begin atomic`) dans un autre schéma est vue par les dépendances enregistrées. Constat N4 : index sur `users.actif` (condition), sur `users.fonctions` et sur `(not actif)`, statistique étendue, contrainte unique `(id, actif)` : refus « des objets se servent encore du socle (constraint users_actif_uniq on table users, index users_actifs_idx, index users_fonctions_idx, statistics object users_actif_stat) », et, l'index retiré, l'annulation passe avec les empreintes de la production ; séquence liée à `users.actif` : refusée comme relation inattendue ; index partiel, statistique, contrainte unique et séquence sur `projects.client_id` : refusés par `annulation_squelette`, chacun nommé (avant, tous disparaissaient sans refus ni avis) |
| Bornes | un verrou tenu au-delà de 5 s sur `users`, `storage.objects` ou `projects` : « canceling statement due to lock timeout », rien ne change (6 vérifications) |
| Ordre des verrous | une page qui lit des fiches, des photos ou des fichiers puis `users` pendant `annulation_squelette` ou `annulation_socle` : les deux aboutissent (sessions `postgres`, 4 vérifications ; sessions `authenticator` au jeton de Quentin, 3 essais par table, avec la version précédente comme avec la nouvelle). `annulation_squelette`, 3 essais par cas, comparée à la version précédente du script : un traitement qui lit `clients`, `activites` ou `client_villes` puis `users`, `projects` ou `villes` faisait échouer l'annulation en interblocage, il aboutit maintenant ; une suppression de fiche rattachée aboutit dans les deux versions ; une suppression de ville par un admin échoue une fois dans les deux versions ; un traitement qui lit `operations` puis `projects` fait échouer l'annulation dans les deux versions. Verrouiller `operations` avant `projects`, avec les autres tables du suivi, faisait échouer l'annulation à chaque suppression de fiche rattachée (3 essais sur 3), d'où sa place juste après `projects` |
| Connexions et envois de photos en cours, 3 essais par cas et par annulation, version précédente et nouvelle version des scripts | mêmes résultats dans les deux versions. Une connexion qui a mis à jour `auth.users` et écrit ensuite un jeton : aboutit avec `annulation_rpc_clients` et `annulation_squelette`, échoue une fois (« deadlock detected ») avec `annulation_droits_clients` et `annulation_socle`, l'annulation passant. Un envoi de photo comme `uploadPhoto` (dépôt du fichier en rôle authenticated au jeton de Quentin, après lecture du bucket, puis ligne `project_images`) : aboutit pendant les trois premières annulations ; pendant `annulation_socle`, soit le dépôt du fichier échoue (aucun fichier déposé), soit, quand une connexion retient l'annulation, c'est l'annulation qui échoue et l'envoi aboutit. Aucun fichier n'est resté sans sa ligne. Une suppression de ville par un admin pendant `annulation_socle` échoue une fois, dans les deux versions |
| Voie de secours | le générateur de la section 5, extrait tel quel, pour `annulation_rpc_clients` puis `annulation_droits_clients` : chaque fichier enregistre sa ligne d'historique au md5 du fichier (table `supabase_migrations.schema_migrations` recréée sur le banc) ; rejoué, il refuse, n'ajoute aucune ligne et ne change rien ; la requête de la section 3, étape 3, rend les deux lignes (4 vérifications) |
| Renommage (constat N5) | copie du dépôt où les quatre migrations et les quatre annulations prennent des versions de production fictives (`20261208143000_v2_socle.sql` à `20261208143041_v2_rpc_clients.sql`) : les commandes des sections 3 (étape 4), 4, 5 et 10, extraites telles quelles, trouvent leurs fichiers ; banc complet (438 tests, 0 échec, bornes vérifiées sur les fichiers renommés), répétition (81 vérifications, 0 échec) et cycle (h) (27 vérifications) passent, sans rien changer d'autre que les noms de fichiers |
| Durée | sans attente de verrou, de 108 à 167 ms par annulation de bout en bout, dont environ 100 ms de lancement de `psql` |

Non couvert par le banc : `apply_migration` lui-même (enregistrement, affichage des avis), le dashboard, l'API d'administration d'Auth (bannissement, suppression d'un compte), le service Storage lui-même (le dépôt d'un fichier est simulé par son écriture dans `storage.objects`), la durée et la charge réelles en production, la liste complète des tables d'auth que supautils verrouille en production (plus longue que sur l'image locale).
