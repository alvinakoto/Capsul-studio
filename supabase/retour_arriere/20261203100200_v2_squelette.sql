-- Annulation de la migration 20261203100200_v2_squelette.sql (sprint 1 de la v2 : tables du suivi).
-- À appliquer par apply_migration sous le nom annulation_squelette, après annulation_droits_clients.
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
--     client ; le message donne le nombre de lignes par table. Exporter d'abord ce qui doit être gardé : les
--     tables du suivi et les rattachements des fiches (projects.client_id, sans lesquels les opérations rattachées
--     à une fiche ne se réimportent pas), commandes du README, section 2, étape 5. Puis, pour supprimer ces
--     données avec les tables, ajouter juste après les deux lignes de bornes la ligne
--       set local capsul.annulation_forcee = 'on';
--     et appliquer ce texte-là (il est alors celui que l'historique enregistre et que l'on copie dans
--     supabase/migrations/) ;
--   - refus, jamais forçable, si l'annulation est jouée une seconde fois, sur une base où la migration n'est pas
--     appliquée, avant annulation_droits_clients, ou en présence d'un objet inattendu :
--       - une policy ou un trigger sur l'une de ces tables ;
--       - un objet que PostgreSQL enregistre comme dépendant de ces tables, de projects.client_id ou de
--         rang_etape (vue, clé étrangère d'une autre table, policy d'une autre table, index...) ;
--       - une fonction de public ou de private, ou un trigger de projects, project_images, villes ou users, qui
--         n'est ni de la migration de base, ni du socle, ni de cette migration. Une fonction de trigger qui lit
--         new.client_id ou écrit dans une table du suivi ne crée aucune dépendance enregistrée : seule cette liste
--         la voit (sans elle, tout enregistrement de fiche échouerait après l'annulation).
--     Ce qu'il ne voit pas : une fonction d'un autre schéma (schéma extensions, hook d'Auth) qui citerait ces
--     tables ou projects.client_id dans son corps, sauf si elle sert à un trigger de projects, project_images,
--     villes ou users.
--
-- Application (détails dans supabase/retour_arriere/README.md) : apply_migration, nom annulation_squelette, texte
-- de ce fichier à l'identique ; il s'exécute en rôle postgres, dans une seule transaction. Puis copier le texte
-- appliqué dans supabase/migrations/ sous la version que la production lui a donnée
-- (<version>_annulation_squelette.sql).
--
-- Verrous : bornes en tête, comme les migrations, 5 s pour chaque attente d'un verrou (lock_timeout), 6 s pour
-- toute la transaction (transaction_timeout) ; au-delà, l'annulation s'arrête sans rien changer : la relancer.
-- Supprimer une clé étrangère verrouille la table qu'elle vise : projects, villes et users restent verrouillées
-- jusqu'à la fin (pages et enregistrements attendent quelques instants). Elles sont verrouillées d'emblée, dans
-- l'ordre où une page les prend (fiches et villes avant les comptes) : sans cela, une page qui lit ses fiches
-- pendant l'annulation la fait échouer en interblocage (constaté sur le banc local). Elle ne touche à aucune
-- policy : contrairement aux annulations des droits et du socle, elle ne verrouille pas les tables d'auth et de
-- storage, et une connexion en cours ne se retrouve pas en interblocage avec elle (constaté sur le banc local).
-- Jouer en heure creuse.

set local lock_timeout = '5s';
set local transaction_timeout = '6s';

-- 1. Garde-fous ----------------------------------------------------------------------------------------------

do $$
declare
  v_forcee constant boolean := coalesce(pg_catalog.current_setting('capsul.annulation_forcee', true), '') = 'on';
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
  v_client_id smallint;
  v_rang_etape constant oid := pg_catalog.to_regprocedure('private.rang_etape(text)');
  v_avant text;
  v_gardes text;
  v_dependants text;
  v_inattendus text;
  v_donnees text;
  v_table text;
  v_n bigint;
begin
  select coalesce(pg_catalog.array_agg(pg_catalog.to_regclass(t)::oid order by o)
                    filter (where pg_catalog.to_regclass(t) is not null), '{}')
    into v_oids
    from pg_catalog.unnest(v_tables) with ordinality as x(t, o);
  select a.attnum into v_client_id
    from pg_catalog.pg_attribute a
   where a.attrelid = 'public.projects'::pg_catalog.regclass and a.attname = 'client_id' and not a.attisdropped;

  if pg_catalog.cardinality(v_oids) = 0 and v_client_id is null and v_rang_etape is null then
    raise exception 'annulation_squelette refusée : aucune table ni colonne de la migration 20261203100200_v2_squelette n''existe (jamais appliquée, ou déjà annulée). Rien n''a été changé.';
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

  -- Objets extérieurs qui dépendent de ces tables, de projects.client_id ou de rang_etape : vues, clés étrangères
  -- d'autres tables, policies d'autres tables, fonctions... Ce qui appartient à l'une de ces tables (index,
  -- contraintes, clés entre elles) disparaît avec elle, et la clé projects_client_id_fkey avec la colonne. Une
  -- vue dépend par sa règle _RETURN : on nomme la vue.
  select pg_catalog.string_agg(distinct
           case when d.classid = 'pg_catalog.pg_rewrite'::pg_catalog.regclass
                then pg_catalog.pg_describe_object('pg_catalog.pg_class'::pg_catalog.regclass,
                       (select r.ev_class from pg_catalog.pg_rewrite r where r.oid = d.objid), 0)
                else pg_catalog.pg_describe_object(d.classid, d.objid, d.objsubid) end, ', ')
    into v_dependants
    from pg_catalog.pg_depend d
   where d.deptype = 'n'
     and ((d.refclassid = 'pg_catalog.pg_class'::pg_catalog.regclass and d.refobjid = any (v_oids))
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
              and d.objid = (select c.oid from pg_catalog.pg_constraint c
                              where c.conrelid = 'public.projects'::pg_catalog.regclass
                                and c.conname = 'projects_client_id_fkey'));
  if v_dependants is not null then
    raise exception 'annulation_squelette refusée : des objets extérieurs dépendent des tables du suivi (%). Annuler d''abord la migration qui les a créés. Rien n''a été changé.', v_dependants;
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

  -- Données qui seraient perdues : lignes de chaque table, fiches rattachées à un client.
  foreach v_table in array v_tables loop
    if pg_catalog.to_regclass(v_table) is not null then
      execute pg_catalog.format('select count(*) from %s', v_table) into v_n;
      if v_n > 0 then
        v_donnees := pg_catalog.concat_ws(', ', v_donnees, pg_catalog.format('%s : %s', v_table, v_n));
      end if;
    end if;
  end loop;
  if v_client_id is not null then
    execute 'select count(*) from public.projects where client_id is not null' into v_n;
    if v_n > 0 then
      v_donnees := pg_catalog.concat_ws(', ', v_donnees, pg_catalog.format('fiches rattachées à un client : %s', v_n));
    end if;
  end if;
  if v_donnees is not null and not v_forcee then
    raise exception 'annulation_squelette refusée : les tables du suivi contiennent des données qui seraient perdues (%). Les exporter avec les rattachements des fiches (README, section 2, étape 5), puis, pour les supprimer avec les tables, ajouter juste après les deux lignes de bornes en tête du script : set local capsul.annulation_forcee = ''on''; Rien n''a été changé.', v_donnees;
  elsif v_donnees is not null then
    raise notice 'annulation_squelette forcée : données supprimées avec les tables (%).', v_donnees;
  end if;
end $$;

-- 2. Verrous, dans l'ordre où l'application les prend ----------------------------------------------------------

lock table public.projects, public.villes, public.users in access exclusive mode;

-- 3. Tables du suivi, puis rattachement des fiches, clients et partenaires ------------------------------------

drop table if exists public.emails, public.notifications, public.documents, public.taches, public.activites,
  public.modeles_taches, public.operation_partenaires, public.operation_membres, public.operations,
  public.client_villes, public.contacts;
alter table public.projects drop constraint if exists projects_id_client_uniq, drop column if exists client_id;
drop table if exists public.clients, public.partenaires;

-- 4. Journaux internes et fonction ---------------------------------------------------------------------------

drop table if exists private.journal_erreurs, private.journal_cron, private.resumes_envoyes;
drop function if exists private.rang_etape(text);

-- 5. Contrôle final -------------------------------------------------------------------------------------------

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
