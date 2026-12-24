-- Rappels et mail du matin (sprint 4, spécification docs/v2/phase-1.md, section 6 ; plan validé par Alvin le
-- 23 décembre 2026, docs/v2/sprint-4/README.md).
--
-- Objet :
--   1. private.generer_rappels(), chaque heure de 6 h à 21 h à Paris :
--      - tâches en retard ou du jour : une notification par personne et par jour (taches_du_jour), hors opérations en
--        standby ou abandonnées ;
--      - jalons d'une opération en cours : condition de prêt à 21, 7 et 2 jours tant que l'accord n'est pas saisi (le
--        référent et les admins), acte à 14 jours (référent), début des travaux à 2 (référent et responsable travaux),
--        livraison à 7 (référent et déco). Des seuils franchis, pas des dates exactes : une date saisie tard prévient
--        tout de suite, un passage manqué se rattrape, une date déplacée donne de nouveaux rappels ;
--      - un rappel encore non lu qui n'est plus vrai (jalon passé, date déplacée, accord obtenu, seuil suivant
--        atteint, tâches d'un autre jour) est retiré : la liste ne garde que ce qui vaut aujourd'hui ;
--      - tout part dans le mail du matin, sauf la condition de prêt à 2 jours, en mail rapide ;
--   2. mail du matin (route /api/cron/resume, clé de service) : une fois par personne et par jour, du lundi au
--      vendredi à partir de 7 h 30. private.resumes_envoyes dit qui l'a eu, ou qui n'avait rien à lire (vide) ; un
--      échec se retente à l'heure suivante, jusqu'à midi. public.mon_resume() dit à chacun si le sien est parti ;
--   3. tâches planifiées capsul-rappels (chaque heure) et capsul-resume (5 h 30 à 9 h 30 UTC, du lundi au vendredi),
--      surveillées comme les autres : capsul-controle note leurs échecs, public.etat_planification() leur absence.
--
-- Effet sur l'application en service : aucun. Les tables du suivi sont vides en production, et la route ne répond rien
-- tant que SUIVI_ACTIF est éteint. etat_planification est remplacée par sa version de v2_planification, avec les deux
-- tâches en plus.
--
-- Prérequis : v2_taches et v2_planification. À appliquer dans une seule transaction (apply_migration le fait). Bornes
-- en tête, comme les autres migrations : 5 s pour chaque attente d'un verrou, 6 s pour toute la migration. En cas
-- d'attente, la migration s'annule sans rien changer et se relance. Aucune policy.
--
-- Annulation : supabase/retour_arriere/ (même nom de fichier), sous le nom annulation_rappels.

set local lock_timeout = '5s';
set local transaction_timeout = '6s';

-- 0. Prérequis -----------------------------------------------------------------------------------------------

do $$
begin
  if pg_catalog.to_regprocedure('private.generer_taches(uuid, int, int)') is null
     or pg_catalog.to_regprocedure('private.appeler_route(text)') is null then
    raise exception 'v2_rappels annulée : prérequis absents (v2_taches et v2_planification). Rien n''a été changé.';
  end if;
end $$;

-- 1. Rappels --------------------------------------------------------------------------------------------------

