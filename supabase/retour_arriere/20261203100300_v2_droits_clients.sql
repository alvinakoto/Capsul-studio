-- Annulation de la migration v2_droits_clients (sprint 1 de la v2 : droits des clients, personnes, villes
-- recherchées et partenaires). À appliquer par apply_migration sous le nom annulation_droits_clients, après
-- annulation_rpc_clients. Ce fichier porte la version de la migration qu'il annule ; il la suit quand elle prend
-- sa version de production (git mv, voir le README de ce dossier).
--
-- Quand s'en servir : les droits de l'option 2 ou les triggers de garde des clients posent un problème en
-- production et aucune migration corrective ne peut passer à temps ; ou bien il faut annuler aussi le squelette
-- ou le socle, et cette annulation est alors la deuxième des quatre.
--
-- Prérequis :
--   - annulation_rpc_clients appliquée : le script refuse tant que creer_client ou clients_similaires existent ;
--   - aucune version de l'application en service qui lise ou écrive clients, contacts, client_villes ou
--     partenaires (écrans Clients, Client et Nouveau client, derrière le drapeau SUIVI_ACTIF) : éteindre le
--     drapeau et redéployer d'abord ;
--   - aucun objet d'une migration plus récente, ni posé à la main : le script le vérifie et refuse en les nommant
--     (voir les garde-fous).
--
-- Ce qui est perdu : aucune donnée. Les clients, personnes, villes recherchées et partenaires restent dans leurs
-- tables, mais plus personne ne les lit ni ne les écrit depuis l'API (RLS sans policy, comme après le squelette
-- seul). Disparaissent : les 14 policies, les 5 triggers (b_audit sur clients et partenaires, b_clients_avant,
-- b_figer_reprise, b_dates), les 8 fonctions de droits et de garde, l'usage du schéma private par service_role
-- et ses droits d'exécution sur en_reprise, est_membre_actif, compte_actif, is_admin et normaliser. Une écriture
-- faite ensuite dans ces tables (dashboard) ne tient plus les colonnes d'audit ni les dates à jour. Aucun réglage
-- de forçage n'est donc prévu.
--
-- Garde-fous : le script s'arrête sur un message clair, sans rien changer :
--   - s'il est joué une seconde fois, sur une base où la migration n'est pas appliquée, ou avant
--     annulation_rpc_clients ;
--   - si une policy ou un trigger des tables des clients n'est pas de cette migration ;
--   - si un objet que PostgreSQL enregistre comme dépendant d'une fonction de droits existe (policies des
--     opérations ou des documents d'une migration plus récente, vue, index...) ;
--   - si une fonction de public ou de private, ou un trigger de projects, project_images, villes, users ou d'une
--     table du suivi, n'est ni de la migration de base, ni du socle, du squelette ou de cette migration. Une
--     fonction qui appelle peut_modifier_client dans son corps (fonction de trigger d'une migration plus récente,
--     par exemple) ne crée aucune dépendance enregistrée : seule cette liste la voit.
--   Ce qu'il ne voit pas : une fonction d'un autre schéma (schéma extensions, hook d'Auth) qui citerait les
--   fonctions de droits dans son corps.
--
-- Application (détails dans supabase/retour_arriere/README.md) : apply_migration, nom annulation_droits_clients,
-- texte de ce fichier à l'identique ; il s'exécute en rôle postgres, dans une seule transaction. Puis copier ce
-- fichier dans supabase/migrations/ sous la version que la production lui a donnée
-- (<version>_annulation_droits_clients.sql).
--
-- Bornes en tête, comme les migrations : 5 s pour chaque attente d'un verrou (lock_timeout), 6 s pour toute la
-- transaction (transaction_timeout). Au-delà, l'annulation s'arrête sans rien changer : la relancer. Comme la
-- migration, chaque drop policy de postgres verrouille aussi, une par une et jusqu'à la fin, les tables d'auth, de
-- storage et de realtime (supautils 3.4.0, corrigé en 3.4.4) : connexions et envois de photos attendent quelques
-- instants derrière elle. Une connexion déjà en cours (sa transaction a mis à jour auth.users et doit encore écrire
-- un jeton ou le journal d'audit) peut alors se retrouver en interblocage avec elle (« deadlock detected »,
-- constaté sur le banc local ; les envois de photos essayés, eux, ont abouti). L'une des deux échoue alors une fois,
-- sans rien changer : la connexion, à refaire, ou l'annulation, à relancer à l'identique. PostgreSQL annule la
-- première des deux qui constate l'interblocage, une seconde après le début de son attente (deadlock_timeout) :
-- laquelle dépend du délai entre les deux écritures de la connexion. Sur le banc local, avec 2,5 s entre elles,
-- c'est la connexion qui a échoué, et avec 1,5 s l'une ou l'autre ; une vraie connexion écrit son jeton quelques
-- millisecondes après avoir mis à jour auth.users, et ce sera alors sans doute l'annulation (déduction, non
-- mesurée avec le service Auth). Jouer en heure creuse.

