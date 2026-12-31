-- Annulation de la migration v2_rappels (rappels et mail du matin du sprint 4). À appliquer par apply_migration sous le
-- nom annulation_rappels. Ce fichier porte la version de la migration qu'il annule ; il la suit quand elle prend sa
-- version de production (git mv, voir le README de ce dossier, section 17).
--
-- Quand s'en servir : les rappels ou le mail du matin posent un problème (rappels en double, mails en trop) et aucune
-- migration corrective ne peut passer à temps. Pour un simple arrêt, désactiver les deux tâches suffit
-- (select cron.alter_job(jobid, active := false) from cron.job where jobname in ('capsul-rappels', 'capsul-resume')).
-- Elle passe après annulation_alertes, annulation_mails et annulation_regles_echeances, avant annulation_planification et
-- annulation_taches.
--
-- Prérequis : la migration v2_rappels appliquée. L'application n'a rien à changer d'abord : l'écran Notifications
-- tolère l'absence de mon_resume et de pannes_du_matin, et la route /api/cron/resume n'est plus appelée.
--
-- Ce qui est perdu : les tâches capsul-rappels et capsul-resume (et leur historique dans cron.job_run_details), et la
-- liste des jours où quelqu'un n'avait rien à lire. Restent : les rappels déjà créés (notifications) et les jours où un
-- mail est parti (private.resumes_envoyes, table de v2_squelette). etat_planification reprend sa version de
-- v2_planification, qui ne surveille que les trois premières tâches.
--
-- Garde-fous : le script s'arrête sur un message clair, sans rien changer :
--   - s'il est joué une seconde fois, ou sur une base où la migration n'est pas appliquée ;
--   - si v2_mails est encore appliquée (elle a remplacé pannes_du_matin), ou v2_alertes (elle a remplacé rappeler) ;
--   - si annulation_planification est déjà passée (etat_planification absente) ;
--   - si une fonction de public ou de private, autre que celles de la migration, cite dans son corps une fonction qu'il
--     supprime ;
--   - si une autre tâche planifiée appelle une de ces fonctions ;
--   - si un objet dépend de la colonne resumes_envoyes.vide, ou si une colonne stocke une ligne entière de cette table.
--   Ce qu'il ne voit pas : une fonction d'un autre schéma qui les citerait, un appel extérieur.
--
-- Application (README, sections 3 et 17) : apply_migration, nom annulation_rappels, texte de ce fichier à l'identique, en
-- rôle postgres et dans une seule transaction ; puis copier ce fichier dans supabase/migrations/ sous la version donnée
-- par la production. Bornes en tête : 5 s par attente de verrou, 6 s en tout. Aucune policy ; alter table verrouille un
-- instant private.resumes_envoyes, et seulement elle.

set local lock_timeout = '5s';
set local transaction_timeout = '6s';

-- 1. Garde-fous ----------------------------------------------------------------------------------------------

do $$
declare
  v_table oid := pg_catalog.to_regclass('private.resumes_envoyes');
  v_attnum smallint;
  v_objets text;
