-- Annulation de la migration v2_planification (tâches planifiées du sprint 3). À appliquer par apply_migration
-- sous le nom annulation_planification. Ce fichier porte la version de la migration qu'il annule ; il la suit quand
-- elle prend sa version de production (git mv, voir le README de ce dossier, section 12).
--
-- Quand s'en servir : les tâches planifiées posent un problème (appels en boucle, charge) et aucune migration
-- corrective ne peut passer à temps. Pour un simple arrêt, désactiver d'abord les tâches suffit
-- (select cron.alter_job(jobid, active := false) from cron.job where jobname like 'capsul-%'). Elle passe avant
-- annulation_fil_notifications.
--
-- Prérequis : la migration v2_planification appliquée. L'application n'a rien à changer : sans tâches, plus aucun
-- mail rapide ne part et le bandeau des admins n'a plus de source (etat_planification disparaît : l'écran doit
-- tolérer son absence, ou SUIVI_ACTIF est éteint).
--
-- Ce qui est perdu : les trois tâches capsul-* (et leur historique dans cron.job_run_details), la liste des appels
-- notés (private.appels_planifies). Restent : les incidents déjà notés (private.journal_cron, table de
-- v2_squelette), les secrets de Vault (à supprimer depuis le dashboard si besoin), et les extensions pg_net et
-- pg_cron, laissées installées sans tâche : les désactiver depuis le dashboard (Database, Extensions) seulement si
-- rien d'autre ne s'en sert (pg_net existait déjà sur la recette avant la migration).
--
-- Garde-fous : le script s'arrête sur un message clair, sans rien changer :
--   - s'il est joué une seconde fois, ou sur une base où la migration n'est pas appliquée ;
--   - si une fonction de public ou de private, autre que celles qu'il supprime, cite dans son corps une fonction
--     qu'il supprime (migration plus récente : capsul-rappels ou capsul-resume du sprint 4 par exemple) ;
--   - si une tâche planifiée autre que les trois de la migration appelle une de ces fonctions.
--   Ce qu'il ne voit pas : une fonction d'un autre schéma qui les citerait, un appel extérieur.
--
-- Application (README, sections 3 et 15) : apply_migration, nom annulation_planification, texte de ce fichier à
-- l'identique, en rôle postgres et dans une seule transaction ; puis copier ce fichier dans supabase/migrations/
-- sous la version donnée par la production. Bornes en tête : 5 s par attente de verrou, 6 s en tout. Aucune policy.

set local lock_timeout = '5s';
set local transaction_timeout = '6s';

-- 1. Garde-fous ----------------------------------------------------------------------------------------------

do $$
declare
  v_objets text;
begin
  if pg_catalog.to_regprocedure('private.appeler_route(text)') is null
     or pg_catalog.to_regclass('private.appels_planifies') is null then
    raise exception 'annulation_planification refusée : private.appeler_route ou private.appels_planifies n''existe pas (migration jamais appliquée, ou déjà annulée). Rien n''a été changé.';
  end if;

  select pg_catalog.string_agg(p.oid::pg_catalog.regprocedure::text, ', ' order by p.oid::pg_catalog.regprocedure::text)
    into v_objets
    from pg_catalog.pg_proc p
   where p.pronamespace in ('public'::pg_catalog.regnamespace, 'private'::pg_catalog.regnamespace)
     and p.prosrc ~ '(noter_incident|appeler_route|cron_notifications|cron_controle|cron_menage|etat_planification|appels_planifies)'
     and p.oid not in (select f.oid from pg_catalog.unnest(array[
           pg_catalog.to_regprocedure('private.noter_incident(int, text)'), pg_catalog.to_regprocedure('private.appeler_route(text)'),
           pg_catalog.to_regprocedure('private.cron_notifications()'), pg_catalog.to_regprocedure('private.cron_controle()'),
           pg_catalog.to_regprocedure('private.cron_menage()'), pg_catalog.to_regprocedure('public.etat_planification()')]) as f(oid)
                        where f.oid is not null);
  if v_objets is not null then
    raise exception 'annulation_planification refusée : des fonctions se servent des tâches planifiées (%). Annuler d''abord la migration qui les a créées. Rien n''a été changé.', v_objets;
  end if;

  if pg_catalog.to_regclass('cron.job') is not null then
    execute $q$select pg_catalog.string_agg(jobname, ', ' order by jobname) from cron.job
                where jobname not in ('capsul-notifications', 'capsul-controle', 'capsul-menage')
                  and command ~ '(appeler_route|cron_notifications|cron_controle|cron_menage)'$q$
       into v_objets;
    if v_objets is not null then
      raise exception 'annulation_planification refusée : d''autres tâches planifiées appellent ces fonctions (%). Les retirer d''abord. Rien n''a été changé.', v_objets;
    end if;
  end if;
end $$;

-- 2. Tâches planifiées (base de pg_cron seulement) -----------------------------------------------------------

do $$
declare
  v_nom text;
begin
  if pg_catalog.to_regclass('cron.job') is null then
    return;
  end if;
  for v_nom in execute $q$select jobname from cron.job
                          where jobname in ('capsul-notifications', 'capsul-controle', 'capsul-menage')$q$ loop
    perform cron.unschedule(v_nom);
  end loop;
end $$;

-- 3. Fonctions et appels notés ---------------------------------------------------------------------------------

drop function public.etat_planification();
drop function private.cron_menage();
drop function private.cron_controle();
drop function private.cron_notifications();
drop function private.appeler_route(text);
drop function private.noter_incident(int, text);
drop table private.appels_planifies;

-- 4. Contrôle final ------------------------------------------------------------------------------------------

do $$
declare
  v_restes text;
begin
  select pg_catalog.string_agg(x.objet, ', ' order by x.objet)
    into v_restes
    from (
      select pg_catalog.format('fonction %s', f) as objet
        from pg_catalog.unnest(array['private.noter_incident(int, text)', 'private.appeler_route(text)',
                                     'private.cron_notifications()', 'private.cron_controle()', 'private.cron_menage()',
                                     'public.etat_planification()']) as f
       where pg_catalog.to_regprocedure(f) is not null
      union all
      select 'table private.appels_planifies' where pg_catalog.to_regclass('private.appels_planifies') is not null
    ) as x;
  if pg_catalog.to_regclass('cron.job') is not null then
    execute $q$select pg_catalog.concat_ws(', ', $1, pg_catalog.string_agg('tâche ' || jobname, ', ' order by jobname))
                 from cron.job where jobname in ('capsul-notifications', 'capsul-controle', 'capsul-menage')$q$
       into v_restes using v_restes;
    v_restes := nullif(v_restes, '');
  end if;
  if v_restes is not null then
    raise exception 'annulation_planification annulée : contrôle final en échec (%). Rien n''a été changé.', v_restes;
  end if;
end $$;