set local lock_timeout = '5s';
set local transaction_timeout = '6s';

-- 1. Garde-fous ----------------------------------------------------------------------------------------------

do $$
declare
  -- Objets créés par la migration : fonctions, policies et triggers (table:nom).
  v_fonctions constant text[] := array['private.est_intervenant_client(uuid)', 'private.peut_voir_client(uuid)',
    'private.peut_modifier_client(uuid)', 'private.peut_voir_confidentiel(uuid)', 'private.peut_modifier_operation(uuid)',
    'private.figer_reprise()', 'private.clients_avant()', 'private.dater()'];
  v_policies constant text[] := array['public.clients:clients_lire', 'public.clients:clients_creer',
    'public.clients:clients_modifier', 'public.contacts:contacts_lire', 'public.contacts:contacts_ajouter',
    'public.contacts:contacts_modifier', 'public.contacts:contacts_supprimer', 'public.client_villes:client_villes_lire',
    'public.client_villes:client_villes_ajouter', 'public.client_villes:client_villes_modifier',
    'public.client_villes:client_villes_supprimer', 'public.partenaires:partenaires_lire',
    'public.partenaires:partenaires_ajouter', 'public.partenaires:partenaires_modifier'];
  v_triggers constant text[] := array['public.clients:b_audit', 'public.partenaires:b_audit',
    'public.clients:b_clients_avant', 'public.clients:b_figer_reprise', 'public.contacts:b_dates'];
  v_service constant text[] := array['private.en_reprise()', 'private.est_membre_actif()', 'private.compte_actif(uuid)',
    'private.is_admin()', 'private.normaliser(text)'];
  -- Autres fonctions de public et private connues : migration de base, socle, squelette.
  v_fonctions_connues constant text[] := array[
    'private.is_admin()', 'private.villes_avant_ecriture()', 'private.villes_propager_nom()',
    'public.handle_new_user()', 'public.update_updated_at()',
    'private.est_membre_actif()', 'private.compte_actif(uuid)', 'private.aujourdhui()', 'private.en_reprise()',
    'private.normaliser(text)', 'private.horodater()', 'private.fiche_existe(text)', 'private.adresse_autorisee(text)',
    'private.adresse_auth_modifiee()', 'private.dernier_proprietaire(text)', 'private.noter_fiche_supprimee()',
    'private.projects_avant()',
    'private.rang_etape(text)'];
  -- Tables surveillées (triggers) et autres triggers connus (table:nom) : migration de base, socle.
  v_tables_surveillees constant text[] := array['public.projects', 'public.project_images', 'public.villes',
    'public.users', 'public.partenaires', 'public.clients', 'public.contacts', 'public.client_villes',
    'public.operations', 'public.operation_membres', 'public.operation_partenaires', 'public.modeles_taches',
    'public.activites', 'public.taches', 'public.documents', 'public.notifications', 'public.emails',
    'private.journal_erreurs', 'private.journal_cron', 'private.resumes_envoyes'];
  v_triggers_connus constant text[] := array['public.projects:trg_projects_updated_at',
    'public.villes:villes_avant_ecriture', 'public.villes:villes_propager_nom', 'public.projects:b_projects_avant',
    'public.projects:c_fiche_supprimee'];
  v_oids oid[];
  v_dependants text;
  v_inattendus text;
