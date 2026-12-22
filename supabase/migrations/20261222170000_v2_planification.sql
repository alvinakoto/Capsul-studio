-- Tâches planifiées du sprint 3 (spécification docs/v2/phase-1.md, section 6, « Tâches planifiées » ; calendrier
-- 2.9 ; plan validé par Alvin le 22 décembre 2026).
--
-- Objet :
--   1. extensions pg_net (appels HTTP depuis la base, schéma extensions) et pg_cron (tâches planifiées, schéma
--      pg_catalog, comme le recommande Supabase). pg_cron ne s'installe que dans la base désignée par
--      cron.database_name (« postgres » en production et sur la recette) : ailleurs (banc local), l'extension et
--      les tâches sont omises avec un avis, le reste de la migration s'applique ;
--   2. private.appeler_route(chemin) : appel POST d'une route /api/cron/* de Studio, adresse et secret lus dans
--      Vault (studio_url, cron_secret ; vercel_bypass en plus sur la recette, dont les previews sont protégées par
--      Vercel), délai de 30 secondes. Chaque appel est noté (private.appels_planifies) pour que le contrôle sache
--      quelle route a répondu quoi. Un secret absent est noté dans private.journal_cron, une fois par heure ;
--   3. trois tâches planifiées (heures en UTC) :
--      - capsul-notifications (toutes les 5 minutes) : appelle /api/cron/notifications seulement s'il y a des
--        mails rapides en attente (notification rapide non lue depuis 5 minutes), de 7 h à 20 h à Paris ;
--      - capsul-controle (chaque heure, à la 20e minute) : copie dans private.journal_cron les appels qui n'ont
--        pas répondu 200 (pg_net est asynchrone : une tâche est notée réussie dès que la requête part), ceux restés
--        sans réponse, et les exécutions en échec des tâches capsul-* (cron.job_run_details) ;
--      - capsul-menage (chaque nuit, 2 h 15 UTC) : supprime les notifications lues depuis plus de 90 jours, les
--        journaux de plus de 90 jours, les appels notés de plus de 7 jours et l'historique pg_cron de plus de
--        30 jours. Les envois de documents avortés s'y ajouteront au sprint 5 ;
--   4. public.etat_planification() (admins) : incidents des 7 derniers jours, plus les tâches absentes ou qui ne
--      tournent plus (capsul-notifications depuis 30 minutes, capsul-controle depuis 2 heures). Studio affiche un
--      bandeau rouge aux admins quand un incident a moins de 24 heures ; cette alerte ne dépend pas des routes.
-- Hors de cette migration : capsul-rappels et capsul-resume (sprint 4), la partie documents de capsul-menage
-- (sprint 5).
--
-- Secrets (jamais dans ce fichier ni dans le dépôt) : posés par Alvin dans Vault, depuis l'éditeur SQL du projet
-- (select vault.create_secret('<valeur>', '<nom>')) : studio_url (adresse stable de Studio, alias de la branche
-- sur la recette), cron_secret (même valeur que la variable CRON_SECRET de Vercel), vercel_bypass (recette
-- seulement : secret « Protection Bypass for Automation » du projet Vercel). Tant qu'ils manquent, rien n'est
-- appelé et l'incident « secret manquant » s'affiche aux admins.
--
-- Effet sur l'application en service : aucun. Les tâches n'appellent que les routes du suivi ; capsul-menage ne
-- supprime rien tant que les tables sont vides (production). Aucune policy, aucun trigger.
--
-- Prérequis : v2_fil_notifications (notifications, journaux). À appliquer dans une seule transaction
-- (apply_migration le fait). Bornes en tête, comme les autres migrations : 5 s pour chaque attente d'un verrou, 6 s
-- pour toute la migration. En cas d'attente, la migration s'annule sans rien changer et se relance.
--
-- Annulation : supabase/retour_arriere/ (même nom de fichier), sous le nom annulation_planification.

set local lock_timeout = '5s';
set local transaction_timeout = '6s';

-- 0. Prérequis ------------------------------------------------------------------------------------------------

