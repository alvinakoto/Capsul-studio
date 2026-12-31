# Annulation des migrations de la v2

Rédigé le 3 décembre 2026, revu le 4. **Rien de ce dossier n'a été exécuté en production.** Les quatre scripts ont été éprouvés sur le banc local (image `supabase/postgres:17.6.1.155`, celle de la production), voir la section 10.

## En bref

Ce dossier a d'abord porté les quatre annulations du sprint 1, décrites dans les sections 1 à 10. Deux s'y sont ajoutées le 5 décembre 2026, décrites à la section 11 : `annulation_reprise` (schéma `reprise`, indépendante des autres) et `annulation_operations` (sprint 2, base des opérations), **qui passe avant les quatre du sprint 1** : tant qu'elle n'est pas faite, `annulation_rpc_clients` refuse en nommant les fonctions et les triggers des opérations.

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
  - quand des données dont la perte compte existent : des lignes dans les tables du suivi ou une fiche rattachée à un client (`annulation_squelette`, qui les compte une fois ces tables verrouillées), un compte inactif (`annulation_socle`, qui les compte de nouveau une fois `users` verrouillée). Une telle écriture (ligne du suivi, rattachement d'une fiche, désactivation d'un compte), validée pendant une annulation jouée sans réglage, est ainsi comptée et la fait refuser : elle n'est jamais perdue sans refus. Les fonctions des comptes et `private.fiches_supprimees`, eux, s'effacent sans refus (puce suivante). La version forcée (section 4), elle, passe outre : une écriture validée après l'export disparaît avec les tables du suivi, un compte désactivé après le bannissement de la section 6 retrouve ses droits, seulement signalés dans son avis. D'où le contrôle de la section 4, juste avant de la jouer (nombres de lignes comparés à ceux de l'export, comptes inactifs comparés aux comptes bannis à la section 6).
- `annulation_socle` efface aussi, **sans refus**, les fonctions des comptes et les lignes de `private.fiches_supprimees` (dernier propriétaire de chaque fiche supprimée pendant la v2), en plus des drapeaux d'activation (tous à vrai quand elle passe sans réglage, puisqu'un compte inactif la fait refuser). Un avis compte les fonctions et les lignes effacées, mais `apply_migration` ne l'affiche peut-être pas : les relevés de la section 2 sont la vraie garantie, même quand la version sans réglage passe.
- Deux garde-fous seulement se forcent, par la ligne `set local capsul.annulation_forcee = 'on';` : les données du suivi (`annulation_squelette`) et les comptes inactifs (`annulation_socle`). Voir la section 4.
- Comptes inactifs, avant `annulation_socle` : on les bannit tous, sans en supprimer aucun (la spécification exclut de supprimer un compte : « On ne supprime pas : on désactive (comptes, partenaires, modèles de tâches) »), puis on joue la version forcée, juste après le contrôle de la section 4 (section 6). Ces bannissements survivent au rétablissement du socle : on lève ensuite celui des comptes qui doivent se reconnecter (section 9). Supprimer un compte n'est possible que sur décision explicite d'Alvin, pour un compte sans fiche, sans fiche supprimée et absent de `comptes_cites.csv` ; si Alvin les fait tous supprimer, il ne reste aucun compte inactif et la version sans réglage passe.
- Données du suivi à garder : l'export de la section 2 (étape 5) les sauve avec la liste des comptes qu'elles citent (clés étrangères et mentions des commentaires) ; aucun compte de cette liste ne se supprime ensuite, même sur décision d'Alvin (section 6) ; le réimport de la section 9 contrôle tout avant d'importer, nomme chaque ligne qui cite un compte, une fiche ou une ville disparus, et donne une issue pour chaque cas.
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