begin
  if pg_catalog.to_regprocedure('public.creer_client(jsonb, jsonb, uuid[])') is not null
     or pg_catalog.to_regprocedure('public.clients_similaires(text, text[], text[])') is not null then
    raise exception 'annulation_droits_clients refusée : la migration v2_rpc_clients est encore en place. Appliquer d''abord annulation_rpc_clients. Rien n''a été changé.';
  end if;

  select coalesce(pg_catalog.array_agg(pg_catalog.to_regprocedure(f)::oid)
                    filter (where pg_catalog.to_regprocedure(f) is not null), '{}')
    into v_oids
    from pg_catalog.unnest(v_fonctions) as f;

  if pg_catalog.cardinality(v_oids) = 0
     and not exists (select 1 from pg_catalog.pg_policy p
                       join pg_catalog.pg_class c on c.oid = p.polrelid
                       join pg_catalog.pg_namespace n on n.oid = c.relnamespace
                      where n.nspname || '.' || c.relname || ':' || p.polname = any (v_policies))
     and not exists (select 1 from pg_catalog.pg_trigger t
                       join pg_catalog.pg_class c on c.oid = t.tgrelid
                       join pg_catalog.pg_namespace n on n.oid = c.relnamespace
                      where not t.tgisinternal and n.nspname || '.' || c.relname || ':' || t.tgname = any (v_triggers))
     and not pg_catalog.has_schema_privilege('service_role', 'private', 'USAGE')
     and not exists (select 1 from pg_catalog.unnest(v_service) as f
                      where pg_catalog.to_regprocedure(f) is not null
                        and pg_catalog.has_function_privilege('service_role', pg_catalog.to_regprocedure(f), 'EXECUTE')) then
    raise exception 'annulation_droits_clients refusée : aucun objet de la migration v2_droits_clients n''existe (jamais appliquée, ou déjà annulée). Rien n''a été changé.';
  end if;

  -- Policies et triggers des tables des clients qui ne sont pas de cette migration (migration plus récente, ou
  -- posés à la main) : la RLS de ces tables ne reviendrait pas à l'état du squelette seul.
  select pg_catalog.string_agg(x.objet, ', ' order by x.objet)
    into v_dependants
    from (select pg_catalog.format('policy %s sur %s.%s', p.polname, n.nspname, c.relname) as objet
            from pg_catalog.pg_policy p
            join pg_catalog.pg_class c on c.oid = p.polrelid
            join pg_catalog.pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relname in ('clients', 'contacts', 'client_villes', 'partenaires')
             and not n.nspname || '.' || c.relname || ':' || p.polname = any (v_policies)
          union all
          select pg_catalog.format('trigger %s sur %s.%s', t.tgname, n.nspname, c.relname)
            from pg_catalog.pg_trigger t
            join pg_catalog.pg_class c on c.oid = t.tgrelid
            join pg_catalog.pg_namespace n on n.oid = c.relnamespace
           where not t.tgisinternal
             and n.nspname = 'public' and c.relname in ('clients', 'contacts', 'client_villes', 'partenaires')
             and not n.nspname || '.' || c.relname || ':' || t.tgname = any (v_triggers)) as x;
  if v_dependants is not null then
    raise exception 'annulation_droits_clients refusée : policies ou triggers inattendus sur les tables des clients (%), qui ne sont pas de cette migration. Annuler d''abord la migration qui les a créés, ou les examiner s''ils ont été posés à la main. Rien n''a été changé.', v_dependants;
  end if;

  -- Un objet plus récent qui se sert d'une fonction de droits, en dehors des policies et triggers de cette
  -- migration, que le script supprime lui-même. Une vue (ou une vue matérialisée) dépend par sa règle _RETURN : on
  -- nomme la vue. Une autre règle (create rule) se nomme elle-même, avec sa table (« rule r on table villes »).
  select pg_catalog.string_agg(distinct
           case when d.classid = 'pg_catalog.pg_rewrite'::pg_catalog.regclass
                 and (select r.rulename from pg_catalog.pg_rewrite r where r.oid = d.objid) = '_RETURN'
                then pg_catalog.pg_describe_object('pg_catalog.pg_class'::pg_catalog.regclass,
                       (select r.ev_class from pg_catalog.pg_rewrite r where r.oid = d.objid), 0)
                else pg_catalog.pg_describe_object(d.classid, d.objid, d.objsubid) end, ', ')
    into v_dependants
    from pg_catalog.pg_depend d
   where d.refclassid = 'pg_catalog.pg_proc'::pg_catalog.regclass
     and d.refobjid = any (v_oids)
     and d.deptype = 'n'
     and not exists (select 1 from pg_catalog.pg_policy p
                       join pg_catalog.pg_class c on c.oid = p.polrelid
                       join pg_catalog.pg_namespace n on n.oid = c.relnamespace
                      where d.classid = 'pg_catalog.pg_policy'::pg_catalog.regclass and p.oid = d.objid
                        and n.nspname || '.' || c.relname || ':' || p.polname = any (v_policies))
     and not exists (select 1 from pg_catalog.pg_trigger t
                       join pg_catalog.pg_class c on c.oid = t.tgrelid
                       join pg_catalog.pg_namespace n on n.oid = c.relnamespace
                      where d.classid = 'pg_catalog.pg_trigger'::pg_catalog.regclass and t.oid = d.objid
                        and n.nspname || '.' || c.relname || ':' || t.tgname = any (v_triggers));
  if v_dependants is not null then
    raise exception 'annulation_droits_clients refusée : des objets se servent encore des fonctions de droits (%). Annuler d''abord la migration qui les a créés. Rien n''a été changé.', v_dependants;
  end if;

  -- Objets inattendus : une fonction qui cite une fonction de droits dans son corps n'enregistre aucune
  -- dépendance, on refuse donc toute fonction de public ou de private et tout trigger des tables surveillées qu'on
  -- ne connaît pas (migration plus récente, objet posé à la main).
  select pg_catalog.string_agg(x.objet, ', ' order by x.objet)
    into v_inattendus
    from (
      select pg_catalog.format('fonction %s.%s(%s)', p.pronamespace::pg_catalog.regnamespace, p.proname,
                               pg_catalog.pg_get_function_identity_arguments(p.oid)) as objet
        from pg_catalog.pg_proc p
       where p.pronamespace in ('public'::pg_catalog.regnamespace, 'private'::pg_catalog.regnamespace)
         and not exists (select 1 from pg_catalog.pg_depend e
                          where e.classid = 'pg_catalog.pg_proc'::pg_catalog.regclass and e.objid = p.oid and e.deptype = 'e')
         and p.oid <> all (select pg_catalog.to_regprocedure(f)::oid
                             from pg_catalog.unnest(v_fonctions_connues || v_fonctions) as f
                            where pg_catalog.to_regprocedure(f) is not null)
      union all
      select pg_catalog.format('trigger %s sur %s.%s', t.tgname, n.nspname, c.relname)
        from pg_catalog.pg_trigger t
        join pg_catalog.pg_class c on c.oid = t.tgrelid
        join pg_catalog.pg_namespace n on n.oid = c.relnamespace
       where not t.tgisinternal
         and n.nspname || '.' || c.relname = any (v_tables_surveillees)
         and not n.nspname || '.' || c.relname || ':' || t.tgname = any (v_triggers_connus || v_triggers)
    ) as x;
  if v_inattendus is not null then
    raise exception 'annulation_droits_clients refusée : objets inattendus, ni de la migration de base ni des migrations du sprint 1 (%). Annuler d''abord la migration qui les a créés, ou les examiner s''ils ont été posés à la main. Rien n''a été changé.', v_inattendus;
  end if;
