-- Annulation de la migration v2_rpc_clients (sprint 1 de la v2 : fonctions de l'écran « Nouveau client »). À
-- appliquer par apply_migration sous le nom annulation_rpc_clients. Ce fichier porte la version de la migration
-- qu'il annule ; il la suit quand elle prend sa version de production (git mv, voir le README de ce dossier).
--
-- Quand s'en servir : creer_client ou clients_similaires posent un problème en production et aucune migration
-- corrective ne peut passer à temps ; ou bien il faut annuler davantage, et cette annulation est alors la
-- première des quatre (annulation_rpc_clients, annulation_droits_clients, annulation_squelette,
-- annulation_socle). Jouée seule, elle laisse en place le socle, le squelette et les droits des clients.
--
-- Prérequis :
--   - la migration v2_rpc_clients appliquée ;
--   - aucune version de l'application en service qui appelle ces fonctions (écran « Nouveau client » et
--     détection des doublons, derrière le drapeau SUIVI_ACTIF) : éteindre le drapeau et redéployer d'abord,
--     sinon l'écran échoue (fonction introuvable) ;
--   - aucun objet d'une migration plus récente, ni posé à la main : le script le vérifie et refuse sinon (voir
--     les garde-fous).
--
-- Ce qui est perdu : aucune donnée. Les deux fonctions disparaissent ; les clients, personnes et villes
-- recherchées déjà créés par creer_client restent dans leurs tables, lisibles et modifiables comme avant par
-- l'API (droits de la migration v2_droits_clients). Aucun réglage de forçage n'est donc prévu.
--
-- Garde-fous : le script s'arrête sur un message clair, sans rien changer :
--   - s'il est joué une seconde fois, ou sur une base où la migration n'est pas appliquée ;
--   - si un objet que PostgreSQL enregistre comme dépendant de ces fonctions existe (vue, policy, index...) ;
--   - si une fonction de public ou de private, ou un trigger de projects, project_images, villes, users ou d'une
--     table du suivi, n'est ni de la migration de base ni des quatre migrations du sprint 1. Une fonction qui
--     appelle creer_client dans son corps ne crée aucune dépendance enregistrée : seule cette liste la voit.
--   Ce qu'il ne voit pas : une fonction d'un autre schéma (schéma extensions, hook d'Auth) qui citerait ces
--   fonctions dans son corps.
--
-- Application (détails dans supabase/retour_arriere/README.md) : apply_migration, nom annulation_rpc_clients,
-- texte de ce fichier à l'identique ; il s'exécute en rôle postgres, dans une seule transaction. Puis copier ce
-- fichier dans supabase/migrations/ sous la version que la production lui a donnée
-- (<version>_annulation_rpc_clients.sql) : le dépôt et la production gardent ainsi le même historique, où la
-- migration reste et où son annulation s'ajoute. Pour rétablir ensuite les fonctions, appliquer de nouveau la
-- migration (corrigée au besoin) sous un nouveau nom.
--
-- Bornes en tête, comme les migrations : 5 s pour chaque attente d'un verrou (lock_timeout), 6 s pour toute la
-- transaction (transaction_timeout). Au-delà, l'annulation s'arrête sans rien changer : la relancer. Elle ne
-- verrouille aucune table et ne touche à aucune policy : pages, connexions et envois de photos ne l'attendent pas.

set local lock_timeout = '5s';
set local transaction_timeout = '6s';

-- 1. Garde-fous ----------------------------------------------------------------------------------------------

do $$
declare
  v_creer constant oid := pg_catalog.to_regprocedure('public.creer_client(jsonb, jsonb, uuid[])');
  v_similaires constant oid := pg_catalog.to_regprocedure('public.clients_similaires(text, text[], text[])');
  -- Fonctions de public et private connues : migration de base, socle, squelette, droits des clients, RPC.
  v_fonctions_connues constant text[] := array[
    'private.is_admin()', 'private.villes_avant_ecriture()', 'private.villes_propager_nom()',
    'public.handle_new_user()', 'public.update_updated_at()',
    'private.est_membre_actif()', 'private.compte_actif(uuid)', 'private.aujourdhui()', 'private.en_reprise()',
    'private.normaliser(text)', 'private.horodater()', 'private.fiche_existe(text)', 'private.adresse_autorisee(text)',
    'private.adresse_auth_modifiee()', 'private.dernier_proprietaire(text)', 'private.noter_fiche_supprimee()',
    'private.projects_avant()',
    'private.rang_etape(text)',
    'private.est_intervenant_client(uuid)', 'private.peut_voir_client(uuid)', 'private.peut_modifier_client(uuid)',
    'private.peut_voir_confidentiel(uuid)', 'private.peut_modifier_operation(uuid)', 'private.figer_reprise()',
    'private.clients_avant()', 'private.dater()',
    'public.creer_client(jsonb, jsonb, uuid[])', 'public.clients_similaires(text, text[], text[])'];
  -- Tables surveillées (triggers) et triggers connus (table:nom) : migration de base, socle, droits des clients.
  v_tables_surveillees constant text[] := array['public.projects', 'public.project_images', 'public.villes',
    'public.users', 'public.partenaires', 'public.clients', 'public.contacts', 'public.client_villes',
    'public.operations', 'public.operation_membres', 'public.operation_partenaires', 'public.modeles_taches',
    'public.activites', 'public.taches', 'public.documents', 'public.notifications', 'public.emails',
    'private.journal_erreurs', 'private.journal_cron', 'private.resumes_envoyes'];
  v_triggers_connus constant text[] := array['public.projects:trg_projects_updated_at',
    'public.villes:villes_avant_ecriture', 'public.villes:villes_propager_nom', 'public.projects:b_projects_avant',
    'public.projects:c_fiche_supprimee', 'public.clients:b_audit', 'public.partenaires:b_audit',
    'public.clients:b_clients_avant', 'public.clients:b_figer_reprise', 'public.contacts:b_dates'];
  v_dependants text;
  v_inattendus text;
begin
  if v_creer is null and v_similaires is null then
    raise exception 'annulation_rpc_clients refusée : public.creer_client et public.clients_similaires n''existent pas (migration v2_rpc_clients jamais appliquée, ou déjà annulée). Rien n''a été changé.';
  end if;

  -- Un objet plus récent (vue, policy, index...) dont PostgreSQL enregistre qu'il se sert de l'une des deux
  -- fonctions. Une vue (ou une vue matérialisée) dépend par sa règle _RETURN : on nomme la vue. Une autre règle
  -- (create rule) se nomme elle-même, avec sa table (« rule r on table villes »).
  select pg_catalog.string_agg(distinct
           case when d.classid = 'pg_catalog.pg_rewrite'::pg_catalog.regclass
                 and (select r.rulename from pg_catalog.pg_rewrite r where r.oid = d.objid) = '_RETURN'
                then pg_catalog.pg_describe_object('pg_catalog.pg_class'::pg_catalog.regclass,
                       (select r.ev_class from pg_catalog.pg_rewrite r where r.oid = d.objid), 0)
                else pg_catalog.pg_describe_object(d.classid, d.objid, d.objsubid) end, ', ')
    into v_dependants
    from pg_catalog.pg_depend d
   where d.refclassid = 'pg_catalog.pg_proc'::pg_catalog.regclass
     and d.refobjid in (v_creer, v_similaires)
     and d.deptype = 'n';
  if v_dependants is not null then
    raise exception 'annulation_rpc_clients refusée : des objets se servent encore de creer_client ou de clients_similaires (%). Annuler d''abord la migration qui les a créés. Rien n''a été changé.', v_dependants;
  end if;

  -- Objets inattendus : une fonction qui cite creer_client dans son corps n'enregistre aucune dépendance, on
  -- refuse donc toute fonction de public ou de private et tout trigger des tables surveillées qu'on ne connaît
  -- pas (migration plus récente, objet posé à la main).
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
         and n.nspname || '.' || c.relname = any (v_tables_surveillees)
         and not n.nspname || '.' || c.relname || ':' || t.tgname = any (v_triggers_connus)
    ) as x;
  if v_inattendus is not null then
    raise exception 'annulation_rpc_clients refusée : objets inattendus, ni de la migration de base ni des migrations du sprint 1 (%). Annuler d''abord la migration qui les a créés, ou les examiner s''ils ont été posés à la main. Rien n''a été changé.', v_inattendus;
  end if;
end $$;

-- 2. Fonctions ------------------------------------------------------------------------------------------------

drop function if exists public.creer_client(jsonb, jsonb, uuid[]);
drop function if exists public.clients_similaires(text, text[], text[]);

-- 3. Contrôle final -------------------------------------------------------------------------------------------

do $$
begin
  if pg_catalog.to_regprocedure('public.creer_client(jsonb, jsonb, uuid[])') is not null
     or pg_catalog.to_regprocedure('public.clients_similaires(text, text[], text[])') is not null then
    raise exception 'annulation_rpc_clients annulée : creer_client ou clients_similaires existe encore. Rien n''a été changé.';
  end if;
end $$;