-- Jalons à rappeler un jour donné : le seuil le plus proche déjà franchi, et qui prévenir. Une date ne se rappelle
-- que tant que l'étape en cours s'en sert (mêmes règles que l'échéance d'un dossier, prochaineEcheance).
create or replace function private.jalons_a_rappeler(p_jour date)
returns table (operation_id uuid, client_id uuid, jalon text, date_jalon date, seuil int, destinataires uuid[])
language sql stable security definer set search_path = '' as $$
  select o.id, o.client_id, j.jalon, j.date_jalon, s.seuil,
         array[o.charge_id] || case j.avec
           when 'admins' then array(select u.id from public.users u where u.role = 'admin')
           else array(select m.user_id from public.operation_membres m where m.operation_id = o.id and m.role = j.avec) end
    from public.operations o
   cross join lateral (select private.rang_etape(o.etape) as rang) as e
   cross join lateral (values
     ('limite_pret', o.date_limite_pret, array[21, 7, 2], 'admins',
      e.rang <= private.rang_etape('compromis') and o.date_accord_pret is null and coalesce(o.financement_mode, '') <> 'comptant'),
     ('acte', o.date_acte_prevue, array[14], 'charge', e.rang <= private.rang_etape('compromis') and o.date_acte is null),
     ('debut_travaux', o.date_debut_travaux, array[2], 'travaux', e.rang < private.rang_etape('travaux')),
     ('livraison', o.date_livraison_prevue, array[7], 'deco',
      e.rang between private.rang_etape('travaux') and private.rang_etape('decoration') and o.date_livraison is null)
   ) as j(jalon, date_jalon, seuils, avec, utile)
   cross join lateral (select pg_catalog.min(x) as seuil from pg_catalog.unnest(j.seuils) as x
                        where j.date_jalon - p_jour <= x) as s
   where o.statut = 'en_cours' and j.utile and j.date_jalon >= p_jour and s.seuil is not null
$$;
comment on function private.jalons_a_rappeler(date) is
  'Jalons d''opérations à rappeler un jour donné (prêt, acte, début des travaux, livraison) : seuil franchi et destinataires.';

-- Rappels d'un jour. Rejouable : la clé contient le jour, ou le jalon, sa date et le seuil.
create or replace function private.rappeler(p_jour date) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r record;
begin
  -- Non lus, et plus vrais aujourd'hui
  with actuels as materialized (select * from private.jalons_a_rappeler(p_jour))
  delete from public.notifications n
   where n.lue_le is null
     and ((n.type = 'taches_du_jour' and n.donnees->>'jour' is distinct from p_jour::text)
       or (n.type = 'echeance' and not exists (
             select 1 from actuels j
              where j.operation_id = n.operation_id and j.jalon = n.donnees->>'jalon'
                and j.date_jalon::text = n.donnees->>'date' and j.seuil::text = n.donnees->>'seuil')));

  for r in select t.assigne_id, pg_catalog.count(*) as nb, pg_catalog.count(*) filter (where t.echeance < p_jour) as retard
             from public.taches t
             left join public.operations o on o.id = t.operation_id
            where t.statut = 'a_faire' and t.echeance <= p_jour and t.assigne_id is not null
              and coalesce(o.statut, 'en_cours') not in ('standby', 'abandonnee')
            group by t.assigne_id loop
    perform private.notifier(array[r.assigne_id], 'taches_du_jour', null, null, null, null,
      pg_catalog.jsonb_build_object('nb', r.nb, 'retard', r.retard, 'jour', p_jour),
      '/aujourdhui', 'resume', 'taches_du_jour:' || p_jour);
  end loop;

  for r in select * from private.jalons_a_rappeler(p_jour) loop
    perform private.notifier(r.destinataires, 'echeance', r.client_id, r.operation_id, null, null,
      pg_catalog.jsonb_build_object('jalon', r.jalon, 'date', r.date_jalon, 'seuil', r.seuil),
      '/operations/' || r.operation_id,
      case when r.jalon = 'limite_pret' and r.seuil = 2 then 'rapide' else 'resume' end,
      'echeance:' || r.jalon || ':' || r.operation_id || ':' || r.date_jalon || ':j' || r.seuil);
  end loop;
end
$$;
comment on function private.rappeler(date) is
  'Rappels d''un jour : tâches en retard ou du jour, jalons d''opérations. Retire ceux qui ne sont plus vrais. Rejouable.';

-- capsul-rappels : de 6 h à 21 h à Paris
create or replace function private.generer_rappels() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if pg_catalog.date_part('hour', pg_catalog.now() at time zone 'Europe/Paris') between 6 and 20 then
    perform private.rappeler(private.aujourdhui());
  end if;
end
$$;
comment on function private.generer_rappels() is
  'Tâche capsul-rappels : rappels du jour, de 6 h à 21 h à Paris.';

-- 2. Mail du matin --------------------------------------------------------------------------------------------