1. Accord écrit d'Alvin. Heure creuse : les annulations verrouillent des tables de l'application quelques instants (une requête anonyme, comme celle du PDF diagnostic, échoue au-delà de 3 s d'attente), et une requête en cours peut se retrouver en interblocage avec l'une d'elles (section 3, étape 2) : une connexion pendant les annulations des droits et du socle, un envoi de photo pendant celle du socle, une suppression de ville par un admin pendant celles du squelette et du socle, un traitement qui lit les tables de l'application dans l'ordre inverse de ses verrous pendant celle du squelette. L'une des deux échoue alors une fois, sans rien changer : la requête, à refaire, ou l'annulation, à relancer à l'identique.
2. Sauvegarde : la sauvegarde quotidienne de l'offre Pro, et un `pg_dump` juste avant (spécification, section 13, Alvin n°9).
3. L'application d'abord : redéployer une version qui ne se sert plus de ce qu'on retire.
   - `annulation_rpc_clients` : aucun appel à `creer_client` ni à `clients_similaires` (drapeau `SUIVI_ACTIF` éteint).
   - `annulation_droits_clients`, `annulation_squelette` : aucun écran du suivi (`SUIVI_ACTIF` éteint).
   - `annulation_socle` : aucune lecture de `users.actif` ni de `users.fonctions` (écran d'attente, `estAdministrateur`, libellé « Admin ») ; sinon toute lecture de `users` échoue (42703) pour tout le monde.
   Le code en service le 3 décembre ne lit aucun de ces objets.
4. Juste avant `annulation_socle` : une fois les trois autres annulations faites, **après** les bannissements de l'étape 6 et l'attente de l'expiration des jetons, immédiatement avant le contrôle de la section 4 (un compte qui change d'état, des fonctions modifiées ou une fiche supprimée entre-temps doivent y figurer), relevés gardés hors du dépôt (données personnelles) ; ils servent si le socle est appliqué de nouveau, qui active tous les comptes, vide les fonctions et repart d'une table `private.fiches_supprimees` vide (section 9) :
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
   -- Rattachements des fiches (projects.client_id). La date de modification ne sert qu'au contrôle : le réimport
   -- ne la repose pas.
   \copy (select id, client_id, updated_at from public.projects where client_id is not null order by id) to 'rattachements.csv' with (format csv, header)
   -- Dernier identifiant donné par chaque colonne identity ; comptes cités par ces tables (clés vers users, et
   -- mentions des commentaires : colonne mentions et jetons <@uuid> du contenu, sans clé étrangère) ; nombres de
   -- lignes, écrits comme dans le message de refus d'annulation_squelette (contrôle de la section 4).
   create temporary table export_identifiants (table_name text, column_name text, last_value bigint, is_called boolean);
   create temporary table export_comptes (id uuid, citation text);
   create temporary table export_lignes (texte text);
   do $$
   declare
     v_tables constant regclass[] := array['public.partenaires', 'public.clients', 'public.contacts', 'public.client_villes',
       'public.operations', 'public.operation_membres', 'public.operation_partenaires', 'public.modeles_taches',
       'public.activites', 'public.taches', 'public.documents', 'public.notifications', 'public.emails',
       'private.journal_erreurs', 'private.journal_cron', 'private.resumes_envoyes'];
     -- Ordre du message de refus d'annulation_squelette.
     v_ordre constant text[] := array['public.emails', 'public.notifications', 'public.documents', 'public.taches',
       'public.activites', 'public.modeles_taches', 'public.operation_partenaires', 'public.operation_membres',
       'public.operations', 'public.client_villes', 'public.contacts', 'public.clients', 'public.partenaires',
       'private.journal_erreurs', 'private.journal_cron', 'private.resumes_envoyes'];
     r record;
     v_dernier bigint;
     v_appele boolean;
     v_table text;
     v_n bigint;
     v_lignes text;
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
     insert into pg_temp.export_comptes
     select m.id, 'public.activites.mentions (' || count(distinct a.id) || ')'
       from public.activites a cross join lateral pg_catalog.unnest(a.mentions) as m(id)
      group by m.id;
     insert into pg_temp.export_comptes
     select j.t[1]::uuid, 'public.activites.contenu (' || count(distinct a.id) || ')'
       from public.activites a
       cross join lateral pg_catalog.regexp_matches(a.contenu,
         '<@([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})>', 'g') as j(t)
      group by 1;
     foreach v_table in array v_ordre loop
       execute pg_catalog.format('select count(*) from %s', v_table) into v_n;
       if v_n > 0 then
         v_lignes := pg_catalog.concat_ws(', ', v_lignes, pg_catalog.format('%s : %s', v_table, v_n));
       end if;
     end loop;
     select count(*) into v_n from public.projects where client_id is not null;
     if v_n > 0 then
       v_lignes := pg_catalog.concat_ws(', ', v_lignes, pg_catalog.format('fiches rattachées à un client : %s', v_n));
     end if;
     insert into pg_temp.export_lignes values (coalesce(v_lignes, 'aucune ligne'));
   end $$;
   \copy pg_temp.export_identifiants to 'identifiants.csv' with (format csv, header)
   \copy (select c.id, u.email, pg_catalog.string_agg(c.citation, ', ' order by c.citation) as citations from pg_temp.export_comptes c left join public.users u on u.id = c.id group by c.id, u.email order by u.email) to 'comptes_cites.csv' with (format csv, header)
   \copy pg_temp.export_lignes to 'lignes_exportees.txt'
   commit;
   SQL
   ```
   Un fichier CSV par table (ligne d'en-tête comprise), plus `rattachements.csv`, `identifiants.csv`, `comptes_cites.csv` (identifiant, adresse et colonnes qui citent chaque compte, mentions comprises) et `lignes_exportees.txt` (nombre de lignes de chaque table et des fiches rattachées, sous la forme du message de refus d'`annulation_squelette`, pour le contrôle de la section 4), tous du même instant, puisqu'ils sortent d'une seule transaction. Garder `comptes_cites.csv` avec l'export : tant que l'export peut servir, aucun compte qui y figure ne se supprime (section 6). Ces fichiers contiennent des données personnelles : ne jamais les mettre dans le dépôt.
6. Avant `annulation_socle`, et avant les relevés de l'étape 4 : bannir les comptes inactifs (section 6).
7. Si la branche de recette existe, y répéter d'abord l'annulation.

## 3. Appliquer une annulation par `apply_migration`

1. `apply_migration` avec `name` = le nom donné dans le tableau « En bref » (`annulation_rpc_clients`, par exemple) et `query` = le contenu du fichier de ce dossier qui porte le nom de la migration (`*_v2_rpc_clients.sql`), **à l'identique** (ou sa version forcée, section 4). La plateforme l'exécute en rôle `postgres`, dans une seule transaction, et l'enregistre dans `supabase_migrations.schema_migrations` sous sa propre version, l'heure UTC de l'exécution : elle ne laisse pas choisir la version.
2. Si le script refuse, son message dit pourquoi et quoi faire ; rien n'a changé dans le schéma. Vérifier avec `list_migrations` qu'aucune ligne n'a été ajoutée à l'historique. Relancer à l'identique quand le message est l'un de ceux-ci (rien n'a changé non plus) :
   - « canceling statement due to lock timeout » ou « terminating connection due to transaction timeout » : une autre session tenait une table ;
   - « deadlock detected » : interblocage avec une requête en cours. PostgreSQL annule l'une des deux transactions, la première qui constate l'interblocage, une seconde après le début de son attente (`deadlock_timeout`) : la requête, qui échoue une fois sans rien enregistrer et passe quand la personne recommence, ou l'annulation, qui n'a rien changé. Laquelle des deux dépend du moment. Constaté sur le banc local (section 10) :
     - `annulation_droits_clients` et `annulation_socle` touchent à des policies, et supautils 3.4.0 (corrigé en 3.4.4) verrouille alors les tables d'auth, de storage et de realtime une par une, dans son propre ordre. Une connexion en cours (sa transaction a mis à jour `auth.users` et doit encore écrire un jeton) se retrouve en interblocage avec elles, et l'une des deux échoue une fois : la connexion, à refaire, ou l'annulation, à relancer à l'identique. Sur le banc, la connexion a échoué quand ses deux écritures étaient espacées de 2,5 s, et l'une ou l'autre à 1,5 s ; une vraie connexion écrit son jeton quelques millisecondes après avoir mis à jour `auth.users`, et c'est alors sans doute l'annulation qui échouera (déduction, non mesurée avec le service Auth). Pendant `annulation_socle`, un envoi de photo peut échouer au dépôt du fichier, sa première requête (aucun fichier ne reste dans le dossier), ou faire échouer l'annulation ; aucun fichier n'est jamais resté sans sa ligne `project_images` ;
     - pendant `annulation_squelette` et `annulation_socle`, une suppression de ville par un admin quand l'annulation attend déjà `projects`, tenue par une autre requête ; et, pendant `annulation_squelette`, un traitement qui tient une table et demande ensuite une table que l'annulation verrouille avant elle (ordre en tête du script : les tables du suivi sauf `operations`, puis `projects`, `operations`, `villes` et `users`), ce qu'aucun ordre n'empêche dans les deux sens : un traitement qui lit `users` ou `villes` puis n'importe quelle table du suivi, ou `projects` puis une table du suivi autre que `operations` (interblocage qui n'arrivait pas avec la version précédente du script, commit 69c0a96, qui verrouillait `projects`, `villes` et `users` en premier), ou encore `operations` puis `projects`, ou `clients` puis `operation_membres` (interblocage aussi avec cette version). Dans tous ces cas, l'une des deux transactions échoue une fois : la suppression ou le traitement, à refaire, ou l'annulation, à relancer à l'identique. Laquelle dépend du moment. Sur le banc, l'annulation a échoué quand la suppression attendait déjà depuis plus d'une seconde au moment où `projects` s'est libérée, et la suppression sinon (la même chose arrivait avec la version précédente des scripts ; sans cette troisième requête, rien n'échoue) ; l'annulation a échoué quand le traitement demandait sa seconde table moins d'une seconde après qu'elle avait commencé d'attendre, et le traitement sinon (section 10). Au sprint 1, aucun traitement ne lit ces tables.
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
- `annulation_socle` : un compte inactif, banni ou non (section 6). Le réglage atteste qu'ils ont tous été bannis.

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

La version forcée passe outre ce qu'elle trouve, sans refus : une écriture validée après l'export disparaît avec les tables du suivi, et un compte désactivé après le bannissement de la section 6 retrouve les droits d'avant la v2. Elle ne les signale que dans son avis, qu'`apply_migration` n'affiche peut-être pas. D'où un contrôle **juste avant d'appliquer une version forcée** : appliquer de nouveau le fichier sans réglage, à l'identique. D'ordinaire il refuse sans rien changer, et son message dit ce qu'il trouve à cet instant. S'il ne trouve plus rien de ce que le réglage ferait passer (tables du suivi vides et aucune fiche rattachée, ou plus aucun compte inactif), il passe : l'annulation est faite, sans perte de ce que la version forcée aurait effacé en plus. Pour le socle, les fonctions des comptes et les lignes de `private.fiches_supprimees` sont effacées comme toujours, sans refus : c'est pourquoi les relevés de la section 2 (étape 4) se font juste avant. C'est alors ce texte-là, sans réglage, qu'on copie dans `supabase/migrations/` (section 3, étape 4). Ne pas jouer ensuite la version forcée : elle refuserait, l'annulation étant déjà faite (« ... jamais appliquée, ou déjà annulée »).
- `annulation_squelette` donne entre parenthèses le nombre de lignes de chaque table et des fiches rattachées (« public.emails : 1, public.notifications : 2, ..., fiches rattachées à un client : 1 »). Ce texte doit être exactement celui de `lignes_exportees.txt`, écrit par l'export (section 2, étape 5). Coller le message dans `refus.txt`, dans le dossier de l'export, puis :
  ```bash
  if grep -qF "($(cat lignes_exportees.txt))" refus.txt; then
    echo "Mêmes nombres de lignes qu'à l'export : appliquer aussitôt la version forcée."
  else
    echo "Nombres de lignes différents de l'export : quelque chose a été écrit ou supprimé depuis. Refaire l'export (section 2, étape 5), puis ce contrôle."
  fi
  ```
- `annulation_socle` nomme les comptes inactifs : ce doivent être exactement les comptes bannis à la section 6, c'est-à-dire, par défaut, tous les comptes inactifs relevés à son étape 1, aucun n'étant supprimé. Une différence veut dire qu'un compte a changé d'état depuis : la liste gardée (section 6, étape 3) et les relevés de la section 2 (étape 4), d'après lesquels se fait le rétablissement (section 9, étape 1), doivent le suivre. Un compte nommé qui n'a pas été banni (désactivé depuis, par exemple) : le bannir d'abord, attendre l'expiration de ses jetons et l'ajouter à la liste gardée. Un compte banni que le refus ne nomme plus, parce qu'un admin l'a réactivé depuis : le retirer de la liste gardée et lever le bannissement posé à la section 6, puisqu'il est actif (même commande qu'à la section 9, « Rétablir », étape 1). Puis refaire les relevés de la section 2 (étape 4), et ce contrôle. Sans cela, le rétablissement laisserait actif le compte désactivé depuis, sa désactivation étant perdue, et désactiverait de nouveau le compte réactivé. Un compte qu'Alvin a décidé de supprimer (section 6, étape 2) n'existe plus et n'est donc pas nommé ; s'il les a tous fait supprimer, il ne reste aucun compte inactif : la version sans réglage passe, et c'est elle qui est appliquée et copiée (ci-dessus). Les comptes inactifs des relevés de la section 2 (étape 4), pris juste avant ce contrôle, doivent aussi être exactement ceux de la liste gardée : sinon un compte a changé d'état entre-temps, et la même procédure s'applique.

Une écriture validée entre ce contrôle et la version forcée, ou une modification qui ne change aucun nombre de lignes, serait encore perdue sans refus. Avant l'export, arrêter donc tout ce qui écrit dans les tables du suivi : au sprint 1, rien d'autre que le dashboard (les écrans du suivi sont éteints, et aucun code n'utilise `service_role`) ; plus tard, aussi les traitements et les Edge Functions du suivi.

De même pour le socle : une fiche supprimée par un chargé (ligne de `private.fiches_supprimees`), ou l'activation ou les fonctions d'un compte changées par un admin, entre les relevés et la version forcée, seraient perdues sans refus. Enchaîner relevés, contrôle et version forcée, après avoir demandé à l'équipe de ne supprimer aucune fiche, et aux admins de ne toucher à aucun compte, pendant ces quelques minutes. Si c'est arrivé quand même : les photos de la fiche supprimée restent dans son dossier du bucket `project-images`, un admin les supprime ; un changement de compte se refait à la main après le rétablissement.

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

Un compte ne se supprime pas : il se désactive, puis se bannit (spécification, `docs/v2/phase-1.md`, « Principes », point 12 : « On ne supprime pas : on désactive (comptes, partenaires, modèles de tâches) » ; question 6 de la section 8.2 du dossier de livraison, `docs/v2/sprint-1/README.md`). Par défaut, tous les comptes inactifs sont donc bannis, aucun n'est supprimé, et `annulation_socle` se joue avec le réglage (section 4).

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
2. Les bannir tous, admins compris, par l'API d'administration d'Auth, depuis un script local avec la clé `service_role` : `await supabase.auth.admin.updateUserById('<uuid>', { ban_duration: '876000h' })` (environ cent ans). Un jeton d'accès déjà délivré reste valable jusqu'à son expiration : attendre ce délai (une heure par défaut, réglage de durée des jetons d'Auth) avant d'annuler. Pour un admin désactivé, retirer aussi son rôle admin depuis le dashboard (`role = 'charge'`).

   Supprimer un compte (dashboard, Authentication, Users, « Delete user ») n'est possible que sur décision explicite d'Alvin, et seulement pour un compte sans fiche, sans fiche supprimée, et absent de `comptes_cites.csv` si un export de la section 2, étape 5, a été fait : son second compte inutilisé, par exemple. Les clés en RESTRICT de `projects` et de `private.fiches_supprimees` empêchent de supprimer un compte qui a des fiches. Celles des tables du suivi, qui protégeaient aussi les comptes que ces tables citent (auteur d'un commentaire, intervenant, chargé d'un client... ; les notifications, elles, partaient avec leur destinataire), ont disparu avec `annulation_squelette` : seule la liste de l'export les protège encore. Supprimer un compte ne se défait pas : son identifiant ne revient pas, et les lignes de l'export qui le citent ne se réimportent plus telles quelles. Il faudrait les réattribuer à un autre compte ou les retirer (section 9). Dans le doute, bannir.
3. Garder la liste, hors du dépôt : si le socle est appliqué de nouveau, il active tous les comptes. Redésactiver alors ceux-là (`update public.users set actif = false where id = '<uuid>';`) et reposer les fonctions d'après le relevé de la section 2. Leurs bannissements, eux, restent : les lever ensuite pour les comptes qui doivent se reconnecter, un inscrit en attente ou un compte qu'un admin réactive (section 9, « Rétablir », étape 1). Sinon un tel compte, une fois activé, reste banni, et Auth refuse sa connexion sans que rien ne l'explique.
4. Appliquer `annulation_socle` avec le réglage (section 4), juste après le contrôle de cette section : la version sans réglage doit nommer exactement les comptes bannis ici, c'est-à-dire tous ceux de l'étape 1, sauf ceux qu'Alvin a fait supprimer (un compte supprimé n'est plus nommé). Sinon, un compte a changé d'état depuis l'étape 1 : la section 4 dit comment la liste et les relevés le suivent, avant de refaire le contrôle. L'avis « annulation_socle forcée : les comptes inactifs (...) retrouvent les droits d'avant la v2 » les nomme, admins signalés. Si Alvin a fait supprimer tous les comptes inactifs, la version sans réglage ne refuse pas : elle passe, l'annulation est faite (les fonctions des comptes et les lignes de `private.fiches_supprimees` sont effacées comme toujours, sans refus : relevés de la section 2, étape 4), et c'est ce texte-là qu'on copie dans `supabase/migrations/` (section 3, étape 4) ; la version forcée refuserait ensuite (« le socle n'est pas en place (migration v2_socle jamais appliquée, ou déjà annulée) »).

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
| tous les quatre | tout objet que PostgreSQL enregistre comme dépendant (dépendance normale) de ce que le script supprime : vue ou vue matérialisée (nommée elle-même), règle posée par `create rule` (nommée avec sa table, « rule r_client on table projects »), clé étrangère, policy, contrainte CHECK, colonne générée, index ou statistique dont l'expression appelle une fonction supprimée, fonction écrite en SQL standard (`begin atomic`), publication qui liste une colonne supprimée (liste de colonnes ou filtre de lignes) |
| `annulation_squelette`, `annulation_socle` | sur les colonnes qu'ils suppriment (`projects.client_id` ; `users.actif` et `users.fonctions`), aussi ce que PostgreSQL emporterait avec la colonne sans rien dire (dépendance automatique) : index sur la colonne, une expression ou une condition, statistique étendue, contrainte (unique, par exemple), séquence liée à la colonne. Seuls ceux des migrations sont attendus : `projects_client_id_fkey`, `projects_id_client_uniq` et `projects_client_id_idx` ; `users_fonctions_check` et le défaut de chaque colonne |
| `annulation_squelette`, `annulation_socle` | ce qui reprend ces colonnes sans aucune dépendance enregistrée sur elles, et les perdrait avec leurs valeurs : table qui hérite de `projects` ou de `users`, colonne d'une autre table dont le type est la ligne de `projects` ou de `users` (directement, en tableau, par un domaine, par un type plage ou multiplage, ou par un type composite qui la contient : type créé par `create type`, ou type de ligne d'une vue, d'une table, d'une vue matérialisée ou d'une table étrangère ; et toute combinaison de ces formes), vue matérialisée qui reprend cette ligne, quel que soit leur schéma ; et ce qui dépend du type de ligne d'une table qu'ils suppriment ou de son type tableau (colonne, fonction, domaine ou type plage qui prend l'un de ces types) |
| tous les quatre | toute fonction de `public` et de `private` (hors extensions) absente de sa liste, et tout trigger inconnu sur `projects`, `project_images`, `villes` et `users`, quel que soit le schéma de sa fonction |
| `annulation_rpc_clients`, `annulation_droits_clients` | tout trigger inconnu sur les 16 tables du suivi |
| `annulation_droits_clients` | toute policy des tables des clients (`clients`, `contacts`, `client_villes`, `partenaires`) qui n'est pas de sa migration |
| `annulation_squelette` | toute policy et tout trigger restés sur les 16 tables du suivi |
| `annulation_socle` | toute policy de `projects`, `project_images`, `villes`, `users` et `storage.objects` qui n'est ni du socle ni de la migration de base ; toute table, vue ou séquence de `public` et de `private` hors de ces deux migrations |

La liste des fonctions et des triggers compte, parce qu'une fonction écrite en plpgsql, ou en SQL dans une chaîne, n'enregistre aucune dépendance sur ce que cite son corps. Sans elle, une fonction de trigger posée sur `projects`, qui lit `new.client_id` ou écrit dans une table du suivi, passerait le garde-fou d'`annulation_squelette`, et tout enregistrement de fiche échouerait ensuite pour tout le monde (constat de la revue, reproduit et refusé sur le banc, section 10).

**Ce qu'ils ne voient pas** :
- une fonction d'un autre schéma (schéma `extensions`, hook d'Auth, schéma ajouté plus tard) qui cite dans son corps un objet supprimé, sauf si elle sert à un trigger des tables examinées ; un appel extérieur (Edge Function, scénario Make, tâche planifiée d'un sprint suivant). Après l'annulation, seul cet appel échoue. La requête ci-dessous cherche ces fonctions dans leur texte ;
- ce qui appartient à une table que le script supprime (index, contrainte, statistique ou défaut d'une des 16 tables du suivi, ou de `private.fiches_supprimees`) : il disparaît avec elle, comme son contenu, sans refus ni avis. Une policy ou un trigger d'une table du suivi, eux, sont refusés ;
- les droits accordés sur une colonne supprimée, son commentaire, son éventuelle étiquette de sécurité et ses réglages (statistiques, stockage), qui disparaissent avec elle sans rien emporter d'autre ;
- une vue (non matérialisée) qui reprend la ligne entière de `projects` ou de `users` (`select p from public.projects p`, par exemple ; pour `annulation_socle`, une vue d'un autre schéma que `public` et `private`, où toute vue inconnue est refusée) : PostgreSQL n'enregistre alors une dépendance que sur la table, pas sur la colonne. L'annulation passe, et la vue rend ensuite des lignes sans la colonne supprimée ; elle-même ne stocke rien, mais ce qui y lisait la colonne échoue (« column "client_id" not found in data type projects »). Une colonne d'une table dont le type est la ligne d'une telle vue (directement, en tableau, par un domaine, un type composite, un type plage ou multiplage), elle, stocke des lignes entières de `projects` ou de `users` : elle est refusée et nommée, comme une vue matérialisée qui reprend cette ligne. Une fonction d'un autre schéma qui rend des lignes de `projects` ou de `users` (`returns setof public.projects`) se comporte comme cette vue : elle passe, puis rend ses lignes sans la colonne.

Avant d'annuler en production, chercher les fonctions des autres schémas :

```sql
-- Fonctions hors de public et private, hors extensions, dont le texte cite un objet que suppriment les quatre
-- annulations : les 17 tables, les colonnes client_id, actif et fonctions, les 23 fonctions (recherche sur le texte).
select p.oid::regprocedure
  from pg_proc p
 where p.pronamespace not in ('pg_catalog'::regnamespace, 'information_schema'::regnamespace,
                              'public'::regnamespace, 'private'::regnamespace)
   and not exists (select 1 from pg_depend e where e.classid = 'pg_proc'::regclass and e.objid = p.oid and e.deptype = 'e')
   and p.prosrc ~* ('\m(partenaires|clients|contacts|client_villes|operations|operation_membres|operation_partenaires'
                    '|modeles_taches|activites|taches|documents|notifications|emails|journal_erreurs|journal_cron'
                    '|resumes_envoyes|fiches_supprimees|client_id|actif|fonctions|rang_etape|est_membre_actif|compte_actif'
                    '|aujourdhui|en_reprise|normaliser|horodater|fiche_existe|adresse_autorisee|adresse_auth_modifiee'
                    '|dernier_proprietaire|noter_fiche_supprimee|projects_avant|est_intervenant_client|peut_voir_client'
                    '|peut_modifier_client|peut_voir_confidentiel|peut_modifier_operation|figer_reprise|clients_avant|dater'
                    '|creer_client|clients_similaires)\M');
```

La liste des mots couvre tout ce que suppriment les quatre annulations : les 16 tables du suivi et `private.fiches_supprimees`, les colonnes `projects.client_id`, `users.actif` et `users.fonctions`, les 12 fonctions du socle, `private.rang_etape`, les 8 fonctions des droits et les 2 fonctions des RPC. La recherche porte sur le texte, mot entier : examiner chaque fonction rendue, un mot comme `documents`, `emails` ou `actif` peut appartenir à une fonction de la plateforme sans rapport avec le suivi ; à l'inverse, un nom construit par morceaux dans une requête dynamique (`'client' || '_id'`) lui échappe. Sur l'image locale, après les quatre migrations, elle ne rend rien ; sur le banc, elle rend les aides de test `tests.uid(text)` et `tests.id(text)`, qui n'existent pas en production (le mot `actif` est dans leurs commentaires).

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
   Les bannissements de la section 6 restent après le rétablissement : le socle ne touche pas à `auth.users.banned_until`. Une fois les comptes redésactivés par la première requête, jamais avant (le socle vient de les activer tous), lever le bannissement de chacun de ceux qui doivent pouvoir se connecter de nouveau, par l'API d'administration d'Auth, comme à la section 6 : `await supabase.auth.admin.updateUserById('<uuid>', { ban_duration: 'none' })`. Un inscrit en attente retrouve alors l'écran d'attente, jusqu'à ce qu'un admin l'active (étape d'activation de l'en-tête du socle) ; pour un compte désactivé qu'un admin réactivera plus tard, lever son bannissement au moment de l'activer. Sans cela, le compte reste banni une fois activé, et Auth refuse sa connexion sans que rien ne l'explique. Garder banni un compte qui a quitté l'équipe, et tout compte qui l'était déjà avant la section 6 (colonne `banned_until` de la liste de son étape 1).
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
   --    Chaque cas est nommé, avec la clé primaire des lignes en cause.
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
              pg_catalog.string_agg(pg_catalog.format('t.%I', f.attname), ', ' order by x.n) as visee,
              (select pg_catalog.string_agg(pa.attname::text, ', ' order by o.n)
                 from pg_catalog.pg_index pi
                 cross join lateral pg_catalog.unnest(pi.indkey::pg_catalog.int2[]) with ordinality as o(col, n)
                 join pg_catalog.pg_attribute pa on pa.attrelid = pi.indrelid and pa.attnum = o.col
                where pi.indrelid = c.oid and pi.indisprimary) as cle,
              (select pg_catalog.string_agg(pg_catalog.format('s.%I', pa.attname), ', ' order by o.n)
                 from pg_catalog.pg_index pi
                 cross join lateral pg_catalog.unnest(pi.indkey::pg_catalog.int2[]) with ordinality as o(col, n)
                 join pg_catalog.pg_attribute pa on pa.attrelid = pi.indrelid and pa.attnum = o.col
                where pi.indrelid = c.oid and pi.indisprimary) as cle_source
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
        group by k.oid, c.oid, n.nspname, c.relname, nv.nspname, cv.relname
     loop
       execute pg_catalog.format(
         'select pg_catalog.string_agg(pg_catalog.format(%L, x.v, x.n, x.cles), '', '' order by x.v)
            from (select pg_catalog.concat_ws('','', %s) as v, count(*) as n,
                         pg_catalog.string_agg(pg_catalog.concat_ws('','', %s), '' ; '' order by pg_catalog.concat_ws('','', %s)) as cles
                    from pg_temp.%I s
                   where row(%s) is not null and not exists (select 1 from %s t where row(%s) = row(%s))
                   group by 1) x',
         r.nom_table || '.' || r.colonnes || ' = %s : absent de ' || r.cible || ' (%s ligne(s), ' || r.cle || ' : %s)',
         r.source, r.cle_source, r.cle_source, r.preparation, r.source, r.cible, r.visee, r.source)
         into v_cas;
       if v_cas is not null then
         v_liste := pg_catalog.concat_ws(', ', v_liste, v_cas);
       end if;
     end loop;
     -- Mentions des commentaires (colonne mentions, jetons <@uuid> du contenu) : des comptes cités sans clé étrangère.
     select pg_catalog.string_agg(pg_catalog.format('%s : absent de public.users (%s ligne(s), id : %s)', m.cas, m.n, m.ids),
                                  ', ' order by m.cas)
       into v_cas
       from (select x.cas, count(distinct x.id) as n,
                    pg_catalog.string_agg(distinct x.id::text, ' ; ' order by x.id::text) as ids
               from (select 'public.activites.mentions contient ' || u.id as cas, u.id as compte, a.id
                       from pg_temp.import_activites a cross join lateral pg_catalog.unnest(a.mentions) as u(id)
                     union all
                     select 'public.activites.contenu cite <@' || j.t[1] || '>', j.t[1]::uuid, a.id
                       from pg_temp.import_activites a
                       cross join lateral pg_catalog.regexp_matches(a.contenu,
                         '<@([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})>', 'g') as j(t)) as x
              where not exists (select 1 from public.users u where u.id = x.compte)
              group by x.cas) as m;
     if v_cas is not null then
       v_liste := pg_catalog.concat_ws(', ', v_liste, v_cas);
     end if;
     if v_liste is not null then
       raise exception 'réimport arrêté, rien n''est importé : l''export cite des lignes qui n''existent plus (%). Issue de chaque cas : supabase/retour_arriere/README.md, section 9.', v_liste;
     end if;
     -- Fiches rattachées modifiées depuis l'export : rattachées quand même, date de modification gardée.
     select pg_catalog.string_agg(pg_catalog.format('%s (modifiée le %s, export du %s)', p.id, p.updated_at, i.updated_at),
                                  ', ' order by p.id)
       into v_cas
       from pg_temp.import_rattachements i
       join public.projects p on p.id = i.id
      where p.updated_at is distinct from i.updated_at;
     if v_cas is not null then
       raise notice 'fiches rattachées modifiées depuis l''export, rattachées quand même, date de modification gardée : %', v_cas;
     end if;
   end $$;
   -- 4. Import, dans l'ordre des clés étrangères ; dates et identifiants repris tels quels.
   insert into public.partenaires overriding system value select * from pg_temp.import_partenaires;
   insert into public.clients overriding system value select * from pg_temp.import_clients;
   insert into public.contacts overriding system value select * from pg_temp.import_contacts;
   insert into public.client_villes overriding system value select * from pg_temp.import_client_villes;
   alter table public.projects disable trigger trg_projects_updated_at;
   update public.projects p set client_id = r.client_id from pg_temp.import_rattachements r where p.id = r.id;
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
   L'ordre d'avant est gardé : clients avant leurs personnes ; rattachements avant les opérations, car la clé `operations_fiche_du_client` exige que la fiche d'une opération soit rattachée au même client ; identifiants repris tels quels (`overriding system value`), et séquences reposées d'après `identifiants.csv`, pour que les suivants reprennent après les derniers exportés. Seul `client_id` est posé sur les fiches, le trigger `trg_projects_updated_at` suspendu le temps de la mise à jour : chaque fiche garde la date de modification qu'elle a au moment du réimport, celle de l'export si elle n'a pas changé depuis, celle de sa dernière modification sinon. La colonne `updated_at` de `rattachements.csv` ne sert qu'au contrôle : un avis nomme les fiches rattachées modifiées depuis l'export. Si le squelette rétabli n'a plus exactement les colonnes des tables exportées, le chargement s'arrête sur « column name mismatch in header line » ou « wrong number of fields in header line », sans rien importer : adapter alors la préparation à la main.

   **Quand le contrôle arrête le réimport.** Entre l'export et le rétablissement, l'application reste en service : un chargé a pu supprimer une fiche rattachée, un admin retirer une ville du catalogue, et un compte a pu être supprimé malgré la section 6 (par erreur, ou sur décision d'Alvin), qui exclut de supprimer un compte cité par l'export. Le contrôle s'arrête alors sur « réimport arrêté, rien n'est importé », en nommant chaque cas : table et colonne, valeur, table où elle manque, nombre de lignes et clé primaire de chacune (par exemple « public.activites.auteur_id = ... : absent de public.users (1 ligne(s), id : 3) »). Les mentions d'un commentaire (colonne `mentions` et jetons `<@uuid>` du contenu) citent des comptes sans clé étrangère : le contrôle les vérifie aussi (« public.activites.mentions contient ... », « public.activites.contenu cite <@...> »). Pour chaque cas, coller le bloc qui convient à l'endroit marqué « 2. Issues » du script, valeurs remplies, puis relancer tout le script :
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
   - compte absent (`... absent de public.users`, mentions comprises). Ses lignes passent à un compte existant que choisit Alvin, le sien ou celui qui reprend les dossiers du compte supprimé, et ses mentions avec elles : un commentaire qui le mentionnait mentionne ensuite le compte choisi :
     ```sql
     -- Compte supprimé depuis l'export : ses lignes passent au compte choisi par Alvin, ses mentions aussi (colonne
     -- mentions et jetons <@uuid> du contenu). Ce qui ne vaut que pour le compte supprimé est retiré : ses
     -- notifications, ses résumés du matin, et sa place d'intervenant sur une opération où le compte choisi intervient
     -- déjà.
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
       update pg_temp.import_activites
          set mentions = case when v_choisi = any (mentions) then pg_catalog.array_remove(mentions, v_supprime)
                              else pg_catalog.array_replace(mentions, v_supprime, v_choisi) end,
              contenu = pg_catalog.regexp_replace(contenu, '<@' || v_supprime || '>', '<@' || v_choisi || '>', 'gi')
        where v_supprime = any (mentions) or contenu ~* ('<@' || v_supprime || '>');
     end $$;
     ```
     Pour retirer une ligne plutôt que la réattribuer, la supprimer de sa table de préparation, avant ce bloc : la clé primaire donnée par le message la désigne. Un commentaire ne peut pas perdre son auteur (contrainte `activites_auteur_check`) : le réattribuer, ou le retirer ainsi, avec ce qui le cite (son identifiant est la valeur `id` du message) :
     ```sql
     -- Commentaire à retirer plutôt qu'à réattribuer (un commentaire garde toujours un auteur, contrainte
     -- activites_auteur_check) : ce qui le cite suit, comme l'aurait fait sa suppression.
     delete from pg_temp.import_activites where id = <id du commentaire>;
     update pg_temp.import_taches set activite_source_id = null where activite_source_id = <id du commentaire>;
     update pg_temp.import_documents set activite_id = null where activite_id = <id du commentaire>;
     delete from pg_temp.import_notifications where activite_id = <id du commentaire>;
     ```
3. Puis les droits et les RPC.

## 10. Essais sur le banc local, les 3 et 4 décembre 2026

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
| (a) Migration de base, quatre migrations, quatre annulations dans l'ordre inverse (bloc ci-dessus) | empreintes identiques à la production (94) ; `auth.users` ne garde que `on_auth_user_created` (rejoué aux tours 4 et 5 sur les scripts actuels : mêmes résultats) |
| (b) Données de la répétition (`essai_sur_existant.sh` : 7 comptes, 11 fiches, 22 photos, 24 fichiers), puis usage de la v2 : Enzo inscrit, confirmé et activé, second compte d'Alvin désactivé, un compte en attente, fonctions posées, fiche de Jules supprimée (notée dans `private.fiches_supprimees`), client créé par Quentin pour Eloïse avec deux personnes, partenaire, fiche rattachée | 52 vérifications : les requêtes des sections 2 et 6 rendent ce qu'on attend (la colonne `auth.users.banned_until`, absente de l'image locale, ajoutée pour l'essai) ; RPC et droits annulés sans réglage ; `annulation_squelette` refuse (lignes par table), rien ne change, puis passe forcée ; `annulation_socle` refuse (les deux comptes inactifs), rien ne change, puis passe forcée, avec les avis « comptes inactifs (...) » et « effacés avec le socle, sans refus : les fonctions de 7 compte(s), 1 ligne(s) de private.fiches_supprimees ». Ensuite : comptes Auth (9), comptes (9), fiches (10), photos (20), villes (3) et fichiers (24) identiques à l'avant-annulation, sur leurs colonnes d'origine, empreintes identiques à la production, et 28 vérifications : chaque propriétaire lit et modifie ses fiches et ses photos, un collègue non, l'admin lit tout, le PDF diagnostic lit Reims sans compte, et les failles annoncées sont bien revenues |
| (c) Annulations copiées dans `supabase/migrations/` comme après `apply_migration`, sur des copies du dépôt | `annulation_rpc_clients` seule, puis la migration des RPC de nouveau : 440 tests, 0 échec ; sans nouvelle application : seul `05_rpc.sql` échoue (28 sur 39) ; RPC et droits : 116 échecs (section 3, étape 5) ; après le squelette puis le socle, `donnees_test.sql` ne se charge plus. Les quatre annulations puis les quatre migrations de nouveau : 446 tests, 0 échec (rejoué aux tours 4 et 5 sur les scripts actuels : 446 tests, 0 échec) |
| (d) Chaque annulation jouée une seconde fois, et hors de l'ordre, à chaque étape | 37 vérifications : refus au message clair, schéma identique avant et après |
| (e) Données de la répétition juste après les migrations (comptes tous actifs, tables du suivi vides) : `essai_sur_existant.sh` sur une copie du dépôt où les quatre annulations suivent les migrations | les quatre annulations passent sans réglage ; 12 vérifications sur 52 du scénario 1, qui décrivent la v2, échouent ensuite comme prévu ; les scénarios 2 à 10 passent (81 vérifications, 12 échecs ; rejoué aux tours 4 et 5 sur les scripts actuels : mêmes résultats) |
| (f) Comptes tous actifs, fonctions posées pour 7 comptes, une fiche supprimée, tables du suivi vides | les quatre annulations passent sans réglage ; `annulation_socle` donne l'avis « effacés avec le socle, sans refus : les fonctions de 7 compte(s), 1 ligne(s) de private.fiches_supprimees » |
| (g) Lucas, admin, désactivé | refus « comptes inactifs (lucas.test@capsul-france.com (admin)) », avec « un admin désactivé redevient admin, avec toutes les fiches et tous les comptes » ; l'avis de la version forcée le dit aussi ; après elle, Lucas lit bien les 10 fiches et les 7 comptes ((f) et (g) : 11 vérifications) |
| (h) Cycle complet avec les blocs de code de ce README extraits tels quels (seuls `$BASE` et les chemins de `/tmp` remplacés), sur les données de la répétition et l'usage de la v2 (fonctions posées, Enzo inscrit et activé, second compte d'Alvin et Florian désactivés, fiche de Jules supprimée, client avec deux personnes, partenaire, fiche rattachée, opération dessus, une ligne dans chacune des 16 tables) : `annulation_rpc_clients` par la voie de secours (section 5), section 3 (étapes 3 et 4) sur une copie du dépôt, export (section 2), versions forcées produites par la commande `awk` et contrôle qui précède chacune (section 4), relevés juste avant `annulation_socle` et comptes inactifs (section 6), les quatre annulations, puis rétablissement (section 9), modèles de l'étape 1 remplis d'après les relevés | Tours précédents, comptes inactifs traités comme le disait alors la section 6 (second compte d'Alvin supprimé, Florian banni) : 33 vérifications : les deux contrôles de la section 4 passent (mêmes nombres de lignes qu'à l'export ; seul Florian nommé), empreintes de la production après les quatre annulations ; après le rétablissement, les 16 tables, les rattachements (date de modification comprise), fiches, photos, villes, fichiers, comptes Auth, comptes (actif et fonctions compris), `private.fiches_supprimees` et séquences sont identiques à l'avant-annulation ; une nouvelle activité prend l'identifiant qui suit le dernier exporté. Variante où Eloïse renomme sa fiche rattachée après l'export : la fiche est de nouveau rattachée avec la date de cette modification, et l'avis du réimport la nomme (34 vérifications ; le réimport précédent lui remettait la date de l'export, constat de la contre-vérification). Contrôle de la section 4 pour le socle (constat de la contre-vérification suivante) : le refus nomme exactement les comptes bannis (Florian), le compte supprimé n'y figurant plus ; quand tous les comptes inactifs ont été supprimés, la version sans réglage passe, annulation faite avec les empreintes de la production, et la version forcée refuse ensuite (« le socle n'est pas en place (migration v2_socle jamais appliquée, ou déjà annulée) ») : c'est le texte sans réglage qu'on copie (sections 4 et 6). Cycle rejoué sur l'état final des scripts et de ce README d'alors : 26 vérifications, 27 pour la variante, sans échec. Tour 4 (constat N9 : la spécification exclut de supprimer un compte), section 6 telle qu'elle est écrite maintenant, sur l'état final des scripts et de ce README : les deux comptes inactifs, second compte d'Alvin et Florian, sont bannis, aucun n'est supprimé ; le contrôle de la section 4 pour le socle nomme exactement ces deux comptes (« comptes inactifs (alvin.charge.test@capsul-france.com, florian.test@capsul-france.com) »), puis la version forcée passe et les nomme dans son avis ; après le rétablissement, seule différence avec l'avant-annulation : le bannissement de ces deux comptes (`auth.users`), `public.users` restant identique, actif et fonctions compris (27 vérifications, 28 pour la variante d'Eloïse, sans échec). Variante où Alvin décide de supprimer son second compte, inactif, sans fiche, sans fiche supprimée et absent de `comptes_cites.csv` : le contrôle ne nomme plus que Florian, banni, et les seules différences ensuite sont ce compte supprimé et le bannissement de Florian (26 vérifications, sans échec). Quand Alvin a fait supprimer le seul compte inactif, la version sans réglage passe, avec l'avis « effacés avec le socle, sans refus : les fonctions de 7 compte(s), 1 ligne(s) de private.fiches_supprimees », colonne `users.actif` et `private.fiches_supprimees` retirées, empreintes de la production, et la version forcée refuse ensuite (rejoué au tour 4). Tour 5 (constats de la contre-vérification suivante), sur l'état final des scripts et de ce README, bannir et lever un bannissement étant simulés par `auth.users.banned_until` (l'image locale n'a pas le service Auth ; `ban_duration: 'none'` le vide) : Jules, désactivé après la liste et les bannissements de la section 6, est nommé par le contrôle de la section 4 sans être banni ; banni, ajouté à la liste gardée, relevés refaits (il y est inactif), le contrôle nomme exactement les trois comptes bannis, et Jules est inactif après le rétablissement (avec la phrase du tour 4, liste et relevés non repris, il était actif après le rétablissement, sa désactivation perdue : constat reproduit). Florian, réactivé par un admin après son bannissement : le contrôle ne nomme plus que le second compte d'Alvin ; Florian retiré de la liste, son bannissement levé, relevés refaits, le contrôle nomme exactement ce compte, et Florian est actif et non banni après le rétablissement. Une inscrite en attente (Nina), bannie à la section 6 avec les deux comptes désactivés, est redésactivée par l'étape 1 du rétablissement, puis son bannissement est levé (section 9) : elle est identique à l'avant-annulation, et la requête d'activation de l'en-tête du socle l'active (« UPDATE 1 »), sans bannissement ; le second compte d'Alvin et Florian gardent le leur. Activés ensuite comme le dit l'en-tête du socle (forme simple pour le second compte d'Alvin, requête avec adresse confirmée pour Florian), bannissement levé en les activant : actifs et non bannis (sans cette consigne, chacun restait banni une fois activé : constat reproduit). Vérifications, sans échec : cycle nominal 29, variante d'Eloïse 28, décision d'Alvin 26, compte désactivé après la liste 27, compte réactivé 27, inscrite en attente 28. Le message de refus d'`annulation_socle` dit maintenant de forcer « quand ce refus nomme exactement les comptes bannis de la liste gardée » (il disait « ne nomme plus que des comptes bannis », ce qui était déjà le cas pour le compte réactivé, avant même que la liste et les relevés ne tiennent compte de sa réactivation) |
| (i) Même cycle avec les cas d'échec du réimport (constat N2) : avant l'export, un commentaire d'Eloïse mentionne Enzo ; après l'export, Enzo, cité par l'export (auteur d'un commentaire, intervenant, destinataire d'une notification, résumé du matin, mention), désactivé puis supprimé malgré la section 6 (cas d'échec voulu) ; la fiche rattachée, avec son opération, supprimée par sa chargée ; une ville retirée du catalogue par un admin | le contrôle les trouve tous, nomme chaque ligne par sa clé primaire (rattachement de la fiche, `client_villes.ville_id`, `operations.ville_id` et `operations.fiche_id` avec l'identifiant de l'opération, `operation_membres.user_id`, `activites.auteur_id` avec l'identifiant du commentaire, `notifications.destinataire_id`, `resumes_envoyes.user_id`, la mention d'Enzo dans la colonne `mentions` et dans le contenu du commentaire d'Eloïse) et n'importe rien. Avec les issues de la section 9 collées à l'endroit marqué, valeurs prises dans le message, l'import est complet (34 vérifications) : opération sans fiche ni ville du catalogue, Nancy retirée des villes recherchées, Alvin à la place d'Enzo comme intervenant, auteur du commentaire et compte mentionné, notification et résumé d'Enzo retirés, tout le reste identique. Variante où le commentaire d'Enzo est retiré au lieu d'être réattribué : import complet aussi, la tâche et le document liés à ce commentaire perdent seulement ce lien (34 vérifications). La contre-vérification avait constaté que le contrôle précédent ne nommait pas les lignes et ne voyait pas les mentions. Rejoué sur l'état final des scripts et de ce README : 44 vérifications, 43 pour la variante, sans échec. Tour 4, comptes inactifs bannis comme le dit maintenant la section 6 (le contrôle de la section 4 pour le socle nomme les deux comptes bannis, second compte d'Alvin et Florian) : 44 vérifications, 43 pour la variante, sans échec. Tour 5, sur l'état final des scripts et de ce README (bannissements levés comme le dit la section 9) : 44 vérifications, 43 pour la variante, sans échec |
| (j) Écriture validée pendant l'annulation (constat N3), 3 essais par cas, comparés à la version précédente des scripts | une notification insérée par `service_role`, validée 2 s plus tard, pendant `annulation_squelette` sans réglage : refus « public.notifications : 1 », la ligne reste (avant : l'annulation passait et la ligne disparaissait avec la table) ; une désactivation validée pendant `annulation_socle` : refus « comptes inactifs (alvin.charge.test@capsul-france.com) » (avant : l'annulation passait, la désactivation était perdue). Écriture de `service_role` validée après l'export (constat de la contre-vérification) : la version forcée la supprime toujours, seulement comptée dans son avis (« public.notifications : 3 ») ; le contrôle de la section 4, joué avant elle, répond « Nombres de lignes différents de l'export », et une fois l'export refait il répond « Mêmes nombres de lignes », la ligne figurant dans le nouvel export. Écriture validée pendant l'annulation, rejouée au tour 4 (scripts actuels et ceux de HEAD, 3 essais chacun) : mêmes refus dans les deux versions, la notification et la désactivation restant en place ; rejouée au tour 5 sur l'état final : mêmes refus, 12 sur 12 |
| Objets inattendus : vue, policy (sur une table du suivi, sur clients, sur projects), trigger, clé étrangère, index, statistique, contrainte, séquence, fonction, d'une migration plus récente ou posés à la main | 56 vérifications : refus en les nommant, rien ne change ; une policy d'origine remise à la main est recréée à l'identique ; `pg_trgm` est gardée si un index s'en sert. Dont le constat 1 de la revue, reproduit à l'identique (fonction `private.fil_fiche_modifiee()` et trigger `d_fil_fiche` sur `projects`, qui lit `new.client_id`) : refusé par chacune des trois premières annulations ; une fonction de `public` qui appelle `creer_client` ; un trigger sur `operations` ou sur `projects` dont la fonction est dans un autre schéma. L'angle mort annoncé (fonction d'un autre schéma sans trigger examiné) est vérifié : l'annulation passe, seule cette fonction échoue ensuite, et la requête de la section 8 la trouve. Une fonction écrite en SQL standard (`begin atomic`) dans un autre schéma est vue par les dépendances enregistrées. Constat N4 : index sur `users.actif` (condition), sur `users.fonctions` et sur `(not actif)`, statistique étendue, contrainte unique `(id, actif)` : refus « des objets se servent encore du socle (constraint users_actif_uniq on table users, index users_actifs_idx, index users_fonctions_idx, statistics object users_actif_stat) », et, l'index retiré, l'annulation passe avec les empreintes de la production ; séquence liée à `users.actif` : refusée comme relation inattendue ; index partiel, statistique, contrainte unique et séquence sur `projects.client_id` : refusés par `annulation_squelette`, chacun nommé (avant, tous disparaissaient sans refus ni avis). Contre-vérification (table héritière, autres objets sur une colonne supprimée), version forcée, comparée à la version précédente des scripts : table héritière de `projects` avec une ligne rattachée, colonne de type `projects` dans le schéma `extensions`, colonne d'un domaine sur `projects[]` : refus « des tables reprennent les colonnes de projects (...) », schéma inchangé (avant : l'annulation passait, `client_id` disparaissait de la table héritière et de la valeur stockée) ; table héritière de `users` dans un autre schéma, colonne de type `users` : refusées par `annulation_socle` de la même façon (avant : `actif` et `fonctions` perdus sans refus) ; fonction du schéma `extensions` qui prend le type de ligne de `clients` ou de `private.fiches_supprimees` : refusée en la nommant (avant : échec de PostgreSQL au moment de la suppression, rien de changé) ; publication avec une liste de colonnes sur `projects.client_id`, ou un filtre de lignes sur `users.actif` : refusée en la nommant, dans les deux versions. Recherche de la section 8 : elle rend trois fonctions du schéma `extensions` qui écrivent dans `private.journal_erreurs`, modifient `public.documents` ou appellent `private.normaliser`, que la liste de mots précédente ne trouvait pas ; l'annulation passe (angle mort annoncé), puis seul l'appel de la fonction échoue. Contre-vérification suivante (types plage), version forcée, comparée aux scripts du commit 7416f84 : colonne d'un type plage dont le sous-type est la ligne de `projects`, d'un multiplage, d'un tableau de ce type plage ou d'un domaine sur lui, avec une valeur rattachée, dans le schéma `extensions` : refus « des tables reprennent les colonnes de projects (colonne extensions.plages.r (type plage_fiches)) », valeur intacte (avant : l'annulation passait et `client_id` n'était plus lisible dans la valeur stockée) ; type plage et multiplage sur la ligne de `users` : refusés par `annulation_socle` de la même façon (avant : `actif` n'était plus lisible) ; colonne, fonction et domaine sur `clients[]`, type plage sur `clients`, colonne et fonction sur `private.fiches_supprimees[]` : refusés en les nommant (avant : « cannot drop desired object(s) because other objects depend on them » ou « cannot drop table private.fiches_supprimees because other objects depend on it », de PostgreSQL, rien de changé) ; colonne générée sur `projects.client_id` ou sur `users.actif` : refusée en la nommant, dans les deux versions. Une vue `select p from public.projects p` (ou sur `users`) passe et rend ensuite ses lignes sans la colonne, comme une fonction `returns setof public.projects` (angle mort annoncé, section 8) ; la vue matérialisée correspondante est refusée. Tour 4 (constat N8 de la contre-vérification suivante), comparé aux scripts de HEAD (commit cfa2a9c), version forcée sauf mention : colonne dont le type est la ligne de la vue `select p from public.projects p`, directement, en tableau, par un type composite, un domaine, un type plage ou multiplage, avec une valeur rattachée, dans le schéma `extensions` : refus « des tables reprennent les colonnes de projects (colonne extensions.t_vue.x (type v_fiches)) », valeur intacte (HEAD : l'annulation passait, puis « column "client_id" not found in data type projects » à la lecture de la valeur) ; de même sans réglage, tables du suivi vidées et rattachements retirés, fiches et photos en place (HEAD : passait, la valeur perdait `client_id`) ; mêmes formes sur la ligne de `users`, refusées par `annulation_socle`, avec ou sans réglage (HEAD : passait, `actif` n'était plus lisible). Colonne du type de ligne d'une table, d'une vue matérialisée ou d'une table étrangère qui reprend la ligne de `projects` ou de `users` : refusée dans les deux versions, la colonne de ce type étant maintenant nommée avec l'objet qu'elle reprend (HEAD ne nommait que cet objet). Une vue seule, ou une vue sur cette vue, dans le schéma `extensions`, passe toujours dans les deux versions, puis rend ses lignes sans la colonne ; créée dans `public`, la vue sur `users` est refusée par `annulation_socle` comme relation inattendue, et celle sur `projects` passe `annulation_squelette`. Une règle (`create rule`) sur `projects` qui lit `new.client_id`, sur `users` qui lit `new.actif`, ou sur `villes` qui appelle une fonction de droits ou `clients_similaires` : refusée et nommée « rule r_client on table projects » (HEAD : « table projects ») ; une vue ou une vue matérialisée sur la colonne garde son nom (« view v_client »). Garde-fous des tours précédents rejoués (types plage et multiplage, tableau de type plage, domaine sur type plage, tableaux des tables supprimées, colonnes générées, index) : mêmes refus dans les deux versions. Tour 5 (constat de la contre-vérification suivante), avis de la section 9 d'`annulation_socle` (extension gardée), version forcée, comparé aux scripts de HEAD : une vue du schéma `extensions` qui se sert d'`unaccent` est maintenant nommée « view v_sans_accent » (HEAD : « rule _RETURN on view v_sans_accent »), une vue matérialisée « materialized view mv_sans_accent » (HEAD : « rule _RETURN on materialized view mv_sans_accent ») ; une règle `create rule` qui appelle `unaccent` reste « rule r_accent on table t_r », et un index trigramme « index t_i_trgm », dans les deux versions ; l'extension est gardée dans chaque cas |
| Pas de faux refus (tour 4) | image locale avec les schémas de Supabase (auth, storage, realtime, extensions, vault, graphql, graphql_public, pgbouncer) et 18 extensions ajoutées, dont pgsodium et pg_graphql, après la migration de base et les quatre migrations : la récursion des deux scripts ne suit que `projects`, `_projects`, `users` et `_users`, ne refuse aucune colonne, et les quatre annulations passent sans réglage ; essais (c) et (e) rejoués sur les scripts actuels (446 tests, 0 échec ; 81 vérifications, les 12 échecs attendus du scénario 1) ; banc (438 tests, 0 échec) et répétition (81 vérifications, 0 échec) sur le dépôt. Rejoué au tour 5 sur l'état final des fichiers : mêmes résultats (image : récursion limitée aux mêmes quatre types, aucune colonne refusée, quatre annulations passées sans réglage ; 446 tests, 0 échec ; 81 vérifications, les 12 échecs attendus ; 438 tests, 0 échec ; 81 vérifications, 0 échec) ; garde-fous des tours 3 et 4 rejoués, version forcée et sans réglage, scripts actuels et ceux de HEAD : sorties identiques à celles du tour 4 |
| Bornes | un verrou tenu au-delà de 5 s sur `users`, `storage.objects` ou `projects` : « canceling statement due to lock timeout », rien ne change (6 vérifications) |
| Ordre des verrous | une page qui lit des fiches, des photos ou des fichiers puis `users` pendant `annulation_squelette` ou `annulation_socle` : les deux aboutissent (sessions `authenticator` au jeton de Quentin, 3 essais par table et par annulation, mêmes résultats avec les scripts du commit 7416f84, puis aux tours 4 et 5 avec les scripts actuels et ceux de HEAD, commit cfa2a9c). `annulation_squelette`, 3 essais par cas (session `postgres` en `service_role` qui lit une table, attend 1,2 s, lit la seconde ; annulation lancée 0,5 s après), comparée aux scripts des commits 7416f84 et 69c0a96 (celui-ci verrouillait `projects`, `villes` et `users` en premier) : un traitement qui lit `users` puis `notifications` ou `operations`, `villes` puis `client_villes` ou `operations`, ou `projects` puis `clients`, ne se retrouvait pas en interblocage avec 69c0a96, et s'y retrouve avec 7416f84 comme avec la version actuelle ; `projects` puis `operations` aboutit dans les trois versions (constat de la contre-vérification suivante : l'exception « autre que operations » ne vaut que pour `projects`) ; un traitement qui lit `clients` puis `users` se retrouvait en interblocage avec 69c0a96 et aboutit avec la version actuelle ; `operations` puis `users` ou `villes`, `clients` ou `notifications` puis `projects`, `clients` puis `villes` aboutissent avec la version actuelle ; un traitement qui lit `operations` puis `projects`, ou `clients` puis `operation_membres`, se retrouve en interblocage dans les trois versions ; `operation_membres` puis `clients` aboutit dans les trois ; une suppression de fiche rattachée sans opération aboutit dans les trois. Dans chaque interblocage, laquelle des deux transactions échoue dépend du moment, comme pour la suppression de ville (constat N6 de la contre-vérification suivante). Mesuré au tour 4 avec une sonde qui relève dans `pg_locks` le début de l'attente de chaque transaction (`waitstart`), 3 essais par cas, par délai et par version (scripts actuels, ceux de HEAD, commit cfa2a9c, et ceux du commit 69c0a96), sur les sept traitements en interblocage ci-dessus : avec 1,2 s entre ses deux tables, le traitement demande la seconde de 0,65 à 0,70 s après que l'annulation a commencé d'attendre, et c'est l'annulation qui échoue (« deadlock detected », au bout de 1,10 à 1,15 s), le traitement aboutissant, 21 fois sur 21 avec les scripts actuels comme avec ceux de HEAD ; avec 2,5 s, il la demande de 1,95 à 2,01 s après, et c'est le traitement qui échoue, l'annulation passant (en 3,13 à 3,19 s), 21 fois sur 21 dans les deux versions. Délais intermédiaires (`users` puis `notifications`, 3 essais par version) : à 1,4 s (écart de 0,86 à 0,89 s), l'annulation a échoué 6 fois sur 6 ; à 1,7 s (écart de 1,17 à 1,19 s), le traitement 6 fois sur 6, l'annulation passant en 2,3 s. D'où la règle : l'annulation échoue quand le traitement demande sa seconde table moins d'une seconde après qu'elle a commencé d'attendre, le traitement sinon. Avec 69c0a96, aux deux délais, `users` ou `villes` puis une table du suivi, et `projects` puis `clients`, restent sans interblocage (l'annulation attend la fin du traitement, puis passe : 15 essais sur 15 à chaque délai), et `operations` puis `projects`, `clients` puis `operation_membres` ou `clients` puis `users` suivent la même règle (l'annulation échoue à 1,2 s, le traitement à 2,5 s : 9 essais sur 9 à chaque délai). Avec les scripts actuels et ceux de HEAD, `clients` puis `users` aboutit aux deux délais, et `projects` puis `operations`, `operation_membres` puis `clients`, `operations` puis `users` et `clients` puis `projects` aboutissent (1,2 s, 3 essais sur 3 chacun). Une suppression de ville par un admin pendant que l'annulation attend `projects`, tenue par une autre requête : l'une des deux échoue, selon le moment (constat de la contre-vérification suivante). Une requête tient `projects` 2 s, l'annulation démarre 0,3 s après elle, un admin (jeton d'Alvin) supprime une ville sans fiche : lancée 0,4 ou 0,6 s après l'annulation (elle attend `projects` depuis 1,3 ou 1,1 s quand la requête la libère), c'est l'annulation qui échoue (« deadlock detected »), la suppression aboutissant ; lancée 0,9 ou 1,4 s après (attente de 0,8 ou 0,3 s), c'est la suppression qui échoue, l'annulation passant. 3 essais sur 3 à chaque délai, pour `annulation_squelette` et pour `annulation_socle`, mêmes résultats avec les scripts des commits 7416f84 et 69c0a96 à 0,6 et 1,4 s. Avec trois sessions enchaînées par des verrous consultatifs (essais précédents), c'était la suppression qui échouait. Sans cette troisième requête (suppression lancée 0,02, 0,05 ou 0,1 s après l'annulation, 3 essais chacun et par annulation), la suppression aboutit et l'annulation passe |
| Connexions et envois de photos en cours, 3 essais par cas et par annulation, scripts du commit 7416f84 et scripts actuels | mêmes comportements dans les deux versions. Une connexion qui met à jour `auth.users`, attend, puis écrit un jeton (session `supabase_auth_admin`, annulation lancée 0,5 s après le début) : aboutit avec `annulation_rpc_clients` et `annulation_squelette` ; avec `annulation_droits_clients` et `annulation_socle`, interblocage à chaque essai, et c'est l'attente entre les deux écritures qui décide laquelle échoue. Avec 1,5 s d'attente, l'une ou l'autre, dans chaque version : sur la dernière série, `annulation_droits_clients` a échoué deux fois sur trois avec les scripts actuels (la connexion la troisième fois) et trois fois sur trois avec ceux du commit 7416f84 ; `annulation_socle` quatre fois sur cinq essais valables avec les scripts actuels (la connexion la cinquième fois), une fois sur trois avec ceux du commit 7416f84 (la connexion les deux autres fois). Avec 2,5 s, la connexion a échoué à chaque essai, pour les deux annulations et dans chaque version. Un envoi de photo comme `uploadPhoto` (lecture du bucket et dépôt du fichier en rôle authenticated au jeton de Quentin, puis ligne `project_images`) : aboutit pendant les trois premières annulations ; pendant `annulation_socle`, c'est l'annulation qui a échoué, 3 fois sur 3 dans chaque version, l'envoi aboutissant ; commencé 0,3 s après l'annulation, il aboutit pendant chacune des quatre, l'annulation passant. Aucun fichier n'est resté sans sa ligne. Rejoué au tour 4, scripts actuels et ceux de HEAD (commit cfa2a9c), deux séries de 3 essais par cas et par annulation, mêmes comportements dans les deux versions. Connexion avec 1,5 s entre ses deux écritures : elle aboutit avec `annulation_rpc_clients` et `annulation_squelette` ; avec `annulation_droits_clients` et `annulation_socle`, l'une ou l'autre échoue, dans chaque version, et la répartition change d'une série à l'autre : `annulation_droits_clients`, scripts actuels, la connexion deux fois et l'annulation une fois, puis l'annulation trois fois ; scripts de HEAD, la connexion deux fois et l'annulation une fois, dans les deux séries ; `annulation_socle`, scripts actuels, l'annulation trois fois, puis la connexion deux fois et l'annulation une fois ; scripts de HEAD, l'annulation deux fois et la connexion une fois, puis l'annulation trois fois. Avec 2,5 s, la connexion a échoué à chaque essai des deux séries pendant `annulation_droits_clients` et `annulation_socle`, et aboutit pendant les deux autres. Envoi de photo : il aboutit pendant les trois premières annulations ; pendant `annulation_socle`, l'annulation a échoué 3 fois sur 3 dans chaque série et chaque version, l'envoi aboutissant ; aucun fichier n'est resté sans sa ligne. Pages : les deux aboutissent, 3 essais sur 3 par table, par annulation et par version, dans les deux séries. Rejoué au tour 5 sur l'état final des fichiers, scripts actuels et ceux de HEAD, deux séries de 3 essais par cas et par annulation, mêmes comportements dans les deux versions. Connexion avec 1,5 s entre ses deux écritures : elle aboutit pendant `annulation_rpc_clients` et `annulation_squelette` ; pendant `annulation_droits_clients`, l'annulation a échoué deux fois et la connexion une fois, dans chaque série et chaque version ; pendant `annulation_socle`, scripts actuels, l'annulation deux fois et la connexion une fois, puis l'annulation trois fois ; scripts de HEAD, l'annulation trois fois, puis deux fois et la connexion une fois. Avec 2,5 s, la connexion a échoué à chaque essai pendant ces deux annulations, et aboutit pendant les deux autres. Envoi de photo : il aboutit pendant les trois premières annulations ; pendant `annulation_socle`, l'annulation a échoué 3 fois sur 3 dans chaque série et chaque version, l'envoi aboutissant ; aucun fichier n'est resté sans sa ligne. Pages : les deux aboutissent, 3 essais sur 3 par table, par annulation, par version et par série |
| Voie de secours | le générateur de la section 5, extrait tel quel, pour `annulation_rpc_clients` puis `annulation_droits_clients` : chaque fichier enregistre sa ligne d'historique au md5 du fichier (table `supabase_migrations.schema_migrations` recréée sur le banc) ; rejoué, il refuse, n'ajoute aucune ligne et ne change rien ; la requête de la section 3, étape 3, rend les deux lignes (4 vérifications) |
| Renommage (constat N5) | copie du dépôt où les quatre migrations et les quatre annulations prennent des versions de production fictives (`20261208143000_v2_socle.sql` à `20261208143041_v2_rpc_clients.sql`) : les commandes des sections 3 (étape 4), 4, 5 et 10, extraites telles quelles, trouvent leurs fichiers ; banc complet (438 tests, 0 échec, bornes vérifiées sur les fichiers renommés), répétition (81 vérifications, 0 échec), bloc de la section 10 (94 empreintes identiques à la production) et cycle (i) (34 vérifications) passent, sans rien changer d'autre que les noms de fichiers |
| Durée | sans attente de verrou, de 108 à 167 ms par annulation de bout en bout, dont environ 100 ms de lancement de `psql` |

Non couvert par le banc : `apply_migration` lui-même (enregistrement, affichage des avis), le dashboard, l'API d'administration d'Auth (bannissement, suppression d'un compte), le service Auth lui-même (le délai réel entre les deux écritures d'une connexion, qui décide laquelle des deux transactions échoue en interblocage), le service Storage lui-même (le dépôt d'un fichier est simulé par son écriture dans `storage.objects`), la durée et la charge réelles en production, la liste complète des tables d'auth que supautils verrouille en production (plus longue que sur l'image locale).

## 11. Annulations ajoutées après le sprint 1 (5 décembre 2026)

| Script de ce dossier | Nom pour `apply_migration` | Ce qu'il annule | Place dans l'ordre |
|---|---|---|---|
| `*_v2_operations.sql` | `annulation_operations` | droits, règles, événements, vues et fusion des opérations (sprint 2) | la première de toutes, avant `annulation_rpc_clients` |
| `*_v2_reprise.sql` | `annulation_reprise` | le schéma `reprise` (reprise Notion) | indépendante : n'importe quand, avant ou après `annulation_operations` |

Toutes deux suivent les sections 2 à 5 (accord d'Alvin, sauvegarde, application d'abord, `apply_migration` puis copie dans `supabase/migrations/` sous la version donnée par la production) et le renommage par `git mv` quand leur migration prend sa version de production.

### `annulation_operations`

- **Ce qui est perdu** : aucune donnée. Opérations, intervenants, partenaires d'opération et événements du fil restent dans leurs tables, mais plus personne ne les lit ni ne les écrit par l'API (RLS sans policy, comme avant la migration) ; une fiche rattachée à un client redevient lisible par son seul propriétaire et les admins. Disparaissent : 11 policies, 11 triggers, les 9 fonctions de `private` qu'ils appellent, les vues `clients_liste` et `operations_tableau`, `public.fusionner_clients`. Aucun réglage de forçage.
- **Application d'abord** : `SUIVI_ACTIF` éteint et redéployé (les écrans du suivi lisent les vues et les opérations).
- **Garde-fous** : refus, sans rien changer, si elle est jouée une seconde fois ; si une policy d'une table du suivi ou de `projects` n'est ni de cette migration, ni du sprint 1, ni de la migration de base ; si un objet dépend de ce qu'elle supprime (vue, vue matérialisée, colonne, domaine ou fonction du type de ligne d'une des vues ou de son type tableau, fonction en SQL standard qui appelle `fusionner_clients`, policy...) ; si une fonction de `public` ou de `private`, ou un trigger des tables surveillées, n'est ni de la migration de base, ni du sprint 1, ni de cette migration. Ce qu'elle ne voit pas : une fonction d'un autre schéma qui citerait ces objets dans son corps, un appel extérieur.
- **Verrous** : ses `drop policy` déclenchent le verrouillage de supautils 3.4.0 (section 3, étape 2) ; elle verrouille un instant `projects`, `clients` et les tables des opérations. Heure creuse.
- **Messages des scripts du sprint 1** : écrits avant elle, ils ne la nomment pas. Joués trop tôt, `annulation_rpc_clients` refuse en nommant les objets des opérations (« objets inattendus ... fonction private.operations_avant() ... »), et les trois autres nomment les annulations du sprint 1 à faire d'abord : l'ordre reste garanti par la chaîne.

### `annulation_reprise`

- **Ce qui est perdu** : le schéma et ses trois tables. Les pages lues et les anomalies se refont par une nouvelle lecture de Notion ; les correspondances, non : ce sont les seules clés de reprise. Refus tant qu'une table du schéma a des lignes, forçable par `capsul.annulation_forcee` (section 4) après les avoir exportées. Les clients et opérations déjà importés restent dans leurs tables.
- **Garde-fous** : refus si le schéma n'existe pas, si un objet hors du schéma s'en sert, ou si le schéma contient un objet que la migration n'a pas créé.
- **Verrous** : seulement les tables du schéma `reprise` ; aucune policy.

### Essais sur le banc local, 5 décembre 2026

Script d'essai hors du dépôt, comme ceux de la section 10 ; mêmes conditions (`psql -1`, rôle `postgres`, bases dédiées supprimées ensuite). 566 vérifications, 0 échec.

| Essai | Résultat |
|---|---|
| Chaque annulation du sprint 1 jouée avant `annulation_operations` | 4 refus ; `annulation_rpc_clients` nomme `c_clients_apres`, `ecrire_evenement`, `fusionner_clients`, `operations_avant`, `operations_apres`... ; schéma inchangé |
| Objets inattendus créés juste avant l'annulation : vue (de `public` et d'un autre schéma) et vue matérialisée sur les vues, colonne du type de ligne de `clients_liste` et colonne tableau de `operations_tableau`, domaine, fonction qui rend des lignes de `clients_liste`, fonction en SQL standard qui appelle `fusionner_clients`, fonction plpgsql de `private` qui appelle `ecrire_evenement`, policies sur `activites`, `taches`, `projects` et `clients`, triggers sur `operations`, `taches` et `projects` | 16 refus qui nomment l'objet ; schéma inchangé |
| Migration de base, toutes les migrations, puis `annulation_operations` | passe ; empreintes identiques à celles de la même base sans `v2_operations` (454) |
| Jouée une seconde fois | refus « jamais appliquée, ou déjà annulée » ; schéma inchangé |
| Puis `annulation_reprise` et les quatre annulations du sprint 1 | toutes passent ; empreintes identiques à la production d'avant la v2 (94) |
| Avec des données (clients, une opération, deux intervenants, cinq événements du fil) | passe sans réglage ; aucune ligne perdue ; le référent ne lit plus l'opération par l'API (0 ligne) |
| Annulation, puis la migration appliquée de nouveau | passe ; les 11 fichiers de tests du banc ensuite : 530 tests, 0 échec |
| `essai_sur_existant.sh` avec `v2_operations` (données comme en production) | 81 vérifications, 0 échec |
| Branche de recette (Supabase, PostgreSQL 17.12), par `apply_migration` | passe sans faux refus ; plus aucun objet des opérations ; données intactes ; la migration réappliquée ensuite donne les mêmes empreintes que le banc (`docs/v2/sprint-2/README.md`, section 3) |

## 12. Annulation de la date de compromis prévue (5 décembre 2026)

| Script de ce dossier | Nom pour `apply_migration` | Ce qu'il annule | Place dans l'ordre |
|---|---|---|---|
| `*_v2_compromis_prevu.sql` | `annulation_compromis_prevu` | la colonne `operations.date_compromis_prevue` (vue Gantt, `docs/v2/vue-gantt/README.md`) | la première de toutes, avant `annulation_operations` |

Mêmes étapes que les autres (sections 2 à 5 : accord d'Alvin, sauvegarde, application d'abord, `apply_migration` puis copie dans `supabase/migrations/` sous la version donnée par la production), et même renommage par `git mv` quand la migration prend sa version de production.

- **Ce qui est perdu** : les dates de compromis prévues saisies. Refus tant qu'une opération en a une, forçable par `capsul.annulation_forcee` (section 4) après les avoir exportées (`select id, date_compromis_prevue from public.operations where date_compromis_prevue is not null`). Les lignes déjà écrites dans le fil gardent la clé `date_compromis_prevue` : l'écran affiche alors le nom de la colonne à la place de son libellé. Reviennent à l'état de `v2_operations` : la fonction `private.operations_apres` et la vue `operations_tableau` (recréée sans la colonne, mêmes droits).
- **Application d'abord** : une version de l'application qui ne lit plus la colonne (`SUIVI_ACTIF` éteint et redéployé, ou le code d'avant la vue Gantt).
- **Garde-fous** : refus, sans rien changer, si elle est jouée une seconde fois ; si `annulation_operations` est déjà passée (vue ou fonction absentes : l'ordre n'est pas respecté) ; si un objet dépend de la colonne en dehors de la vue (index, index partiel ou sur expression, statistique étendue, contrainte, autre vue) ou de la vue elle-même (vue qui la lit, colonne ou fonction de son type de ligne) ; si une colonne stocke une ligne entière d'`operations` (type de ligne, tableau ou domaine) ; si une opération a une date de compromis prévue (forçable). Ce qu'elle ne voit pas : une fonction qui citerait la colonne dans son corps, un appel extérieur.
- **Verrous** : `alter table` et `drop view` verrouillent un instant `operations` et la vue ; aucune policy, donc pas de verrouillage de supautils.
- **Ordre** : `annulation_operations` passe même avec la colonne en place (elle ne la connaît pas : la colonne reste). Jouée ensuite, `annulation_compromis_prevu` refuse en nommant l'ordre : la colonne se retire alors par une migration corrective. Depuis le sprint 3 (section 14), elle refuse aussi tant que `v2_fil_notifications` est appliquée : elle remettrait `private.operations_apres` sans la notification d'étape.

### Essais sur le banc local, 5 décembre 2026

Script d'essai hors du dépôt, mêmes conditions que la section 10 (`psql -1`, rôle `postgres`, bases dédiées supprimées ensuite). 22 vérifications, 0 échec.

| Essai | Résultat |
|---|---|
| Objets inattendus créés juste avant l'annulation : index sur la colonne, index partiel, index sur expression, statistique étendue, contrainte, vue sur la colonne, vue d'un autre schéma sur `operations_tableau`, colonne du type de ligne de la vue, colonne du type de ligne d'`operations`, colonne tableau, colonne d'un domaine sur `operations`, fonction qui rend des lignes de la vue | 12 refus qui nomment l'objet ; schéma inchangé |
| Une date de compromis prévue saisie | refus qui la compte |
| Version forcée | passe, avec l'avis qui compte la date supprimée ; empreintes identiques à la même base sans la migration (492) ; opérations et fil intacts |
| Jouée une seconde fois | refus « n'existe pas (migration jamais appliquée, ou déjà annulée) » |
| Migration réappliquée ensuite | passe ; empreintes identiques à la première application |
| `annulation_operations` d'abord, puis celle-ci | la première passe (la colonne reste), la seconde refuse en nommant l'ordre |

## 13. Annulation des valeurs importées de Notion (22 décembre 2026)

| Script de ce dossier | Nom pour `apply_migration` | Ce qu'il annule | Place dans l'ordre |
|---|---|---|---|
| `*_v2_reprise_valeurs.sql` | `annulation_reprise_valeurs` | la colonne `reprise.correspondances.valeurs` (fusion à trois de l'import, « la recette fait foi ») | indépendante ; avant `annulation_reprise`, qui emporte de toute façon tout le schéma |

Mêmes étapes que les autres (sections 2 à 5 : accord d'Alvin, sauvegarde, application d'abord, `apply_migration` puis copie dans `supabase/migrations/` sous la version donnée par la production), et même renommage par `git mv` quand la migration prend sa version de production.

- **Ce qui est perdu** : les valeurs que Notion donnait à chaque colonne au dernier import. L'empreinte reste ; l'import d'avant la fusion à trois s'en sert seule, mais laisse alors telle quelle toute ligne modifiée dans Studio, sans plus savoir quelles colonnes suivaient encore Notion. Refus tant qu'une correspondance a des valeurs, forçable par `capsul.annulation_forcee` (section 4) après les avoir exportées (`select base, page_id, rang, table_cible, valeurs from reprise.correspondances where valeurs is not null`).
- **Application d'abord** : aucun import en cours, et les scripts de reprise ramenés à une version qui n'écrit pas la colonne. L'application elle-même ne lit pas le schéma `reprise`.
- **Garde-fous** : refus, sans rien changer, si elle est jouée une seconde fois ou après `annulation_reprise` ; si un objet dépend de la colonne en dehors de sa contrainte de forme (index, index partiel ou sur expression, statistique étendue, vue) ; si une colonne stocke une ligne entière de `reprise.correspondances` (type de ligne ou tableau) ; si une correspondance a des valeurs (forçable). Ce qu'elle ne voit pas : une fonction qui citerait la colonne dans son corps, un appel extérieur.
- **Verrous** : `alter table` verrouille un instant `reprise.correspondances`, et seulement elle ; aucune policy.

### Essais sur le banc local, 22 décembre 2026

Script d'essai hors du dépôt, mêmes conditions que la section 10 (`psql -1`, rôle `postgres`, base dédiée supprimée ensuite). 17 vérifications, 0 échec.

| Essai | Résultat |
|---|---|
| Une correspondance avec des valeurs | refus qui la compte ; colonne intacte |
| Objets inattendus créés juste avant la version forcée : index sur la colonne, index partiel, index sur expression, statistique étendue, vue, colonne du type de ligne de la table, colonne tableau | 7 refus qui nomment l'objet |
| Version forcée | passe, avec l'avis qui compte les valeurs supprimées ; la colonne part, la correspondance reste |
| Jouée une seconde fois | refus « n'existe pas » |
| Migration réappliquée ensuite | passe ; colonnes et contraintes du schéma `reprise` identiques à la première application |
| `annulation_reprise` avec la colonne en place, puis celle-ci | la première passe, la seconde refuse en disant que le schéma est retiré |

## 14. Annulation du fil et des notifications (22 décembre 2026)

| Script de ce dossier | Nom pour `apply_migration` | Ce qu'il annule | Place dans l'ordre |
|---|---|---|---|
| `*_v2_fil_notifications.sql` | `annulation_fil_notifications` | commentaires, mentions, notifications, temps réel et réservation des mails rapides (sprint 3) | après `annulation_planification` (si `v2_planification` est appliquée), avant `annulation_compromis_prevu` |

Mêmes étapes que les autres (sections 2 à 5 : accord d'Alvin, sauvegarde, application d'abord, `apply_migration` puis copie dans `supabase/migrations/` sous la version donnée par la production), et même renommage par `git mv` quand la migration prend sa version de production.

- **Ce qui est perdu** : aucune donnée. Commentaires et notifications restent dans leurs tables : les commentaires restent lisibles avec le reste du fil mais ne se modifient plus, les notifications ne se lisent plus par l'API (RLS sans policy, comme avant la migration). Un avis compte ce qui reste. Disparaissent : 4 policies, 4 triggers (`a_client`, `b_activites_avant`, `c_activites_apres`, `b_notifications_avant`), `private.notifier`, `private.mentions_de`, `private.client_de_operation`, les fonctions des triggers, `reserver_notifications_email`, `marquer_notifications_email` et la publication en temps réel des deux tables. Reviennent à leur état d'avant : `private.operations_apres` (version de `v2_compromis_prevu`), `private.membres_apres` (version de `v2_operations`) et les droits de table d'`activites` pour `authenticated`. Aucun réglage de forçage.
- **Application d'abord** : `SUIVI_ACTIF` éteint et redéployé (sinon commenter échoue en 42501 et la cloche reste vide) ; plus aucune tâche planifiée `capsul-notifications` (`annulation_planification` d'abord).
- **Garde-fous** : refus, sans rien changer, si elle est jouée une seconde fois ; si `annulation_compromis_prevu` ou `annulation_operations` est déjà passée ; si `v2_planification` est encore appliquée ou si la tâche planifiée `capsul-notifications` existe encore ; si une fonction de `public` ou de `private`, autre que celles qu'elle remplace ou supprime, cite dans son corps une fonction qu'elle supprime (migration plus récente, sprint 4 par exemple) ; si un autre trigger appelle `private.client_de_operation` (tâches, documents ou mails des sprints 4 et 5). Ce qu'elle ne voit pas : une fonction d'un autre schéma qui citerait ces fonctions, un appel extérieur.
- **Verrous** : ses `drop policy` déclenchent le verrouillage de supautils 3.4.0 (section 3, étape 2) ; `drop trigger` et `alter publication` verrouillent un instant `activites` et `notifications`. Heure creuse.

### Essais sur le banc local, 22 décembre 2026

Script d'essai hors du dépôt, mêmes conditions que la section 10 (`psql -1`, rôle `postgres`, bases dédiées supprimées ensuite). 19 vérifications, 0 échec.

| Essai | Résultat |
|---|---|
| Jouée avec `v2_planification` encore appliquée | refus qui nomme `annulation_planification` ; celle-ci passe ensuite |
| `annulation_compromis_prevu` jouée avant celle-ci | refus qui nomme `annulation_fil_notifications` |
| Objets inattendus créés juste avant l'annulation : fonction de `private` qui appelle `private.notifier`, fonction de `public` qui lit `reserver_notifications_email`, trigger `a_client` sur `taches`, tâche planifiée `capsul-notifications` | 4 refus qui nomment l'objet ; schéma inchangé |
| Avec des données (un commentaire qui mentionne, deux notifications) | passe ; avis qui compte ce qui reste ; empreintes, publication comprise, identiques à la même base sans les deux migrations du sprint 3, extension pg_net mise à part (499) ; commentaire et notifications toujours en base |
| Jouée une seconde fois | refus « jamais appliquée, ou déjà annulée » |
| Migration réappliquée ensuite | passe ; empreintes identiques à la première application |
| Puis annulation de nouveau, et `annulation_compromis_prevu` | les deux passent ; la migration rejouée sans `v2_compromis_prevu` refuse (prérequis) |

## 15. Annulation des tâches planifiées (22 décembre 2026)

| Script de ce dossier | Nom pour `apply_migration` | Ce qu'il annule | Place dans l'ordre |
|---|---|---|---|
| `*_v2_planification.sql` | `annulation_planification` | les tâches `capsul-notifications`, `capsul-controle` et `capsul-menage`, l'appel des routes `/api/cron/*`, `etat_planification` (sprint 3) | avant `annulation_fil_notifications` ; après `annulation_rappels` si `v2_rappels` est appliquée, sinon la première de toutes |

Mêmes étapes que les autres (sections 2 à 5 : accord d'Alvin, sauvegarde, application d'abord, `apply_migration` puis copie dans `supabase/migrations/` sous la version donnée par la production), et même renommage par `git mv` quand la migration prend sa version de production.

- **Pour un simple arrêt**, inutile d'annuler : désactiver les tâches suffit (`select cron.alter_job(jobid, active := false) from cron.job where jobname like 'capsul-%';`), et les réactiver de la même façon (`active := true`).
- **Ce qui est perdu** : les trois tâches et leur historique dans `cron.job_run_details`, la liste des appels notés (`private.appels_planifies`). Restent : les incidents déjà notés (`private.journal_cron`), les secrets de Vault (à supprimer depuis le dashboard si besoin) et les extensions `pg_net` et `pg_cron`, laissées installées sans tâche : les désactiver depuis le dashboard (Database, Extensions) seulement si rien d'autre ne s'en sert (`pg_net` existait déjà sur la recette avant la migration). Aucun réglage de forçage.
- **Application d'abord** : rien d'obligatoire ; plus aucun mail rapide ne part, et le bandeau des admins perd sa source (`etat_planification` disparaît) : l'écran doit tolérer son absence, ou `SUIVI_ACTIF` est éteint.
- **Garde-fous** : refus, sans rien changer, si elle est jouée une seconde fois ; si une fonction de `public` ou de `private`, autre que celles qu'elle supprime, cite dans son corps une fonction ou la table qu'elle supprime (sprint 4 : `capsul-rappels`, `capsul-resume`) ; si une autre tâche planifiée appelle ces fonctions. Ce qu'elle ne voit pas : une fonction d'un autre schéma qui les citerait, un appel extérieur.
- **Verrous** : aucune policy ; `drop table` verrouille un instant `private.appels_planifies`, et seulement elle.
- **pg_cron** ne s'installe que dans la base désignée par `cron.database_name` (`postgres` en production et sur la recette). Sur le banc local, la migration omet l'extension et les tâches (avis), et cette annulation n'a pas de tâche à retirer.

### Essais, 22 décembre 2026

Script d'essai hors du dépôt : sur le banc (bases copiées, sans pg_cron), puis dans un conteneur jetable de la même image, dans sa base `postgres`, avec pg_cron et pg_net réels (appels vers un faux Studio local qui répond 401 ou 200, conteneur supprimé ensuite). 19 vérifications, 0 échec.

| Essai | Résultat |
|---|---|
| Banc : fonction de `private` qui appelle `private.appeler_route` | refus qui la nomme |
| Banc : annulation | passe ; empreintes identiques à la même base sans la migration, extension `pg_net` mise à part (512) ; seconde fois : refus ; migration réappliquée ensuite : passe |
| Base `postgres` : toutes les migrations | passent ; trois tâches actives aux horaires prévus (`*/5 * * * *`, `20 * * * *`, `15 2 * * *`) |
| Migration rejouée par erreur | refus (table déjà là), rien de changé, toujours trois tâches |
| Tâche en échec (`select 1/0` toutes les 5 secondes) | notée une seule fois dans `private.journal_cron`, sur une ligne |
| Droits de `postgres` sur `cron` | posés par la plateforme : lecture des tâches, nettoyage de leur historique |
| `annulation_fil_notifications` jouée avant celle-ci | refus qui nomme la tâche `capsul-notifications` |
| Annulation, puis `annulation_fil_notifications` | passent ; plus aucune tâche ; empreintes identiques à la même base sans les deux migrations, extensions mises à part (490) |
| Les deux migrations réappliquées ensuite (extensions déjà là) | passent ; les trois tâches reviennent |

Constaté pendant ces essais et corrigé dans la migration : sur Supabase, `create extension if not exists` relance le script d'installation de la plateforme même quand l'extension existe ; si la migration accordait en plus ses propres droits sur le schéma `cron` (ligne de la documentation de Supabase), ce script échouait au second passage (« dependent privileges exist »). La migration ne crée donc une extension que si elle manque, et n'accorde rien sur `cron`.


## 16. Annulation des tâches (23 décembre 2026)

| Script de ce dossier | Nom pour `apply_migration` | Ce qu'il annule | Place dans l'ordre |
|---|---|---|---|
| `*_v2_taches.sql` | `annulation_taches` | les 46 modèles, la création des tâches à chaque étape, leurs échéances, leurs droits et la préparation des dossiers déjà ouverts (sprint 4) | après `annulation_rappels` (si `v2_rappels` est appliquée), avant `annulation_fil_notifications` ; avant ou après `annulation_planification` |

Mêmes étapes que les autres (sections 2 à 5 : accord d'Alvin, sauvegarde, application d'abord, `apply_migration` puis copie dans `supabase/migrations/` sous la version donnée par la production), et même renommage par `git mv` quand la migration prend sa version de production.

- **Ce qui est perdu** : aucune donnée. Les tâches déjà créées restent dans leur table, dans l'état où elles sont ; elles ne se lisent plus et ne se modifient plus par l'API (RLS sans policy, comme avant la migration). Restent aussi les modèles dont une tâche se sert, ou qu'un admin a créés ou modifiés ; les autres sont retirés, puisque la migration les recrée à l'identique (sinon `annulation_squelette` les compterait comme des données et refuserait). Un avis compte ce qui reste. Disparaissent : 7 policies, 5 triggers, les fonctions des tâches, `modeles_etape`, `preparer_taches_etape`, la colonne `taches_a_preparer` de `operations_tableau` et la publication en temps réel de `taches`. Reviennent à leur état d'avant : `private.operations_apres` et `private.membres_apres` (versions de `v2_fil_notifications`), `private.clients_apres` (version de `v2_operations`), la vue `operations_tableau` (version de `v2_compromis_prevu`, mêmes droits) et les droits de table de `taches` pour `authenticated`. Aucun réglage de forçage.
- **Application d'abord** : `SUIVI_ACTIF` éteint et redéployé (sinon la liste des opérations échoue, colonne `taches_a_preparer` disparue, et cocher une tâche échoue en 42501).
- **Garde-fous** : refus, sans rien changer, si elle est jouée une seconde fois ; si `annulation_fil_notifications` ou `annulation_operations` est déjà passée ; si `v2_rappels` est encore appliquée ou si une tâche planifiée `capsul-rappels` ou `capsul-resume` existe encore ; si une fonction de `public` ou de `private`, autre que celles qu'elle remplace ou supprime, cite dans son corps une fonction qu'elle supprime ; si un autre trigger appelle `private.taches_avant` ou `private.taches_apres` ; si un objet dépend de la vue `operations_tableau`. Ce qu'elle ne voit pas : une fonction d'un autre schéma qui citerait ces fonctions, un appel extérieur.
- **Verrous** : ses `drop policy` déclenchent le verrouillage de supautils 3.4.0 (section 3, étape 2) ; `drop trigger`, `drop view` et `alter publication` verrouillent un instant `taches`, `modeles_taches` et la vue. Heure creuse.

### Essais sur le banc local, 24 décembre 2026

Script d'essai hors du dépôt, mêmes conditions que la section 10 (`psql -1`, rôle `postgres`, bases dédiées supprimées ensuite). 29 vérifications, 0 échec.

| Essai | Résultat |
|---|---|
| `annulation_fil_notifications` jouée avant celle-ci | refus qui nomme les fonctions des tâches |
| Objets inattendus créés juste avant l'annulation : fonction de `private` qui appelle `private.generer_taches`, fonction de `public` qui lit `taches_a_preparer`, trigger sur `modeles_taches`, vue qui lit `operations_tableau`, `private.generer_rappels()`, tâche planifiée `capsul-rappels` | 6 refus qui nomment l'objet ou l'annulation à faire d'abord ; schéma inchangé |
| Avec des données (3 tâches, un modèle changé et un ajouté par un admin) | passe ; avis qui compte ce qui reste ; empreintes, publication comprise, identiques à la même base sans la migration (524) ; les tâches et les 4 modèles gardés sont toujours là |
| L'application d'avant, juste après | une opération se crée, avance et change de référent, un client se crée, sans tâche |
| Jouée une seconde fois | refus « jamais appliquée, ou déjà annulée » |
| Migration réappliquée ensuite | passe ; empreintes identiques à la première application ; les 46 modèles reviennent, celui que l'admin avait changé garde sa valeur |
| Toutes les annulations de la v2, dans l'ordre, sur une base sans données (rappels, tâches, planification, fil, compromis prévu, opérations, RPC, droits, squelette, socle) | les dix passent sans réglage |

## 17. Annulation des rappels et du mail du matin (24 décembre 2026)

| Script de ce dossier | Nom pour `apply_migration` | Ce qu'il annule | Place dans l'ordre |
|---|---|---|---|
| `*_v2_rappels.sql` | `annulation_rappels` | les rappels de chaque heure (tâches du jour, prêt, acte, travaux, livraison), le mail du matin, les tâches planifiées `capsul-rappels` et `capsul-resume` (sprint 4) | après `annulation_regles_echeances` (si `v2_regles_echeances` est appliquée), avant `annulation_planification` et `annulation_taches` |

Mêmes étapes que les autres (sections 2 à 5 : accord d'Alvin, sauvegarde, application d'abord, `apply_migration` puis copie dans `supabase/migrations/` sous la version donnée par la production), et même renommage par `git mv` quand la migration prend sa version de production.

- **Pour un simple arrêt**, inutile d'annuler : désactiver les deux tâches suffit (`select cron.alter_job(jobid, active := false) from cron.job where jobname in ('capsul-rappels', 'capsul-resume');`), et les réactiver de la même façon (`active := true`). Le bandeau rouge des admins le signale tant qu'elles sont arrêtées.
- **Ce qui est perdu** : les deux tâches et leur historique dans `cron.job_run_details`, et les jours où quelqu'un n'avait rien à lire. Restent les rappels déjà créés (`notifications`) et les jours où un mail est parti (`private.resumes_envoyes`). `etat_planification` reprend sa version de `v2_planification`, qui surveille les trois premières tâches. Aucun réglage de forçage.
- **Application d'abord** : rien d'obligatoire ; la page Notifications tolère l'absence de `mon_resume` et de `pannes_du_matin`, et la route `/api/cron/resume` n'est plus appelée.
- **Garde-fous** : refus, sans rien changer, si elle est jouée une seconde fois ; si `annulation_planification` est déjà passée ; si une fonction de `public` ou de `private`, autre que celles de la migration, cite dans son corps une fonction qu'elle supprime ; si une autre tâche planifiée appelle ces fonctions ; si un objet dépend de la colonne `resumes_envoyes.vide`, ou si une colonne stocke une ligne entière de cette table. Ce qu'elle ne voit pas : une fonction d'un autre schéma qui les citerait, un appel extérieur.
- **Verrous** : aucune policy ; `alter table` verrouille un instant `private.resumes_envoyes`, et seulement elle.

### Essais, 24 décembre 2026

Script d'essai hors du dépôt : sur le banc (bases copiées, sans pg_cron), puis dans un conteneur jetable de la même image, dans sa base `postgres`, avec pg_cron réel. 21 vérifications, 0 échec.

| Essai | Résultat |
|---|---|
| `annulation_planification`, puis `annulation_taches`, jouées avant celle-ci | deux refus, qui nomment `private.cron_resume` et `annulation_rappels` |
| Objets inattendus : fonction de `private` qui appelle `private.rappeler`, fonction de `public` qui lit `mon_resume`, vue sur `resumes_envoyes.vide`, colonne du type de ligne de la table, autre tâche planifiée qui appelle `generer_rappels` | 5 refus ; schéma inchangé |
| Annulation, avec un mail parti et un jour sans rien à lire | passe ; le premier reste, le second est retiré ; empreintes identiques à la même base sans la migration ; seconde fois : refus ; migration réappliquée ensuite : passe, empreintes identiques à la première application |
| Base `postgres` : toutes les migrations | passent ; cinq tâches actives aux horaires prévus ; `capsul-rappels` et `capsul-resume`, passées à 3 secondes pour l'essai, s'exécutent sans erreur |
| Annulation, puis `annulation_planification`, puis `annulation_taches` | passent ; seules les tâches de la migration annulée disparaissent à chaque fois |

## 18. Annulation des règles d'échéances (24 décembre 2026)

| Script de ce dossier | Nom pour `apply_migration` | Ce qu'il annule | Place dans l'ordre |
|---|---|---|---|
| `*_v2_regles_echeances.sql` | `annulation_regles_echeances` | les échéances calculées hors week-end et le rappel du compromis prévu à 7 jours (sprint 4) | la première de toutes, avant `annulation_rappels` et `annulation_taches` |

Mêmes étapes que les autres (sections 2 à 5), même renommage par `git mv`.

- **Ce qui est perdu** : rien. Les échéances déjà décalées gardent leur date. `private.taches_avant`, `modeles_etape`, `preparer_taches_etape` (versions de `v2_taches`) et `private.jalons_a_rappeler` (version de `v2_rappels`) reviennent à leur état d'avant.
- **Application d'abord** : rien à changer.
- **Garde-fous** : refus, sans rien changer, si elle est jouée une seconde fois, si `annulation_rappels` ou `annulation_taches` est déjà passée, ou si une autre fonction de `public` ou de `private` cite `private.jour_ouvre`. `annulation_rappels` refuse de passer avant elle.
- **Verrous** : aucune policy, aucune table modifiée.

Essais sur le banc local : refus d'`annulation_rappels` jouée avant, refus sur une fonction inattendue (schéma inchangé), annulation (empreintes identiques à la même base sans la migration), refus la seconde fois, réapplication (empreintes identiques), puis les trois annulations du sprint 4 dans l'ordre. 0 échec.

## 19. Annulation de l'origine LinkedIn (25 décembre 2026)

Migration sur la recette depuis le 25 décembre 2026 (version `20261225172355`), pas en production.

| Script de ce dossier | Nom pour `apply_migration` | Ce qu'il annule | Place dans l'ordre |
|---|---|---|---|
| `*_v2_origine_linkedin.sql` | `annulation_origine_linkedin` | « LinkedIn » parmi les origines d'un client | indépendante ; avant `annulation_squelette` |

- **Ce qui est perdu** : rien. **Application d'abord** : l'écran ne doit plus proposer LinkedIn.
- **Garde-fous** : refus, sans rien changer, si elle est jouée une seconde fois ou tant qu'un client a cette origine.

## 20. Annulation des documents (28 décembre 2026)

| Script de ce dossier | Nom pour `apply_migration` | Ce qu'il annule | Place dans l'ordre |
|---|---|---|---|
| `*_v2_documents.sql` | `annulation_documents` | le dépôt et la lecture des documents, leur corbeille, leurs lignes dans le fil et leur effacement de nuit (sprint 5) | avant `annulation_fil_notifications` ; avant ou après `annulation_planification` |

Mêmes étapes que les autres (sections 2 à 5), même renommage par `git mv`.

- **Ce qui est perdu** : aucune donnée. Les lignes et les fichiers restent, mais ne se lisent plus par l'application (RLS sans policy, bucket privé sans policy). Le bucket `documents` reste en place : la plateforme interdit de le supprimer en SQL, et la migration réappliquée le retrouve. Dans le fil, « document rétabli » devient « document ajouté », avec `retabli = true` dans ses données. Un document de plus de 25 Mo reste ; la contrainte d'avant revient sans le contrôler (`not valid`). Se nommer soi-même référent chez le client d'un collègue redevient possible (`private.operations_avant` dans sa version de `v2_operations`) : sans documents, cela n'ouvre rien de confidentiel.
- **Application d'abord** : une version sans documents (`SUIVI_ACTIF` éteint), sinon la carte Documents dit qu'elle ne se charge pas et tout dépôt échoue (42501).
- **Garde-fous** : refus, sans rien changer, si elle est jouée une seconde fois ; si des documents sont à la corbeille (ils redeviendraient des documents comme les autres : les reprendre ou les effacer d'abord) ; si une autre fonction de `public` ou de `private`, un trigger d'une autre table, un index, une vue, une contrainte ou une statistique se sert de ce qu'elle retire ; si une colonne stocke une ligne entière de `documents`. Ce qu'elle ne voit pas : une fonction d'un autre schéma, une policy ajoutée à la main sur `storage.objects`.
- **Verrous** : les `drop policy` verrouillent aussi auth, storage et realtime (supautils 3.4.0) ; `documents` et `activites` un instant. Heure creuse.

Essais sur le banc local, le 28 décembre 2026 : refus dans le mauvais ordre et sur 7 objets ou données inattendus (schéma inchangé) ; annulation avec un document de 40 Mo (gardé, ligne du fil convertie) ; empreintes identiques à la même base sans la migration, au bucket près ; refus la seconde fois ; réapplication à l'identique ; les onze annulations dans l'ordre, puis de nouveau avec celle de la planification jouée avant. 0 échec. Rejouée le même jour après les corrections de la relecture indépendante (`private.operations_avant` rendue à sa version d'avant) : même schéma que la base sans la migration, refus la seconde fois, réapplication.

## 21. Annulation des mails aux clients (30 décembre 2026)

| Script de ce dossier | Nom pour `apply_migration` | Ce qu'il annule | Place dans l'ordre |
|---|---|---|---|
| `*_v2_mails.sql` | `annulation_mails` | l'envoi et la lecture des mails, les modèles et la signature de chacun, les fiches envoyées rattachées à leur mail (sprint 5, étape 3) | la première, avant `annulation_documents` et `annulation_rappels` |

Mêmes étapes que les autres (sections 2 à 5), même renommage par `git mv`.

- **D'abord, plus simple** : pour seulement arrêter les envois, retirer la variable `MAILS_OUTLOOK` de Vercel et redéployer. Les boutons rouvrent Outlook, rien ne change dans la base.
- **Ce qui est perdu** : les noms des pièces gardés avec les mails, leurs références chez Microsoft, et le lien entre un document et le mail ou la fiche d'analyse dont il vient. Les mails restent dans la table `emails`, de nouveau fermée. Les fiches envoyées restent des documents comme les autres et le fil garde ses lignes « Mail envoyé ».
- **Application d'abord** : `MAILS_OUTLOOK` retirée et l'application redéployée. L'écran tolère l'absence des tables et des colonnes.
- **Garde-fous** : refus, sans rien changer, si elle est jouée une seconde fois ; si l'équipe a des modèles ou des signatures (tables retirées : les exporter, puis les vider) ; si des mails simulés existent (ils passeraient pour de vrais envois : les effacer, avec leurs événements du fil) ; s'il reste un mail sans réponse de Microsoft (ses fiches, peut-être reçues par le client, seraient effacées la nuit suivante : son auteur dit d'abord s'il est parti) ; si un objet inattendu se sert de ce qu'elle retire, ou si une colonne stocke une ligne entière de ces tables. `annulation_documents` et `annulation_rappels` refusent de passer avant elle.
- **Verrous** : les policies retirées et recréées verrouillent aussi auth, storage et realtime (supautils 3.4.0) ; `documents`, `emails` et `projects` un instant. Heure creuse.

Modèles et signatures, à garder avant de les vider (`psql`, comme à la section 2) :

```sql
\copy public.modeles_mails to 'modeles_mails.csv' with (format csv, header)
\copy public.signatures_mails to 'signatures_mails.csv' with (format csv, header)
delete from public.modeles_mails; delete from public.signatures_mails;
```

Mails simulés (recette seulement), avec leurs lignes du fil et leurs fiches, dont le ménage efface les fichiers la nuit suivante :

```sql
begin;
set local capsul.reprise = 'on';   -- sans elle, chaque fiche laisserait « document supprimé » dans le fil
delete from public.activites a using public.emails e
 where e.simule and (a.donnees->>'email_id' = e.id::text
                     or a.donnees->>'document_id' in (select d.id::text from public.documents d where d.email_id = e.id));