do $$
begin
  if pg_catalog.to_regprocedure('private.notifier(uuid[], text, uuid, uuid, uuid, bigint, jsonb, text, text, text)') is null
     or pg_catalog.to_regclass('private.journal_cron') is null or pg_catalog.to_regclass('private.journal_erreurs') is null then
    raise exception 'v2_planification annulée : prérequis absents (v2_fil_notifications, journaux de v2_squelette). Rien n''a été changé.';
  end if;
end $$;

-- 1. Extensions ---------------------------------------------------------------------------------------------

-- Créée seulement si elle manque (déjà là sur la recette) : sur Supabase, create extension relance le script
-- d'installation de la plateforme même quand l'extension existe.
do $$
begin
  if not exists (select 1 from pg_catalog.pg_extension where extname = 'pg_net') then
    create extension pg_net with schema extensions;
  end if;
end $$;

-- 2. Appels des routes ---------------------------------------------------------------------------------------

-- Appels faits par les tâches planifiées : la réponse (net._http_response, gardée 6 heures par pg_net) porte le
-- même identifiant ; controle_le est posé quand capsul-controle l'a examinée.
create table private.appels_planifies (
  id bigint primary key,
  chemin text not null,
  created_at timestamptz not null default now(),
  controle_le timestamptz
);
comment on table private.appels_planifies is
  'Appels HTTP des tâches planifiées (identifiant pg_net, route), examinés par capsul-controle.';
alter table private.appels_planifies enable row level security;
revoke all on table private.appels_planifies from public, anon, authenticated, service_role;

-- Incident des tâches planifiées, sans doublon dans l'heure (un secret absent n'est noté qu'une fois par heure)
create or replace function private.noter_incident(p_statut int, p_detail text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from private.journal_cron j
                  where j.detail = p_detail and j.created_at > pg_catalog.now() - interval '1 hour') then
    insert into private.journal_cron (statut, detail) values (p_statut, p_detail);
  end if;
end
$$;
comment on function private.noter_incident(int, text) is
  'Note un incident des tâches planifiées dans private.journal_cron, une fois par heure au plus.';

create or replace function private.appeler_route(p_chemin text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_url text;
  v_secret text;
  v_bypass text;
  v_entetes jsonb;
  v_id bigint;
begin
  select pg_catalog.max(s.decrypted_secret) filter (where s.name = 'studio_url'),
         pg_catalog.max(s.decrypted_secret) filter (where s.name = 'cron_secret'),
         pg_catalog.max(s.decrypted_secret) filter (where s.name = 'vercel_bypass')
    into v_url, v_secret, v_bypass
    from vault.decrypted_secrets s
   where s.name in ('studio_url', 'cron_secret', 'vercel_bypass');
  if coalesce(v_url, '') = '' or coalesce(v_secret, '') = '' then
    perform private.noter_incident(null,
      pg_catalog.format('%s non appelée : secret studio_url ou cron_secret absent de Vault', p_chemin));
    return null;
  end if;
  v_entetes := pg_catalog.jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_secret);
  if coalesce(v_bypass, '') <> '' then
    v_entetes := v_entetes || pg_catalog.jsonb_build_object('x-vercel-protection-bypass', v_bypass);
  end if;
  v_id := net.http_post(url := pg_catalog.rtrim(v_url, '/') || p_chemin, body := '{}'::jsonb, headers := v_entetes,
                        timeout_milliseconds := 30000);
  insert into private.appels_planifies (id, chemin) values (v_id, p_chemin);
  return v_id;
end
$$;
comment on function private.appeler_route(text) is
  'Appelle une route /api/cron/* de Studio (secrets lus dans Vault, délai de 30 s) et note l''appel.';

-- 3. Tâches ---------------------------------------------------------------------------------------------------