begin
  select a.attnum into v_attnum
    from pg_catalog.pg_attribute a where a.attrelid = v_table and a.attname = 'vide' and not a.attisdropped;
  if pg_catalog.to_regprocedure('private.generer_rappels()') is null or v_attnum is null then
    raise exception 'annulation_rappels refusée : private.generer_rappels ou resumes_envoyes.vide n''existe pas (migration jamais appliquée, ou déjà annulée). Rien n''a été changé.';
  end if;
  if exists (select 1 from pg_catalog.pg_proc p where p.oid = pg_catalog.to_regprocedure('private.notifier_taches(uuid, uuid, uuid[])')
                                                 and p.prosrc ~ 'capsul\.taches_lot') then
    raise exception 'annulation_rappels refusée : v2_alertes est encore appliquée. Jouer d''abord annulation_alertes. Rien n''a été changé.';
  end if;
  if pg_catalog.to_regprocedure('public.noter_envoi_mail(uuid, text, text, boolean, text)') is not null then
    raise exception 'annulation_rappels refusée : v2_mails est encore appliquée. Jouer d''abord annulation_mails. Rien n''a été changé.';
  end if;
  if pg_catalog.to_regprocedure('private.jour_ouvre(date, int)') is not null then
    raise exception 'annulation_rappels refusée : v2_regles_echeances est encore appliquée. Jouer d''abord annulation_regles_echeances. Rien n''a été changé.';
  end if;
  if pg_catalog.to_regprocedure('public.etat_planification()') is null then
    raise exception 'annulation_rappels refusée : annulation_planification est déjà passée (public.etat_planification absente). Rien n''a été changé.';
  end if;

  select pg_catalog.string_agg(p.oid::pg_catalog.regprocedure::text, ', ' order by p.oid::pg_catalog.regprocedure::text)
    into v_objets
    from pg_catalog.pg_proc p
   where p.pronamespace in ('public'::pg_catalog.regnamespace, 'private'::pg_catalog.regnamespace)
     and p.prosrc ~ '(jalons_a_rappeler|private\.rappeler|generer_rappels|resume_a_envoyer|cron_resume|resumes_du_jour|marquer_resume|mon_resume|pannes_du_matin)'
     and p.oid not in (select f.oid from pg_catalog.unnest(array[
           pg_catalog.to_regprocedure('private.jalons_a_rappeler(date)'), pg_catalog.to_regprocedure('private.rappeler(date)'),
           pg_catalog.to_regprocedure('private.generer_rappels()'), pg_catalog.to_regprocedure('private.resume_a_envoyer(timestamptz)'),
           pg_catalog.to_regprocedure('private.cron_resume()'), pg_catalog.to_regprocedure('public.resumes_du_jour()'),
           pg_catalog.to_regprocedure('public.marquer_resume(uuid, boolean)'), pg_catalog.to_regprocedure('public.mon_resume()'),
           pg_catalog.to_regprocedure('public.pannes_du_matin()')]) as f(oid) where f.oid is not null);
  if v_objets is not null then
    raise exception 'annulation_rappels refusée : des fonctions se servent des rappels ou du mail du matin (%). Annuler d''abord la migration qui les a créées. Rien n''a été changé.', v_objets;
  end if;

  if pg_catalog.to_regclass('cron.job') is not null then
    execute $q$select pg_catalog.string_agg(jobname, ', ' order by jobname) from cron.job
                where jobname not in ('capsul-rappels', 'capsul-resume')
                  and command ~ '(rappeler|generer_rappels|cron_resume|marquer_resume)'$q$
       into v_objets;
    if v_objets is not null then
      raise exception 'annulation_rappels refusée : d''autres tâches planifiées appellent ces fonctions (%). Les retirer d''abord. Rien n''a été changé.', v_objets;
    end if;
  end if;

  -- Colonne vide : objets qui en dépendent, hors sa valeur par défaut. Une vue dépend par sa règle _RETURN : on nomme
  -- la vue.
  select pg_catalog.string_agg(distinct
           case when d.classid = 'pg_catalog.pg_rewrite'::pg_catalog.regclass
                then pg_catalog.pg_describe_object('pg_catalog.pg_class'::pg_catalog.regclass,
                       (select r.ev_class from pg_catalog.pg_rewrite r where r.oid = d.objid), 0)
                else pg_catalog.pg_describe_object(d.classid, d.objid, d.objsubid) end, ', ')
    into v_objets
    from pg_catalog.pg_depend d
   where d.deptype in ('n', 'a') and d.classid <> 'pg_catalog.pg_attrdef'::pg_catalog.regclass
     and d.refclassid = 'pg_catalog.pg_class'::pg_catalog.regclass and d.refobjid = v_table and d.refobjsubid = v_attnum;
  if v_objets is not null then
    raise exception 'annulation_rappels refusée : des objets se servent de la colonne resumes_envoyes.vide (%). Annuler d''abord la migration qui les a créés. Rien n''a été changé.', v_objets;
  end if;
  with recursive types_ligne(oid) as (
    select t.oid from pg_catalog.pg_type t where t.oid = 'private.resumes_envoyes'::pg_catalog.regtype
    union
    select t.oid from pg_catalog.pg_type t join types_ligne l on t.typelem = l.oid or t.typbasetype = l.oid
  )
  select pg_catalog.string_agg(pg_catalog.format('%s.%s', a.attrelid::pg_catalog.regclass, a.attname), ', ')
    into v_objets
    from pg_catalog.pg_attribute a
   where a.atttypid in (select oid from types_ligne) and not a.attisdropped and a.attnum > 0 and a.attrelid <> v_table;
  if v_objets is not null then
    raise exception 'annulation_rappels refusée : des colonnes stockent des lignes entières de private.resumes_envoyes (%), qui perdraient la colonne sans erreur. Les examiner d''abord. Rien n''a été changé.', v_objets;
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
  for v_nom in execute $q$select jobname from cron.job where jobname in ('capsul-rappels', 'capsul-resume')$q$ loop
    perform cron.unschedule(v_nom);
  end loop;
