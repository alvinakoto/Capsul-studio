-- Annulation de la migration v2_operations (sprint 2 de la v2 : droits, règles, événements, vues et fusion des
-- opérations). À appliquer par apply_migration sous le nom annulation_operations. Ce fichier porte la version de
-- la migration qu'il annule ; il la suit quand elle prend sa version de production (git mv, voir le README de ce
-- dossier).
--
-- Quand s'en servir : une règle, un événement, un droit ou une vue des opérations pose un problème en production
-- et aucune migration corrective ne peut passer à temps ; ou bien il faut annuler aussi le sprint 1, et cette
-- annulation passe alors avant les siennes (annulation_operations, puis annulation_rpc_clients,
-- annulation_droits_clients, annulation_squelette, annulation_socle ; annulation_reprise est indépendante
-- d'elle). Jouée seule, elle laisse en place tout le sprint 1.
--
-- Prérequis :
--   - la migration v2_operations appliquée ;
--   - aucune version de l'application en service qui se serve des opérations (écrans du suivi, derrière le
--     drapeau SUIVI_ACTIF) : éteindre le drapeau et redéployer d'abord, sinon ces écrans échouent (vues et fusion
--     introuvables, opérations illisibles) ;
--   - aucun objet d'une migration plus récente, ni posé à la main : le script le vérifie et refuse en les nommant
--     (voir les garde-fous).
--
-- Ce qui est perdu : aucune donnée. Opérations, intervenants, partenaires d'opération et événements du fil restent
-- dans leurs tables, mais plus personne ne les lit ni ne les écrit depuis l'API (RLS sans policy, comme avant la
-- migration) ; une fiche rattachée à un client redevient lisible par son seul propriétaire et les admins.
-- Disparaissent : les 11 policies (3 sur operations, 3 sur operation_membres, 3 sur operation_partenaires,
-- activites_lire, projects_lire_rattachees), les 11 triggers (b_audit, b_figer_reprise, b_operations_avant et
-- c_operations_apres sur operations ; b_horodatage et c_membres_apres sur operation_membres ; b_horodatage et
-- c_operation_partenaires_apres sur operation_partenaires ; c_clients_apres sur clients ; c_projects_client et
-- c_projects_client_change sur projects), les 9 fonctions de private qu'ils appellent, les vues clients_liste et
-- operations_tableau, public.fusionner_clients. Une écriture faite ensuite dans ces tables (dashboard) ne tient
-- plus ni les règles des opérations, ni le fil, ni le référent intervenant. Aucun réglage de forçage n'est donc
-- prévu.
--
-- Garde-fous : le script s'arrête sur un message clair, sans rien changer :
--   - s'il est joué une seconde fois, ou sur une base où la migration n'est pas appliquée ;
--   - si une policy d'une table du suivi ou de projects n'est ni de cette migration, ni du sprint 1, ni de la
--     migration de base : la RLS de ces tables ne reviendrait pas à l'état d'avant (une policy des tâches d'une
--     migration plus récente, qui lit les opérations à travers leur RLS, par exemple) ;
--   - si un objet que PostgreSQL enregistre comme dépendant de ce que le script supprime existe (vue qui lit
--     clients_liste ou operations_tableau, colonne, fonction ou domaine de leur type de ligne, policy, index ou
--     fonction en SQL standard qui appelle l'une des fonctions...) ;
--   - si une fonction de public ou de private, ou un trigger de projects, project_images, villes, users ou d'une
--     table du suivi, n'est ni de la migration de base, ni du sprint 1, ni de cette migration. Une fonction qui
--     appelle ecrire_evenement dans son corps ne crée aucune dépendance enregistrée : seule cette liste la voit.
--   Ce qu'il ne voit pas : une fonction d'un autre schéma (schéma extensions, hook d'Auth) qui citerait ces objets
--   dans son corps ; un appel extérieur (Edge Function, scénario Make).
--
-- Application (détails dans supabase/retour_arriere/README.md) : apply_migration, nom annulation_operations, texte
-- de ce fichier à l'identique ; il s'exécute en rôle postgres, dans une seule transaction. Puis copier ce fichier
-- dans supabase/migrations/ sous la version que la production lui a donnée (<version>_annulation_operations.sql).
-- Pour rétablir ensuite, appliquer de nouveau la migration (corrigée au besoin) sous un nouveau nom.
--
-- Bornes en tête, comme les migrations : 5 s pour chaque attente d'un verrou (lock_timeout), 6 s pour toute la
-- transaction (transaction_timeout). Au-delà, l'annulation s'arrête sans rien changer : la relancer. Comme la
-- migration, chaque drop policy de postgres verrouille aussi, jusqu'à la fin, les tables d'auth, de storage et de
-- realtime (supautils 3.4.0, corrigé en 3.4.4) : une connexion déjà en cours peut se retrouver en interblocage
-- avec elle, et l'une des deux échoue alors une fois, sans rien changer (la connexion, à refaire, ou l'annulation,
-- à relancer à l'identique ; README, section 3). Elle verrouille aussi un instant projects, clients et les tables
-- des opérations (drop trigger, drop policy) : les pages qui lisent les fiches attendent derrière elle. Jouer en
-- heure creuse.

set local lock_timeout = '5s';
set local transaction_timeout = '6s';

-- 1. Garde-fous ----------------------------------------------------------------------------------------------

do $$
declare
  -- Objets créés par la migration : fonctions, vues, policies et triggers (table:nom).
  v_fonctions constant text[] := array['private.figer_reprise_operations()', 'private.operations_avant()',
    'private.horodater_lien()', 'private.ecrire_evenement(uuid, uuid, text, jsonb)', 'private.operations_apres()',
    'private.clients_apres()', 'private.membres_apres()', 'private.operation_partenaires_apres()',
    'private.projects_client()', 'public.fusionner_clients(uuid, uuid)'];
  v_vues constant text[] := array['public.clients_liste', 'public.operations_tableau'];
  v_policies constant text[] := array['public.operations:operations_lire', 'public.operations:operations_creer',
    'public.operations:operations_modifier', 'public.operation_membres:operation_membres_lire',
    'public.operation_membres:operation_membres_ajouter', 'public.operation_membres:operation_membres_retirer',
    'public.operation_partenaires:operation_partenaires_lire',
    'public.operation_partenaires:operation_partenaires_ajouter',
    'public.operation_partenaires:operation_partenaires_retirer', 'public.activites:activites_lire',
    'public.projects:projects_lire_rattachees'];
  v_triggers constant text[] := array['public.operations:b_audit', 'public.operations:b_figer_reprise',
    'public.operations:b_operations_avant', 'public.operations:c_operations_apres',
    'public.operation_membres:b_horodatage', 'public.operation_membres:c_membres_apres',
    'public.operation_partenaires:b_horodatage', 'public.operation_partenaires:c_operation_partenaires_apres',
    'public.clients:c_clients_apres', 'public.projects:c_projects_client', 'public.projects:c_projects_client_change'];
  -- Autres policies connues des tables du suivi et de projects : droits des clients, socle et migration de base.
  v_policies_connues constant text[] := array['public.clients:clients_lire', 'public.clients:clients_creer',
    'public.clients:clients_modifier', 'public.contacts:contacts_lire', 'public.contacts:contacts_ajouter',
    'public.contacts:contacts_modifier', 'public.contacts:contacts_supprimer', 'public.client_villes:client_villes_lire',
    'public.client_villes:client_villes_ajouter', 'public.client_villes:client_villes_modifier',
    'public.client_villes:client_villes_supprimer', 'public.partenaires:partenaires_lire',
    'public.partenaires:partenaires_ajouter', 'public.partenaires:partenaires_modifier',
    'public.projects:projects_owner'];
  -- Autres fonctions de public et private connues : migration de base, socle, squelette, droits des clients, RPC.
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
  -- Tables surveillées (policies et triggers) et autres triggers connus (table:nom) : migration de base, socle,
  -- droits des clients.
  v_tables_suivi constant text[] := array['public.partenaires', 'public.clients', 'public.contacts',
    'public.client_villes', 'public.operations', 'public.operation_membres', 'public.operation_partenaires',
    'public.modeles_taches', 'public.activites', 'public.taches', 'public.documents', 'public.notifications',
    'public.emails', 'private.journal_erreurs', 'private.journal_cron', 'private.resumes_envoyes'];
  v_tables_surveillees constant text[] := array['public.projects', 'public.project_images', 'public.villes',
    'public.users'] || v_tables_suivi;
  v_triggers_connus constant text[] := array['public.projects:trg_projects_updated_at',
    'public.villes:villes_avant_ecriture', 'public.villes:villes_propager_nom', 'public.projects:b_projects_avant',
    'public.projects:c_fiche_supprimee', 'public.clients:b_audit', 'public.partenaires:b_audit',
    'public.clients:b_clients_avant', 'public.clients:b_figer_reprise', 'public.contacts:b_dates'];
  v_oids_fonctions oid[];
  v_oids_vues oid[];
  v_types_vues oid[];
  v_dependants text;
  v_inattendus text;
begin
  select coalesce(pg_catalog.array_agg(pg_catalog.to_regprocedure(f)::oid)
                    filter (where pg_catalog.to_regprocedure(f) is not null), '{}')
    into v_oids_fonctions
    from pg_catalog.unnest(v_fonctions) as f;
  select coalesce(pg_catalog.array_agg(c.oid), '{}'),
         coalesce(pg_catalog.array_agg(t.oid) || pg_catalog.array_agg(t.typarray) filter (where t.typarray <> 0), '{}')
    into v_oids_vues, v_types_vues
    from pg_catalog.unnest(v_vues) as v
    join pg_catalog.pg_class c on c.oid = pg_catalog.to_regclass(v)
    join pg_catalog.pg_type t on t.oid = c.reltype;

  if pg_catalog.cardinality(v_oids_fonctions) = 0 and pg_catalog.cardinality(v_oids_vues) = 0
     and not exists (select 1 from pg_catalog.pg_policy p
                       join pg_catalog.pg_class c on c.oid = p.polrelid
                       join pg_catalog.pg_namespace n on n.oid = c.relnamespace
                      where n.nspname || '.' || c.relname || ':' || p.polname = any (v_policies))
     and not exists (select 1 from pg_catalog.pg_trigger t
                       join pg_catalog.pg_class c on c.oid = t.tgrelid
                       join pg_catalog.pg_namespace n on n.oid = c.relnamespace
                      where not t.tgisinternal and n.nspname || '.' || c.relname || ':' || t.tgname = any (v_triggers)) then
    raise exception 'annulation_operations refusée : aucun objet de la migration v2_operations n''existe (jamais appliquée, ou déjà annulée). Rien n''a été changé.';
  end if;

  -- Policies des tables du suivi et de projects qui ne sont ni de cette migration ni d'une migration antérieure
  -- (migration plus récente, ou posées à la main) : la RLS de ces tables ne reviendrait pas à l'état d'avant.
  select pg_catalog.string_agg(pg_catalog.format('policy %s sur %s.%s', p.polname, n.nspname, c.relname), ', '
                               order by n.nspname, c.relname, p.polname)
    into v_inattendus
    from pg_catalog.pg_policy p
    join pg_catalog.pg_class c on c.oid = p.polrelid
    join pg_catalog.pg_namespace n on n.oid = c.relnamespace
   where n.nspname || '.' || c.relname = any (v_tables_suivi || array['public.projects'])
     and not n.nspname || '.' || c.relname || ':' || p.polname = any (v_policies || v_policies_connues);
  if v_inattendus is not null then
    raise exception 'annulation_operations refusée : policies inattendues sur les tables du suivi ou sur projects (%), ni de cette migration ni d''une migration antérieure. Annuler d''abord la migration qui les a créées, ou les examiner si elles ont été posées à la main. Rien n''a été changé.', v_inattendus;
  end if;

  -- Un objet plus récent qui se sert d'une des fonctions ou des vues, en dehors des triggers de cette migration,
  -- que le script supprime lui-même : vue, colonne, fonction, domaine ou type qui prend le type de ligne d'une des
  -- vues (ou son type tableau), policy, index ou fonction en SQL standard qui appelle une des fonctions. Une vue
  -- (ou une vue matérialisée) dépend par sa règle _RETURN : on nomme la vue. Une autre règle (create rule) se
  -- nomme elle-même, avec sa table (« rule r on table villes »).
  select pg_catalog.string_agg(distinct
           case when d.classid = 'pg_catalog.pg_rewrite'::pg_catalog.regclass
                 and (select r.rulename from pg_catalog.pg_rewrite r where r.oid = d.objid) = '_RETURN'
                then pg_catalog.pg_describe_object('pg_catalog.pg_class'::pg_catalog.regclass,
                       (select r.ev_class from pg_catalog.pg_rewrite r where r.oid = d.objid), 0)
                else pg_catalog.pg_describe_object(d.classid, d.objid, d.objsubid) end, ', ')
    into v_dependants
    from pg_catalog.pg_depend d
   where d.deptype = 'n'
     and (   (d.refclassid = 'pg_catalog.pg_proc'::pg_catalog.regclass and d.refobjid = any (v_oids_fonctions))
          or (d.refclassid = 'pg_catalog.pg_class'::pg_catalog.regclass and d.refobjid = any (v_oids_vues))
          or (d.refclassid = 'pg_catalog.pg_type'::pg_catalog.regclass and d.refobjid = any (v_types_vues)))
     and not exists (select 1 from pg_catalog.pg_trigger t
                       join pg_catalog.pg_class c on c.oid = t.tgrelid
                       join pg_catalog.pg_namespace n on n.oid = c.relnamespace
                      where d.classid = 'pg_catalog.pg_trigger'::pg_catalog.regclass and t.oid = d.objid
                        and n.nspname || '.' || c.relname || ':' || t.tgname = any (v_triggers));
  if v_dependants is not null then
    raise exception 'annulation_operations refusée : des objets se servent encore des fonctions ou des vues de la migration (%). Annuler d''abord la migration qui les a créés. Rien n''a été changé.', v_dependants;
  end if;

  -- Objets inattendus : une fonction qui cite ecrire_evenement dans son corps n'enregistre aucune dépendance, on
  -- refuse donc toute fonction de public ou de private et tout trigger des tables surveillées qu'on ne connaît pas
  -- (migration plus récente, objet posé à la main).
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
    raise exception 'annulation_operations refusée : objets inattendus, ni de la migration de base, ni du sprint 1, ni de v2_operations (%). Annuler d''abord la migration qui les a créés, ou les examiner s''ils ont été posés à la main. Rien n''a été changé.', v_inattendus;
  end if;
end $$;

-- 2. Vues et fusion -------------------------------------------------------------------------------------------

drop view if exists public.operations_tableau, public.clients_liste;
drop function if exists public.fusionner_clients(uuid, uuid);

-- 3. Policies et triggers -------------------------------------------------------------------------------------

-- Chacun n'est supprimé que si sa table existe encore (drop ... if exists échoue sur une table absente).
do $$
declare
  r record;
begin
  for r in
    select pg_catalog.split_part(x.cle, ':', 1) as nom_table, pg_catalog.split_part(x.cle, ':', 2) as nom, x.genre
      from (select pg_catalog.unnest(array['public.operations:operations_lire', 'public.operations:operations_creer',
                     'public.operations:operations_modifier', 'public.operation_membres:operation_membres_lire',
                     'public.operation_membres:operation_membres_ajouter',
                     'public.operation_membres:operation_membres_retirer',
                     'public.operation_partenaires:operation_partenaires_lire',
                     'public.operation_partenaires:operation_partenaires_ajouter',
                     'public.operation_partenaires:operation_partenaires_retirer', 'public.activites:activites_lire',
                     'public.projects:projects_lire_rattachees']) as cle, 'policy' as genre
            union all
            select pg_catalog.unnest(array['public.operations:b_audit', 'public.operations:b_figer_reprise',
                     'public.operations:b_operations_avant', 'public.operations:c_operations_apres',
                     'public.operation_membres:b_horodatage', 'public.operation_membres:c_membres_apres',
                     'public.operation_partenaires:b_horodatage',
                     'public.operation_partenaires:c_operation_partenaires_apres', 'public.clients:c_clients_apres',
                     'public.projects:c_projects_client', 'public.projects:c_projects_client_change']),
                   'trigger') as x
  loop
    if pg_catalog.to_regclass(r.nom_table) is not null then
      execute pg_catalog.format('drop %s if exists %I on %s', r.genre, r.nom, r.nom_table);
    end if;
  end loop;
end $$;

-- 4. Fonctions ------------------------------------------------------------------------------------------------

drop function if exists private.projects_client(), private.operation_partenaires_apres(), private.membres_apres(),
  private.clients_apres(), private.operations_apres(), private.ecrire_evenement(uuid, uuid, text, jsonb),
  private.horodater_lien(), private.operations_avant(), private.figer_reprise_operations();

-- 5. Contrôle final -------------------------------------------------------------------------------------------

do $$
declare
  v_restes text;
begin
  select pg_catalog.string_agg(x.objet, ', ' order by x.objet)
    into v_restes
    from (select f as objet
            from pg_catalog.unnest(array['private.figer_reprise_operations()', 'private.operations_avant()',
                   'private.horodater_lien()', 'private.ecrire_evenement(uuid, uuid, text, jsonb)',
                   'private.operations_apres()', 'private.clients_apres()', 'private.membres_apres()',
                   'private.operation_partenaires_apres()', 'private.projects_client()',
                   'public.fusionner_clients(uuid, uuid)']) as f
           where pg_catalog.to_regprocedure(f) is not null
          union all
          select v
            from pg_catalog.unnest(array['public.clients_liste', 'public.operations_tableau']) as v
           where pg_catalog.to_regclass(v) is not null
          union all
          select pg_catalog.format('policy %s sur %s', p.polname, p.polrelid::pg_catalog.regclass)
            from pg_catalog.pg_policy p
           where p.polrelid in (select pg_catalog.to_regclass(t)
                                  from pg_catalog.unnest(array['public.operations', 'public.operation_membres',
                                                               'public.operation_partenaires', 'public.activites']) as t)
              or (p.polrelid = pg_catalog.to_regclass('public.projects') and p.polname = 'projects_lire_rattachees')
          union all
          select pg_catalog.format('trigger %s sur %s', t.tgname, t.tgrelid::pg_catalog.regclass)
            from pg_catalog.pg_trigger t
           where not t.tgisinternal
             and (   t.tgrelid in (select pg_catalog.to_regclass(n)
                                     from pg_catalog.unnest(array['public.operations', 'public.operation_membres',
                                                                  'public.operation_partenaires']) as n)
                  or (t.tgrelid = pg_catalog.to_regclass('public.clients') and t.tgname = 'c_clients_apres')
                  or (t.tgrelid = pg_catalog.to_regclass('public.projects')
                      and t.tgname in ('c_projects_client', 'c_projects_client_change')))) as x;
  if v_restes is not null then
    raise exception 'annulation_operations annulée : il reste %. Rien n''a été changé.', v_restes;
  end if;
end $$;