alter table private.resumes_envoyes add column vide boolean not null default false;
comment on column private.resumes_envoyes.vide is 'Vrai : rien à dire ce jour-là, aucun mail n''est parti.';

-- Du lundi au vendredi, de 7 h 30 à midi à Paris, tant qu'il reste quelqu'un à servir
create or replace function private.resume_a_envoyer(p_instant timestamptz) returns boolean
language sql stable security definer set search_path = '' as $$
  select pg_catalog.date_part('isodow', l.local) < 6 and l.local::time >= time '07:30' and l.local::time < time '12:00'
     and exists (select 1 from public.users u
                  where u.actif and not exists (select 1 from private.resumes_envoyes r
                                                 where r.user_id = u.id and r.jour = l.local::date))
    from (select p_instant at time zone 'Europe/Paris' as local) as l
$$;
comment on function private.resume_a_envoyer(timestamptz) is
  'Vrai du lundi au vendredi, de 7 h 30 à midi à Paris, tant qu''un compte actif n''a pas été servi ce jour-là.';

create or replace function private.cron_resume() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if private.resume_a_envoyer(pg_catalog.now()) then
    perform private.appeler_route('/api/cron/resume');
  end if;
end
$$;
comment on function private.cron_resume() is
  'Tâche capsul-resume : appelle la route du mail du matin tant qu''il reste quelqu''un à servir.';

-- Déjà servis aujourd'hui (route, clé de service)
create or replace function public.resumes_du_jour() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select r.user_id from private.resumes_envoyes r where r.jour = private.aujourdhui()
$$;
comment on function public.resumes_du_jour() is 'Mail du matin : comptes déjà servis aujourd''hui. Clé de service.';

-- Mail parti, ou rien à dire. Ses rappels du jour sont notés partis par mail.
create or replace function public.marquer_resume(p_user uuid, p_vide boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into private.resumes_envoyes (user_id, jour, vide)
  values (p_user, private.aujourdhui(), coalesce(p_vide, false))
  on conflict (user_id, jour) do nothing;
  if not coalesce(p_vide, false) then
    update public.notifications
       set email_envoye_le = pg_catalog.now()
     where destinataire_id = p_user and email_mode = 'resume' and email_envoye_le is null;
  end if;
end
$$;
comment on function public.marquer_resume(uuid, boolean) is
  'Mail du matin : note l''envoi du jour, ou qu''il n''y avait rien à dire. Clé de service.';

-- Le mien, aujourd'hui (écran Notifications)
create or replace function public.mon_resume() returns table (envoye_le timestamptz, vide boolean)
language sql stable security definer set search_path = '' as $$
  select r.envoye_le, r.vide from private.resumes_envoyes r
   where r.user_id = (select auth.uid()) and r.jour = private.aujourdhui()
$$;
comment on function public.mon_resume() is 'Mail du matin du compte connecté : parti aujourd''hui, ou rien à dire.';

-- Partie des admins, le lundi : mails rapides abandonnés après 5 essais et incidents des tâches planifiées, sur 7 jours
create or replace function public.pannes_du_matin() returns table (mails_en_echec int, incidents int)
language plpgsql stable security definer set search_path = '' as $$
begin
  if (select auth.uid()) is not null and not private.is_admin() then
    raise exception 'acces_refuse' using errcode = '42501';
  end if;
  return query
  select (select pg_catalog.count(*)::int from public.notifications n
           where n.email_mode = 'rapide' and n.email_envoye_le is null and n.email_tentatives >= 5
             and n.created_at > pg_catalog.now() - interval '7 days'),
         (select pg_catalog.count(*)::int from private.journal_cron j
           where j.created_at > pg_catalog.now() - interval '7 days');
end
$$;
comment on function public.pannes_du_matin() is
  'Admins et clé de service : mails rapides abandonnés et incidents des tâches planifiées sur 7 jours.';

-- 3. État des tâches planifiées ---------------------------------------------------------------------------------

-- Version de v2_planification, à l'identique, plus capsul-rappels et capsul-resume (aucun passage du vendredi 9 h 30
-- au lundi 5 h 30 UTC : 68 heures).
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
                                        ('capsul-rappels', interval '2 hours'),
                                        ('capsul-resume', interval '72 hours'),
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