end $$;

-- 3. État des tâches planifiées : version de v2_planification ------------------------------------------------

create or replace function public.etat_planification()
returns table (survenu_le timestamptz, statut int, detail text)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_attendue record;
  v_derniere timestamptz;
begin
  if not private.is_admin() then
    raise exception 'acces_refuse' using errcode = '42501';
  end if;
  return query
    select j.created_at, j.statut, j.detail
      from private.journal_cron j
     where j.created_at > pg_catalog.now() - interval '7 days';

  -- Tâches absentes ou arrêtées : visibles même si plus rien n'est noté dans le journal
  if pg_catalog.to_regclass('cron.job') is null then
    return query select pg_catalog.now(), null::int, 'pg_cron n''est pas activé : aucune tâche planifiée ne tourne'::text;
    return;
  end if;
  for v_attendue in
    select t.nom, t.retard from (values ('capsul-notifications', interval '30 minutes'),
                                        ('capsul-controle', interval '2 hours'),
                                        ('capsul-menage', interval '26 hours')) as t(nom, retard)
  loop
    if not exists (select 1 from cron.job j where j.jobname = v_attendue.nom and j.active) then
      return query select pg_catalog.now(), null::int,
                          pg_catalog.format('Tâche %s absente ou désactivée', v_attendue.nom);
      continue;
    end if;
    select pg_catalog.max(d.start_time) into v_derniere
      from cron.job_run_details d join cron.job j on j.jobid = d.jobid
     where j.jobname = v_attendue.nom;
    if v_derniere is not null and v_derniere < pg_catalog.now() - v_attendue.retard then
      return query select pg_catalog.now(), null::int,
                          pg_catalog.format('Tâche %s : aucune exécution depuis le %s', v_attendue.nom,
                                            pg_catalog.to_char(v_derniere at time zone 'Europe/Paris', 'DD/MM/YYYY à HH24:MI'));
    end if;
  end loop;
end
$$;
comment on function public.etat_planification() is
  'Admins : incidents des tâches planifiées sur 7 jours, tâches absentes ou arrêtées (bandeau rouge sous 24 heures).';

-- 4. Fonctions et colonne --------------------------------------------------------------------------------------

drop function public.pannes_du_matin();
drop function public.mon_resume();
drop function public.marquer_resume(uuid, boolean);
drop function public.resumes_du_jour();
drop function private.cron_resume();
drop function private.resume_a_envoyer(timestamptz);
drop function private.generer_rappels();
drop function private.rappeler(date);
drop function private.jalons_a_rappeler(date);

revoke execute on function private.aujourdhui() from service_role;

delete from private.resumes_envoyes where vide;   -- jours sans rien à lire : aucun mail n'était parti
alter table private.resumes_envoyes drop column vide;

-- 5. Contrôle final ------------------------------------------------------------------------------------------

do $$
declare
  v_restes text;
begin
  select pg_catalog.string_agg(x.objet, ', ' order by x.objet)
    into v_restes
    from (
      select pg_catalog.format('fonction %s', f) as objet
        from pg_catalog.unnest(array['private.jalons_a_rappeler(date)', 'private.rappeler(date)', 'private.generer_rappels()',
                                     'private.resume_a_envoyer(timestamptz)', 'private.cron_resume()', 'public.resumes_du_jour()',
                                     'public.marquer_resume(uuid, boolean)', 'public.mon_resume()', 'public.pannes_du_matin()']) as f
       where pg_catalog.to_regprocedure(f) is not null
      union all
      select 'colonne resumes_envoyes.vide'
       where exists (select 1 from pg_catalog.pg_attribute a where a.attrelid = 'private.resumes_envoyes'::pg_catalog.regclass
                                                               and a.attname = 'vide' and not a.attisdropped)
    ) as x;
  if pg_catalog.to_regclass('cron.job') is not null then
    execute $q$select pg_catalog.concat_ws(', ', $1, pg_catalog.string_agg('tâche ' || jobname, ', ' order by jobname))
                 from cron.job where jobname in ('capsul-rappels', 'capsul-resume')$q$
       into v_restes using v_restes;
    v_restes := nullif(v_restes, '');
  end if;
  if v_restes is not null then
    raise exception 'annulation_rappels annulée : contrôle final en échec (%). Rien n''a été changé.', v_restes;
  end if;
end $$;