end $$;

-- 2. Policies et triggers -----------------------------------------------------------------------------------

-- Chacun n'est supprimé que si sa table existe encore (drop ... if exists échoue sur une table absente).
do $$
declare
  r record;
begin
  for r in
    select x.cle, pg_catalog.split_part(x.cle, ':', 1) as nom_table, pg_catalog.split_part(x.cle, ':', 2) as nom, x.genre
      from (select pg_catalog.unnest(array['public.clients:clients_lire', 'public.clients:clients_creer',
                     'public.clients:clients_modifier', 'public.contacts:contacts_lire', 'public.contacts:contacts_ajouter',
                     'public.contacts:contacts_modifier', 'public.contacts:contacts_supprimer',
                     'public.client_villes:client_villes_lire', 'public.client_villes:client_villes_ajouter',
                     'public.client_villes:client_villes_modifier', 'public.client_villes:client_villes_supprimer',
                     'public.partenaires:partenaires_lire', 'public.partenaires:partenaires_ajouter',
                     'public.partenaires:partenaires_modifier']) as cle, 'policy' as genre
            union all
            select pg_catalog.unnest(array['public.clients:b_audit', 'public.partenaires:b_audit',
                     'public.clients:b_clients_avant', 'public.clients:b_figer_reprise', 'public.contacts:b_dates']),
                   'trigger') as x
  loop
    if pg_catalog.to_regclass(r.nom_table) is not null then
      execute pg_catalog.format('drop %s if exists %I on %s', r.genre, r.nom, r.nom_table);
    end if;
  end loop;