update public.documents d set email_id = null, supprime_le = now() - interval '31 days' from public.emails e where d.email_id = e.id and e.simule;
delete from public.emails where simule;
commit;
```

Avant la bascule, rien à effacer : la copie laisse déjà de côté les mails simulés, leurs lignes du fil et leurs fiches.

Mail sans réponse dont l'auteur n'est plus là : `select public.noter_envoi_mail('<identifiant>', 'echec', 'non_parti', false, null);`.

Essais sur le banc local, le 30 décembre 2026 : refus des quatre annulations jouées avant elle, refus sur 8 objets inattendus, sur des modèles et des signatures, sur un mail simulé, sur un mail sans réponse (schéma inchangé à chaque fois) ; annulation avec un mail parti et sa fiche (gardés) ; schéma identique, à la ligne près, à la même base sans la migration ; refus la seconde fois ; réapplication à l'identique ; les douze annulations dans l'ordre. 0 échec.

## 22. Annulation des alertes complètes (31 décembre 2026)

| Script de ce dossier | Nom pour `apply_migration` | Ce qu'il annule | Place dans l'ordre |
|---|---|---|---|
| `*_v2_alertes.sql` | `annulation_alertes` | « Marquer comme non lue », et la liste des tâches dans leurs notifications | avant `annulation_rappels`, `annulation_taches` et `annulation_fil_notifications` ; sans lien avec les autres |

Mêmes étapes que les autres (sections 2 à 5), même renommage par `git mv`.

- **Ce qui est perdu** : rien. Les notifications déjà écrites gardent la liste de leurs tâches ; les suivantes n'en donnent que le nombre. Une notification remise en non lue le reste jusqu'à ce qu'on l'ouvre. L'application n'a rien à changer d'abord.
- **Garde-fous** : refus, sans rien changer, si elle est jouée une seconde fois, si l'une des trois annulations citées est déjà passée, ou si une autre fonction de `public` ou de `private` se sert du lot de tâches (`capsul.taches_lot`). `annulation_rappels` refuse de passer avant elle.
- **Verrous** : aucun sur une table ; quatre fonctions remplacées.

Essais sur le banc local, le 31 décembre 2026 : refus d'`annulation_rappels` jouée avant elle, refus sur une fonction inattendue (schéma inchangé) ; schéma identique, à la ligne près, à la même base sans la migration ; refus la seconde fois ; réapplication à l'identique ; les onze annulations dans l'ordre. 0 échec.