-- 4. Planification (base de pg_cron seulement) ----------------------------------------------------------------

do $$
begin
  if pg_catalog.to_regclass('cron.job') is null then
    raise notice 'v2_rappels : pg_cron absent (banc local), capsul-rappels et capsul-resume omises.';
    return;
  end if;
  -- cron.schedule met à jour une tâche du même nom : rejouable. Heures en UTC ; les fonctions vérifient celle de Paris.
  perform cron.schedule('capsul-rappels', '5 * * * *', 'select private.generer_rappels()');
  perform cron.schedule('capsul-resume', '30 5-9 * * 1-5', 'select private.cron_resume()');
end $$;

-- 5. Droits d'exécution ------------------------------------------------------------------------------------------

revoke all on function private.jalons_a_rappeler(date), private.rappeler(date), private.generer_rappels(),
  private.resume_a_envoyer(timestamptz), private.cron_resume(), public.resumes_du_jour(), public.marquer_resume(uuid, boolean),
  public.mon_resume(), public.pannes_du_matin()
  from public, anon, authenticated, service_role;
grant execute on function public.resumes_du_jour(), public.marquer_resume(uuid, boolean), public.pannes_du_matin() to service_role;
grant execute on function public.mon_resume(), public.pannes_du_matin() to authenticated;
-- etat_planification garde ses droits (create or replace les conserve).
-- La route lit operations_tableau avec la clé de service, et la vue appelle cette fonction (security_invoker).
grant execute on function private.aujourdhui() to service_role;

-- 6. Contrôle final ------------------------------------------------------------------------------------------------

do $$
declare
  v_manquants text;
begin
  select pg_catalog.string_agg(x.objet, ', ' order by x.objet)
    into v_manquants
    from (
      select pg_catalog.format('exécution de %s par %s', f, r) as objet
        from pg_catalog.unnest(array['private.jalons_a_rappeler(date)', 'private.rappeler(date)', 'private.generer_rappels()',
                                     'private.resume_a_envoyer(timestamptz)', 'private.cron_resume()']) as f
       cross join pg_catalog.unnest(array['anon', 'authenticated', 'service_role']) as r
       where pg_catalog.has_function_privilege(r, f, 'execute')
      union all
      select pg_catalog.format('exécution de %s par %s', f, r)
        from pg_catalog.unnest(array['public.resumes_du_jour()', 'public.marquer_resume(uuid, boolean)']) as f
       cross join pg_catalog.unnest(array['anon', 'authenticated']) as r
       where pg_catalog.has_function_privilege(r, f, 'execute')
      union all
      select pg_catalog.format('exécution de %s par anon', f)
        from pg_catalog.unnest(array['public.mon_resume()', 'public.pannes_du_matin()', 'public.etat_planification()']) as f
       where pg_catalog.has_function_privilege('anon', f, 'execute')
      union all
      select 'exécution de private.aujourdhui par service_role'
       where not pg_catalog.has_function_privilege('service_role', 'private.aujourdhui()', 'execute')
      union all
      select pg_catalog.format('droit de %s sur private.resumes_envoyes', r)
        from pg_catalog.unnest(array['anon', 'authenticated', 'service_role']) as r
       where pg_catalog.has_table_privilege(r, 'private.resumes_envoyes', 'select')
    ) as x;
  if pg_catalog.to_regclass('cron.job') is not null then
    select pg_catalog.concat_ws(', ', v_manquants, pg_catalog.string_agg(pg_catalog.format('tâche %s', t), ', ' order by t))
      into v_manquants
      from pg_catalog.unnest(array['capsul-rappels', 'capsul-resume']) as t
     where not exists (select 1 from cron.job j where j.jobname = t and j.active);
    v_manquants := nullif(v_manquants, '');
  end if;
  if v_manquants is not null then
    raise exception 'v2_rappels annulée : contrôle final en échec (%). Rien n''a été changé.', v_manquants;
  end if;
end $$;