end $$;

-- 3. Fonctions de droits et de garde -------------------------------------------------------------------------

drop function if exists private.peut_modifier_operation(uuid), private.peut_voir_confidentiel(uuid),
  private.peut_modifier_client(uuid), private.peut_voir_client(uuid), private.est_intervenant_client(uuid),
  private.clients_avant(), private.figer_reprise(), private.dater();

-- 4. Droits de service_role ----------------------------------------------------------------------------------

-- Les fonctions du socle et is_admin() retrouvent les droits qu'elles avaient avant cette migration.
do $$
declare
  v_fonction pg_catalog.regprocedure;
begin
  for v_fonction in
    select pg_catalog.to_regprocedure(f)
      from pg_catalog.unnest(array['private.en_reprise()', 'private.est_membre_actif()', 'private.compte_actif(uuid)',
                                   'private.is_admin()', 'private.normaliser(text)']) as f
     where pg_catalog.to_regprocedure(f) is not null
  loop
    execute pg_catalog.format('revoke execute on function %s from service_role', v_fonction);
  end loop;
end $$;
revoke usage on schema private from service_role;

-- 5. Contrôle final -------------------------------------------------------------------------------------------

do $$
declare
  v_restes text;
begin
  select pg_catalog.string_agg(x.objet, ', ')
    into v_restes
    from (select f as objet
            from pg_catalog.unnest(array['private.est_intervenant_client(uuid)', 'private.peut_voir_client(uuid)',
                   'private.peut_modifier_client(uuid)', 'private.peut_voir_confidentiel(uuid)',
                   'private.peut_modifier_operation(uuid)', 'private.figer_reprise()', 'private.clients_avant()',
                   'private.dater()']) as f
           where pg_catalog.to_regprocedure(f) is not null
          union all
          select pg_catalog.format('policy %s sur %s', p.polname, p.polrelid::pg_catalog.regclass)
            from pg_catalog.pg_policy p
           where p.polrelid in (select pg_catalog.to_regclass(t)
                                  from pg_catalog.unnest(array['public.clients', 'public.contacts', 'public.client_villes',
                                                               'public.partenaires']) as t)
          union all
          select pg_catalog.format('trigger %s sur %s', t.tgname, t.tgrelid::pg_catalog.regclass)
            from pg_catalog.pg_trigger t
           where not t.tgisinternal
             and t.tgrelid in (select pg_catalog.to_regclass(n)
                                 from pg_catalog.unnest(array['public.clients', 'public.contacts', 'public.partenaires']) as n)
          union all
          select 'usage du schéma private par service_role'
           where pg_catalog.has_schema_privilege('service_role', 'private', 'USAGE')) as x;
  if v_restes is not null then
    raise exception 'annulation_droits_clients annulée : il reste %. Rien n''a été changé.', v_restes;
  end if;
end $$;
