-- Annulation de la migration v2_squelette (sprint 1 de la v2 : tables du suivi). À appliquer par apply_migration
-- sous le nom annulation_squelette, après annulation_droits_clients. Ce fichier porte la version de la migration
-- qu'il annule ; il la suit quand elle prend sa version de production (git mv, voir le README de ce dossier).
--
-- Quand s'en servir : il faut annuler le socle, et cette annulation est alors la troisième des quatre ; ou bien
-- les tables du suivi elles-mêmes posent un problème (projects.client_id, par exemple) et aucune migration
-- corrective ne peut passer à temps.
--
-- Prérequis :
--   - annulation_droits_clients appliquée : le script refuse tant qu'une fonction de droits existe, ou qu'une
--     policy ou un trigger existe sur l'une de ces tables ;
--   - aucun objet d'une migration plus récente, ni posé à la main : le script le vérifie et refuse en les nommant
--     (voir les garde-fous) ;
--   - aucune version de l'application en service qui lise ces tables ou projects.client_id (drapeau SUIVI_ACTIF
--     éteint) ; le code actuel des fiches écrit des listes de colonnes explicites et ne lit pas client_id ;
--   - tables vides, sinon voir les garde-fous.
--
-- Ce qui est perdu : les 13 tables du suivi et leur contenu (partenaires, clients, contacts, client_villes,
-- operations, operation_membres, operation_partenaires, modeles_taches, activites, taches, documents,
-- notifications, emails), la colonne projects.client_id (le rattachement des fiches à un client ; les fiches
-- restent), les journaux internes private.journal_erreurs, private.journal_cron et private.resumes_envoyes, et la
-- fonction private.rang_etape().
--
-- Garde-fous :
--   - refus, sans rien changer, si l'une de ces tables contient une ligne ou si une fiche est rattachée à un
--     client ; le message donne le nombre de lignes par table. Le compte se fait une fois ces tables, projects,
--     villes et users verrouillées (section 2 du script) : aucune écriture ne peut plus se glisser entre le
--     compte et la suppression. Exporter d'abord ce qui doit être gardé : les tables du suivi, les rattachements
--     des fiches (projects.client_id, sans lesquels les opérations rattachées à une fiche ne se réimportent pas)
--     et la liste des comptes qu'elles citent, commandes du README, section 2, étape 5. Puis, pour supprimer ces
--     données avec les tables, ajouter juste après les deux lignes de bornes la ligne
--       set local capsul.annulation_forcee = 'on';
--     et appliquer ce texte-là (il est alors celui que l'historique enregistre et que l'on copie dans
--     supabase/migrations/). La version forcée supprime ce qu'elle trouve : une écriture validée après l'export
--     disparaît avec les tables, seulement comptée dans son avis. Juste avant de la jouer, appliquer de nouveau
--     ce texte-ci, sans réglage : son refus donne les nombres de lignes, à comparer à ceux de l'export
--     (lignes_exportees.txt, README, section 4) ;
--   - refus, jamais forçable, si l'annulation est jouée une seconde fois, sur une base où la migration n'est pas
--     appliquée, avant annulation_droits_clients, ou en présence d'un objet inattendu :
--       - une policy ou un trigger sur l'une de ces tables ;
--       - un objet que PostgreSQL enregistre comme dépendant de ces tables, de leur type de ligne ou de son type
--         tableau, de projects.client_id ou de rang_etape (vue, clé étrangère d'une autre table, policy d'une
--         autre table, table héritière, colonne ou fonction qui prend leur type de ligne, ou un tableau de ce
--         type...) ;
--       - un objet posé sur projects.client_id, que la suppression de la colonne emporterait sans rien dire :
--         index (colonne, expression ou condition), statistique étendue, contrainte, séquence liée à la colonne.
--         Seuls ceux de la migration sont attendus : projects_client_id_fkey, projects_id_client_uniq et
--         projects_client_id_idx ;
--       - une table qui hérite de projects, ou une colonne d'une autre table dont le type est la ligne de projects
--         (directement, en tableau, par un domaine, par un type plage ou multiplage, ou par un type composite qui
--         la contient : type créé par create type, ou type de ligne d'une vue, d'une table, d'une vue matérialisée
--         ou d'une table étrangère, et toute combinaison de ces formes) : la suppression de la colonne leur
--         retirerait aussi client_id et ses valeurs, sans refus et sans dépendance enregistrée sur la colonne. Une
--         vue matérialisée qui reprend la ligne de projects est refusée de même ;
--       - une fonction de public ou de private, ou un trigger de projects, project_images, villes ou users, qui
--         n'est ni de la migration de base, ni du socle, ni de cette migration. Une fonction de trigger qui lit
--         new.client_id ou écrit dans une table du suivi ne crée aucune dépendance enregistrée : seule cette liste
--         la voit (sans elle, tout enregistrement de fiche échouerait après l'annulation).
--     Ce qu'il ne voit pas : une fonction d'un autre schéma (schéma extensions, hook d'Auth) qui citerait ces
--     tables ou projects.client_id dans son corps, sauf si elle sert à un trigger de projects, project_images,
--     villes ou users (la requête de la section 8 du README les cherche dans le texte des fonctions) ; les objets
--     qui appartiennent à l'une des 16 tables (ses index, ses contraintes, ses statistiques), qui disparaissent
--     avec elle comme son contenu ; une vue (non matérialisée) qui reprend la ligne entière de projects
--     (select p from public.projects p) : elle ne stocke rien et passe, puis rend ses lignes sans client_id
--     (seule une colonne de son type de ligne, qui stocke des lignes entières, est refusée, voir ci-dessus).
--
-- Application (détails dans supabase/retour_arriere/README.md) : apply_migration, nom annulation_squelette, texte
-- de ce fichier à l'identique ; il s'exécute en rôle postgres, dans une seule transaction. Puis copier le texte
-- appliqué dans supabase/migrations/ sous la version que la production lui a donnée
-- (<version>_annulation_squelette.sql).
--
-- Verrous : bornes en tête, comme les migrations, 5 s pour chaque attente d'un verrou (lock_timeout), 6 s pour
-- toute la transaction (transaction_timeout) ; au-delà, l'annulation s'arrête sans rien changer : la relancer.
-- Après les garde-fous, elle verrouille en mode exclusif les 16 tables du suivi, projects, villes et users
-- jusqu'à la fin (pages et enregistrements attendent quelques instants), puis compte les données, puis supprime :
-- une écriture validée pendant l'annulation sans réglage est comptée et la fait refuser. Ordre (section 2 du
-- script) : les tables du suivi d'abord, sauf operations, puis projects, operations, villes et users. Une
-- transaction qui tient l'une de ces tables et demande ensuite une table que l'annulation verrouille avant elle
-- se retrouve en interblocage avec l'annulation, et aucun ordre ne protège les deux sens. PostgreSQL annule alors
-- l'une des deux transactions, qui n'a rien changé et passe quand on recommence (l'annulation se relance à
-- l'identique). Constaté sur le banc local :
--   - aboutissent : une page qui lit ses fiches puis users, une suppression de fiche rattachée à un client, un
--     traitement qui lit une table du suivi puis users ou villes, une table du suivi autre que operations puis
--     projects, ou projects puis operations ;
--   - font échouer l'une ou l'autre : un traitement qui lit users ou villes puis n'importe quelle table du suivi,
--     ou projects puis une table du suivi autre que operations (interblocage qui n'arrivait pas avec la version
--     précédente de ce script, qui verrouillait projects, villes et users en premier) ; un traitement qui lit
--     operations puis projects, ou clients puis operation_membres, et une suppression de ville par un admin
--     pendant que l'annulation attend projects, tenue par une autre requête (interblocages qui arrivaient aussi
--     avec la version précédente ; sans cette troisième requête, la suppression de ville n'échoue pas). L'une des
--     deux transactions échoue une fois : le traitement ou la suppression, à refaire, ou l'annulation, à relancer
--     à l'identique. Laquelle dépend du moment : PostgreSQL annule la première qui constate l'interblocage, une
--     seconde après le début de sa propre attente (deadlock_timeout). Sur le banc local, l'annulation a échoué
--     quand le traitement demandait sa seconde table moins d'une seconde après qu'elle avait commencé d'attendre,
--     et le traitement sinon ; l'annulation, quand la suppression attendait déjà depuis plus d'une seconde au
--     moment où projects s'est libérée, et la suppression sinon.
-- Au sprint 1, aucun traitement ne lit ces tables et les écrans du suivi sont éteints (SUIVI_ACTIF). Elle ne
-- touche à aucune policy : contrairement aux annulations des droits et du socle, elle ne verrouille pas les tables
-- d'auth et de storage, et une connexion en cours ne se retrouve pas en interblocage avec elle (constaté sur le
-- banc local). Jouer en heure creuse.

set local lock_timeout = '5s';
set local transaction_timeout = '6s';

-- 1. Garde-fous ----------------------------------------------------------------------------------------------

do $$
declare
  -- Tables de la migration, dans l'ordre de suppression.
  v_tables constant text[] := array['public.emails', 'public.notifications', 'public.documents', 'public.taches',
    'public.activites', 'public.modeles_taches', 'public.operation_partenaires', 'public.operation_membres',
    'public.operations', 'public.client_villes', 'public.contacts', 'public.clients', 'public.partenaires',
    'private.journal_erreurs', 'private.journal_cron', 'private.resumes_envoyes'];
  v_droits constant text[] := array['private.est_intervenant_client(uuid)', 'private.peut_voir_client(uuid)',
    'private.peut_modifier_client(uuid)', 'private.peut_voir_confidentiel(uuid)', 'private.peut_modifier_operation(uuid)',
    'private.figer_reprise()', 'private.clients_avant()', 'private.dater()'];
  -- Fonctions de public et private connues : migration de base, socle, squelette.
  v_fonctions_connues constant text[] := array[
    'private.is_admin()', 'private.villes_avant_ecriture()', 'private.villes_propager_nom()',
    'public.handle_new_user()', 'public.update_updated_at()',
    'private.est_membre_actif()', 'private.compte_actif(uuid)', 'private.aujourdhui()', 'private.en_reprise()',
    'private.normaliser(text)', 'private.horodater()', 'private.fiche_existe(text)', 'private.adresse_autorisee(text)',
    'private.adresse_auth_modifiee()', 'private.dernier_proprietaire(text)', 'private.noter_fiche_supprimee()',
    'private.projects_avant()',
    'private.rang_etape(text)'];
  -- Triggers connus des tables de l'application (table:nom) : migration de base, socle.
  v_triggers_connus constant text[] := array['public.projects:trg_projects_updated_at',
    'public.villes:villes_avant_ecriture', 'public.villes:villes_propager_nom', 'public.projects:b_projects_avant',
    'public.projects:c_fiche_supprimee'];
  v_oids oid[];
  v_types oid[];
  v_client_id smallint;
  v_rang_etape constant oid := pg_catalog.to_regprocedure('private.rang_etape(text)');
  v_avant text;
  v_gardes text;
  v_dependants text;
  v_lies text;
  v_inattendus text;
begin
  select coalesce(pg_catalog.array_agg(pg_catalog.to_regclass(t)::oid order by o)
                    filter (where pg_catalog.to_regclass(t) is not null), '{}')
    into v_oids
    from pg_catalog.unnest(v_tables) with ordinality as x(t, o);
  -- Types de ligne de ces tables et leurs types tableau (une colonne ou une fonction qui prend l'un d'eux en
  -- dépend ; sans ce garde-fou, PostgreSQL refuserait la suppression, mais sans nommer l'objet).
  select coalesce(pg_catalog.array_agg(x.t), '{}')
    into v_types
    from pg_catalog.pg_class c
    join pg_catalog.pg_type t on t.oid = c.reltype
    cross join lateral (values (c.reltype), (t.typarray)) as x(t)
   where c.oid = any (v_oids) and x.t <> 0;
  select a.attnum into v_client_id
    from pg_catalog.pg_attribute a
   where a.attrelid = 'public.projects'::pg_catalog.regclass and a.attname = 'client_id' and not a.attisdropped;

  if pg_catalog.cardinality(v_oids) = 0 and v_client_id is null and v_rang_etape is null then
    raise exception 'annulation_squelette refusée : aucune table ni colonne de la migration v2_squelette n''existe (jamais appliquée, ou déjà annulée). Rien n''a été changé.';
  end if;

  -- Migrations suivantes encore en place, à annuler d'abord, dans l'ordre.
  select pg_catalog.string_agg(m.nom, ', ' order by m.rang)
    into v_avant
    from (values
      (1, 'annulation_rpc_clients',
       pg_catalog.to_regprocedure('public.creer_client(jsonb, jsonb, uuid[])') is not null
       or pg_catalog.to_regprocedure('public.clients_similaires(text, text[], text[])') is not null),
      (2, 'annulation_droits_clients',
       exists (select 1 from pg_catalog.unnest(v_droits) as f where pg_catalog.to_regprocedure(f) is not null)
       or pg_catalog.has_schema_privilege('service_role', 'private', 'USAGE'))
    ) as m(rang, nom, en_place)
   where m.en_place;
  if v_avant is not null then
    raise exception 'annulation_squelette refusée : des migrations suivantes sont encore en place. Appliquer d''abord, dans cet ordre : %. Rien n''a été changé.', v_avant;
  end if;

  -- Policies et triggers posés sur ces tables par une migration plus récente.
  select pg_catalog.string_agg(x.objet, ', ' order by x.objet)
    into v_gardes
    from (select pg_catalog.format('policy %s sur %s.%s', p.polname, n.nspname, c.relname) as objet
            from pg_catalog.pg_policy p
            join pg_catalog.pg_class c on c.oid = p.polrelid
            join pg_catalog.pg_namespace n on n.oid = c.relnamespace
           where p.polrelid = any (v_oids)
          union all
          select pg_catalog.format('trigger %s sur %s.%s', t.tgname, n.nspname, c.relname)
            from pg_catalog.pg_trigger t
            join pg_catalog.pg_class c on c.oid = t.tgrelid
            join pg_catalog.pg_namespace n on n.oid = c.relnamespace
           where t.tgrelid = any (v_oids) and not t.tgisinternal) as x;
  if v_gardes is not null then
    raise exception 'annulation_squelette refusée : des policies ou des triggers existent encore sur les tables du suivi (%). Annuler d''abord la migration qui les a créés. Rien n''a été changé.', v_gardes;
  end if;

  -- Objets qui dépendent de ces tables, de leur type de ligne ou de son type tableau, de projects.client_id ou de
  -- rang_etape : vues, clés étrangères d'autres tables, policies d'autres tables, tables héritières, colonnes et
  -- fonctions qui prennent leur type de ligne ou un tableau de ce type... (dépendance de type « n »). Sur
  -- projects.client_id, aussi ce que PostgreSQL supprimerait avec la colonne sans rien dire (dépendance de type
  -- « a ») : index, statistique étendue, contrainte, séquence liée à la colonne. Ce qui appartient à l'une des 16
  -- tables (index, contraintes, clés entre elles) disparaît avec elle ; les objets de la migration sur la colonne
  -- (projects_client_id_fkey, projects_id_client_uniq, projects_client_id_idx) et son éventuel défaut, avec elle.
  -- Une vue (ou une vue matérialisée) dépend par sa règle _RETURN : on nomme la vue. Une autre règle (create rule)
  -- se nomme elle-même, avec sa table (« rule r on table projects »).
  select pg_catalog.string_agg(distinct
           case when d.classid = 'pg_catalog.pg_rewrite'::pg_catalog.regclass
                 and (select r.rulename from pg_catalog.pg_rewrite r where r.oid = d.objid) = '_RETURN'
                then pg_catalog.pg_describe_object('pg_catalog.pg_class'::pg_catalog.regclass,
                       (select r.ev_class from pg_catalog.pg_rewrite r where r.oid = d.objid), 0)
                else pg_catalog.pg_describe_object(d.classid, d.objid, d.objsubid) end, ', ')
    into v_dependants
    from pg_catalog.pg_depend d
   where (d.deptype = 'n'
          or (d.deptype = 'a' and d.refclassid = 'pg_catalog.pg_class'::pg_catalog.regclass
              and d.refobjid = 'public.projects'::pg_catalog.regclass and d.refobjsubid = v_client_id))
     and ((d.refclassid = 'pg_catalog.pg_class'::pg_catalog.regclass and d.refobjid = any (v_oids))
          or (d.refclassid = 'pg_catalog.pg_type'::pg_catalog.regclass and d.refobjid = any (v_types))
          or (d.refclassid = 'pg_catalog.pg_class'::pg_catalog.regclass
              and d.refobjid = 'public.projects'::pg_catalog.regclass and d.refobjsubid = v_client_id)
          or (d.refclassid = 'pg_catalog.pg_proc'::pg_catalog.regclass and d.refobjid = v_rang_etape))
     and coalesce(case d.classid
                    when 'pg_catalog.pg_constraint'::pg_catalog.regclass::oid then
                      (select c.conrelid from pg_catalog.pg_constraint c where c.oid = d.objid)
                    when 'pg_catalog.pg_trigger'::pg_catalog.regclass::oid then
                      (select t.tgrelid from pg_catalog.pg_trigger t where t.oid = d.objid)
                    when 'pg_catalog.pg_policy'::pg_catalog.regclass::oid then
                      (select p.polrelid from pg_catalog.pg_policy p where p.oid = d.objid)
                    when 'pg_catalog.pg_attrdef'::pg_catalog.regclass::oid then
                      (select a.adrelid from pg_catalog.pg_attrdef a where a.oid = d.objid)
                    when 'pg_catalog.pg_rewrite'::pg_catalog.regclass::oid then
                      (select r.ev_class from pg_catalog.pg_rewrite r where r.oid = d.objid)
                    when 'pg_catalog.pg_class'::pg_catalog.regclass::oid then
                      coalesce((select i.indrelid from pg_catalog.pg_index i where i.indexrelid = d.objid), d.objid)
                  end, 0) <> all (v_oids)
     and not (d.classid = 'pg_catalog.pg_constraint'::pg_catalog.regclass
              and d.objid in (select c.oid from pg_catalog.pg_constraint c
                               where c.conrelid = 'public.projects'::pg_catalog.regclass
                                 and c.conname in ('projects_client_id_fkey', 'projects_id_client_uniq')))
     and not (d.classid = 'pg_catalog.pg_class'::pg_catalog.regclass
              and d.objid = pg_catalog.to_regclass('public.projects_client_id_idx'))
     and not (d.classid = 'pg_catalog.pg_attrdef'::pg_catalog.regclass
              and d.objid in (select a.oid from pg_catalog.pg_attrdef a
                               where a.adrelid = 'public.projects'::pg_catalog.regclass and a.adnum = v_client_id));
  if v_dependants is not null then
    raise exception 'annulation_squelette refusée : des objets se servent encore des tables du suivi, de projects.client_id ou de rang_etape (%). Annuler d''abord la migration qui les a créés, ou les examiner s''ils ont été posés à la main. Rien n''a été changé.', v_dependants;
  end if;

  -- Tables qui héritent de projects, et colonnes d'autres tables dont le type est la ligne de projects
  -- (directement, en tableau, par un domaine, par un type plage ou multiplage, ou par un type composite qui la
  -- contient : type créé par create type, ou type de ligne d'une vue, d'une table, d'une vue matérialisée ou
  -- d'une table étrangère) : la suppression de projects.client_id leur retirerait aussi la colonne et ses
  -- valeurs, sans refus et sans dépendance enregistrée sur la colonne. Une vue ne stocke rien : elle-même passe,
  -- seule une colonne de son type de ligne, qui stocke des lignes entières, est refusée ; une vue matérialisée
  -- stocke ses lignes, elle est refusée.
  with recursive types_lies(oid) as (
    select c.reltype from pg_catalog.pg_class c where c.oid = 'public.projects'::pg_catalog.regclass
    union
    select x.oid
      from types_lies l
      cross join lateral (select t.oid from pg_catalog.pg_type t where t.typelem = l.oid or t.typbasetype = l.oid
                          union all
                          select c.reltype from pg_catalog.pg_attribute a
                            join pg_catalog.pg_class c on c.oid = a.attrelid
                           where c.relkind in ('c', 'v', 'm', 'r', 'p', 'f') and c.reltype <> 0
                             and a.atttypid = l.oid and a.attnum > 0 and not a.attisdropped
                          union all
                          select r.rngtypid from pg_catalog.pg_range r where r.rngsubtype = l.oid
                          union all
                          select r.rngmultitypid from pg_catalog.pg_range r where r.rngsubtype = l.oid) as x
  )
  select pg_catalog.string_agg(x.objet, ', ' order by x.objet)
    into v_lies
    from (select pg_catalog.format('table %s.%s (hérite de projects)', n.nspname, c.relname) as objet
            from pg_catalog.pg_inherits i
            join pg_catalog.pg_class c on c.oid = i.inhrelid
            join pg_catalog.pg_namespace n on n.oid = c.relnamespace
           where i.inhparent = 'public.projects'::pg_catalog.regclass
          union all
          select pg_catalog.format('colonne %s.%s.%s (type %s)', n.nspname, c.relname, a.attname,
                                   pg_catalog.format_type(a.atttypid, a.atttypmod))
            from pg_catalog.pg_attribute a
            join pg_catalog.pg_class c on c.oid = a.attrelid
            join pg_catalog.pg_namespace n on n.oid = c.relnamespace
           where a.atttypid in (select l.oid from types_lies l) and a.attnum > 0 and not a.attisdropped
             and c.relkind in ('r', 'p', 'm', 'f')) as x;
  if v_lies is not null and v_client_id is not null then
    raise exception 'annulation_squelette refusée : des tables reprennent les colonnes de projects (%). La suppression de projects.client_id leur retirerait aussi cette colonne et ses valeurs, sans refus. Annuler d''abord la migration qui les a créées, ou les examiner si elles ont été posées à la main. Rien n''a été changé.', v_lies;
  end if;

  -- Objets inattendus : une fonction qui lit projects.client_id ou une table du suivi dans son corps n'enregistre
  -- aucune dépendance (un trigger de projects posé ainsi ferait échouer tout enregistrement de fiche après
  -- l'annulation). On refuse donc toute fonction de public ou de private et tout trigger des tables de
  -- l'application qu'on ne connaît pas (migration plus récente, objet posé à la main).
  select pg_catalog.string_agg(x.objet, ', ' order by x.objet)
    into v_inattendus
    from (
      select pg_catalog.format('fonction %s.%s(%s)', p.pronamespace::pg_catalog.regnamespace, p.proname,
                               pg_catalog.pg_get_function_identity_arguments(p.oid)) as objet
        from pg_catalog.pg_proc p
       where p.pronamespace in ('public'::pg_catalog.regnamespace, 'private'::pg_catalog.regnamespace)
         and not exists (select 1 from pg_catalog.pg_depend e
                          where e.classid = 'pg_catalog.pg_proc'::pg_catalog.regclass and e.objid = p.oid and e.deptype = 'e')
         and p.oid <> all (select pg_catalog.to_regprocedure(f)::oid from pg_catalog.unnest(v_fonctions_connues) as f
                            where pg_catalog.to_regprocedure(f) is not null)
      union all
      select pg_catalog.format('trigger %s sur %s.%s', t.tgname, n.nspname, c.relname)
        from pg_catalog.pg_trigger t
        join pg_catalog.pg_class c on c.oid = t.tgrelid
        join pg_catalog.pg_namespace n on n.oid = c.relnamespace
       where not t.tgisinternal
         and n.nspname = 'public' and c.relname in ('projects', 'project_images', 'villes', 'users')
         and not n.nspname || '.' || c.relname || ':' || t.tgname = any (v_triggers_connus)
    ) as x;
  if v_inattendus is not null then
    raise exception 'annulation_squelette refusée : objets inattendus, ni de la migration de base, ni du socle, ni du squelette (%). Annuler d''abord la migration qui les a créés, ou les examiner s''ils ont été posés à la main. Rien n''a été changé.', v_inattendus;
  end if;
end $$;

-- 2. Verrous, avant de compter les données ------------------------------------------------------------------

-- Mode exclusif : plus aucune lecture ni écriture de ces tables jusqu'à la fin, et aucune écriture déjà commencée
-- ne peut plus valider après le compte qui suit. Ordre : les tables du suivi d'abord, qu'un traitement ou un écran
-- lirait avant users, projects ou villes ; puis projects, operations, villes et users. operations vient juste
-- après projects : une suppression de fiche rattachée (deleteProject) tient projects, puis lit operations en
-- validant (clé operations_fiche_du_client, contrôlée à la validation). projects, villes et users gardent l'ordre
-- où une page les prend (fiches et villes avant les comptes). Le sens inverse (users ou villes puis une table du
-- suivi, projects puis une table du suivi autre que operations, operations puis projects, clients puis
-- operation_membres) fait échouer l'une des deux transactions en interblocage, laquelle selon le moment : aucun
-- ordre ne protège les deux sens (voir l'en-tête).
do $$
begin
  execute (select 'lock table ' || pg_catalog.string_agg(x.t, ', ' order by x.o) || ' in access exclusive mode'
             from pg_catalog.unnest(array['public.emails', 'public.notifications', 'public.documents', 'public.taches',
                    'public.activites', 'public.modeles_taches', 'public.operation_partenaires', 'public.operation_membres',
                    'public.client_villes', 'public.contacts', 'public.clients', 'public.partenaires',
                    'private.journal_erreurs', 'private.journal_cron', 'private.resumes_envoyes',
                    'public.projects', 'public.operations', 'public.villes', 'public.users']) with ordinality as x(t, o)
            where pg_catalog.to_regclass(x.t) is not null);
end $$;

-- 3. Données qui seraient perdues, comptées sous les verrous ---------------------------------------------------

do $$
declare
  v_forcee constant boolean := coalesce(pg_catalog.current_setting('capsul.annulation_forcee', true), '') = 'on';
  v_tables constant text[] := array['public.emails', 'public.notifications', 'public.documents', 'public.taches',
    'public.activites', 'public.modeles_taches', 'public.operation_partenaires', 'public.operation_membres',
    'public.operations', 'public.client_villes', 'public.contacts', 'public.clients', 'public.partenaires',
    'private.journal_erreurs', 'private.journal_cron', 'private.resumes_envoyes'];
  v_donnees text;
  v_table text;
  v_n bigint;
begin
  -- Lignes de chaque table, fiches rattachées à un client.
  foreach v_table in array v_tables loop
    if pg_catalog.to_regclass(v_table) is not null then
      execute pg_catalog.format('select count(*) from %s', v_table) into v_n;
      if v_n > 0 then
        v_donnees := pg_catalog.concat_ws(', ', v_donnees, pg_catalog.format('%s : %s', v_table, v_n));
      end if;
    end if;
  end loop;
  if exists (select 1 from pg_catalog.pg_attribute a
              where a.attrelid = 'public.projects'::pg_catalog.regclass and a.attname = 'client_id' and not a.attisdropped) then
    execute 'select count(*) from public.projects where client_id is not null' into v_n;
    if v_n > 0 then
      v_donnees := pg_catalog.concat_ws(', ', v_donnees, pg_catalog.format('fiches rattachées à un client : %s', v_n));
    end if;
  end if;
  if v_donnees is not null and not v_forcee then
    raise exception 'annulation_squelette refusée : les tables du suivi contiennent des données qui seraient perdues (%). Les exporter avec les rattachements des fiches et la liste des comptes cités (README, section 2, étape 5), puis, pour les supprimer avec les tables, ajouter juste après les deux lignes de bornes en tête du script : set local capsul.annulation_forcee = ''on''; Rien n''a été changé.', v_donnees;
  elsif v_donnees is not null then
    raise notice 'annulation_squelette forcée : données supprimées avec les tables (%).', v_donnees;
  end if;
end $$;

-- 4. Tables du suivi, puis rattachement des fiches, clients et partenaires ------------------------------------

drop table if exists public.emails, public.notifications, public.documents, public.taches, public.activites,
  public.modeles_taches, public.operation_partenaires, public.operation_membres, public.operations,
  public.client_villes, public.contacts;
alter table public.projects drop constraint if exists projects_id_client_uniq, drop column if exists client_id;
drop table if exists public.clients, public.partenaires;

-- 5. Journaux internes et fonction ---------------------------------------------------------------------------

drop table if exists private.journal_erreurs, private.journal_cron, private.resumes_envoyes;
drop function if exists private.rang_etape(text);

-- 6. Contrôle final -------------------------------------------------------------------------------------------

do $$
declare
  v_restes text;
begin
  select pg_catalog.string_agg(x.objet, ', ')
    into v_restes
    from (select t as objet
            from pg_catalog.unnest(array['public.emails', 'public.notifications', 'public.documents', 'public.taches',
                   'public.activites', 'public.modeles_taches', 'public.operation_partenaires', 'public.operation_membres',
                   'public.operations', 'public.client_villes', 'public.contacts', 'public.clients', 'public.partenaires',
                   'private.journal_erreurs', 'private.journal_cron', 'private.resumes_envoyes']) as t
           where pg_catalog.to_regclass(t) is not null
          union all
          select 'public.projects.client_id'
           where exists (select 1 from pg_catalog.pg_attribute a
                          where a.attrelid = 'public.projects'::pg_catalog.regclass and a.attname = 'client_id'
                            and not a.attisdropped)
          union all
          select 'private.rang_etape(text)'
           where pg_catalog.to_regprocedure('private.rang_etape(text)') is not null) as x;
  if v_restes is not null then
    raise exception 'annulation_squelette annulée : il reste %. Rien n''a été changé.', v_restes;
  end if;
end $$;