-- capsul-notifications : seulement de 7 h à 20 h à Paris, et seulement si un mail rapide attend
create or replace function private.cron_notifications() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if pg_catalog.date_part('hour', pg_catalog.now() at time zone 'Europe/Paris') not between 7 and 19 then
    return;
  end if;
  if exists (select 1
               from public.notifications n
               join public.users u on u.id = n.destinataire_id and u.actif
              where n.email_mode = 'rapide' and n.lue_le is null and n.email_envoye_le is null and n.email_tentatives < 5
                and (n.email_verrou_jusqua is null or n.email_verrou_jusqua < pg_catalog.now())
                and n.created_at <= pg_catalog.now() - interval '5 minutes') then
    perform private.appeler_route('/api/cron/notifications');
  end if;
end
$$;
comment on function private.cron_notifications() is
  'Tâche capsul-notifications : appelle la route des mails rapides s''il y en a en attente, de 7 h à 20 h à Paris.';

-- capsul-controle : les pannes deviennent visibles (pg_net note une tâche réussie dès que la requête part)
create or replace function private.cron_controle() returns void
language plpgsql security definer set search_path = '' as $$
declare
  r record;
begin
  if pg_catalog.to_regclass('net._http_response') is not null then
    -- Réponses examinées une fois : autre chose que 200 devient un incident
    for r in
      select a.id, a.chemin, x.status_code, x.timed_out, x.error_msg, x.content
        from private.appels_planifies a
        join net._http_response x on x.id = a.id
       where a.controle_le is null
    loop
      if r.status_code is distinct from 200 or coalesce(r.timed_out, false) or r.error_msg is not null then
        insert into private.journal_cron (statut, detail)
        values (r.status_code, pg_catalog.format('%s : %s (appel %s)%s', r.chemin,
                  case when coalesce(r.timed_out, false) then 'délai de 30 s dépassé'
                       when r.status_code is null then coalesce(r.error_msg, 'aucune réponse')
                       else 'HTTP ' || r.status_code end,
                  r.id,
                  case when r.content is not null and r.content ~ '\S'
                       then ' : ' || pg_catalog.left(pg_catalog.btrim(pg_catalog.regexp_replace(r.content, '\s+', ' ', 'g')), 300)
                       else '' end));
      end if;
      update private.appels_planifies set controle_le = pg_catalog.now() where id = r.id;
    end loop;
    -- Appels restés sans réponse au bout d'une heure (perdus : redémarrage, réponse expirée)
    for r in
      select a.id, a.chemin
        from private.appels_planifies a
       where a.controle_le is null and a.created_at < pg_catalog.now() - interval '1 hour'
         and not exists (select 1 from net._http_response x where x.id = a.id)
         and not exists (select 1 from net.http_request_queue q where q.id = a.id)
    loop
      insert into private.journal_cron (statut, detail)
      values (null, pg_catalog.format('%s : aucune réponse au bout d''une heure (appel %s)', r.chemin, r.id));
      update private.appels_planifies set controle_le = pg_catalog.now() where id = r.id;
    end loop;
  end if;

  -- Exécutions en échec des tâches capsul-*, une fois chacune
  if pg_catalog.to_regclass('cron.job_run_details') is not null then
    insert into private.journal_cron (statut, detail)
    select null, pg_catalog.format('%s en échec : %s (exécution %s)', j.jobname,
                                   pg_catalog.left(pg_catalog.btrim(pg_catalog.regexp_replace(coalesce(d.return_message, ''),
                                                                                        '\s+', ' ', 'g')), 300), d.runid)
      from cron.job_run_details d
      join cron.job j on j.jobid = d.jobid
     where j.jobname like 'capsul-%' and d.status = 'failed'
       and d.start_time > pg_catalog.now() - interval '1 day'
       and not exists (select 1 from private.journal_cron c
                        where c.created_at > pg_catalog.now() - interval '2 days'
                          and c.detail like '%(exécution ' || d.runid || ')');
  end if;
end
$$;
comment on function private.cron_controle() is
  'Tâche capsul-controle : appels qui n''ont pas répondu 200, appels sans réponse, tâches en échec, dans private.journal_cron.';

-- capsul-menage : rétention (spécification, section 6)
create or replace function private.cron_menage() returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.notifications where lue_le < pg_catalog.now() - interval '90 days';
  delete from private.journal_erreurs where created_at < pg_catalog.now() - interval '90 days';
  delete from private.journal_cron where created_at < pg_catalog.now() - interval '90 days';
  delete from private.appels_planifies where created_at < pg_catalog.now() - interval '7 days';
  if pg_catalog.to_regclass('cron.job_run_details') is not null then
    delete from cron.job_run_details where end_time < pg_catalog.now() - interval '30 days';
  end if;
end
$$;
comment on function private.cron_menage() is
  'Tâche capsul-menage : notifications lues et journaux de plus de 90 jours, appels de plus de 7 jours, historique pg_cron de plus de 30 jours.';

-- 4. État des tâches planifiées (admins) ------------------------------------------------------------------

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

-- 5. Planification (base de pg_cron seulement) -------------------------------------------------------------

do $$
begin
  if pg_catalog.current_setting('cron.database_name', true) is distinct from pg_catalog.current_database() then
    raise notice 'v2_planification : pg_cron ne s''installe que dans la base %, pas dans % (banc local) : extension et tâches omises.',
      coalesce(pg_catalog.current_setting('cron.database_name', true), 'désignée par cron.database_name'),
      pg_catalog.current_database();
    return;
  end if;
  -- Droits de postgres sur le schéma cron : posés par le script d'installation de la plateforme (supautils). Les
  -- accorder ici en plus empêcherait ce script de se rejouer (« dependent privileges exist »).
  if not exists (select 1 from pg_catalog.pg_extension where extname = 'pg_cron') then
    create extension pg_cron with schema pg_catalog;
  end if;
  -- cron.schedule met à jour une tâche du même nom : rejouable
  perform cron.schedule('capsul-notifications', '*/5 * * * *', 'select private.cron_notifications()');
  perform cron.schedule('capsul-controle', '20 * * * *', 'select private.cron_controle()');
  perform cron.schedule('capsul-menage', '15 2 * * *', 'select private.cron_menage()');
end $$;

-- 6. Droits d'exécution ---------------------------------------------------------------------------------------

revoke execute on function private.noter_incident(int, text), private.appeler_route(text),
  private.cron_notifications(), private.cron_controle(), private.cron_menage()
  from public, anon, authenticated;
revoke execute on function public.etat_planification() from public, anon;
grant execute on function public.etat_planification() to authenticated;

-- 7. Contrôle final -------------------------------------------------------------------------------------------

do $$
declare
  v_manquants text;
begin
  select pg_catalog.string_agg(x.objet, ', ' order by x.objet)
    into v_manquants
    from (
      select 'extension pg_net' as objet
       where not exists (select 1 from pg_catalog.pg_extension where extname = 'pg_net')
      union all
      select pg_catalog.format('exécution de %s par %s', f, r)
        from pg_catalog.unnest(array['private.appeler_route(text)', 'private.cron_notifications()',
                                     'private.cron_controle()', 'private.cron_menage()']) as f
       cross join pg_catalog.unnest(array['anon', 'authenticated', 'service_role']) as r
       where pg_catalog.has_function_privilege(r, f, 'execute')
      union all
      select 'exécution de etat_planification par anon'
       where pg_catalog.has_function_privilege('anon', 'public.etat_planification()', 'execute')
    ) as x;
  -- Tâches planifiées, dans la base de pg_cron seulement (ailleurs, le schéma cron n'existe pas)
  if pg_catalog.current_setting('cron.database_name', true) = pg_catalog.current_database() then
    select pg_catalog.concat_ws(', ', v_manquants, pg_catalog.string_agg(pg_catalog.format('tâche %s', t), ', ' order by t))
      into v_manquants
      from pg_catalog.unnest(array['capsul-notifications', 'capsul-controle', 'capsul-menage']) as t
     where not exists (select 1 from cron.job j where j.jobname = t and j.active);
    v_manquants := nullif(v_manquants, '');
  end if;
  if v_manquants is not null then
    raise exception 'v2_planification annulée : contrôle final en échec (%). Rien n''a été changé.', v_manquants;
  end if;
end $$;
