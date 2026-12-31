-- Alertes complètes (demande d'Alvin, 31 décembre 2026 ; docs/v2/sprint-3/README.md, section 7) : une notification dit
-- d'elle-même ce qui arrive, et chacun peut la remettre en non lue.
--
-- Objet :
--   1. « Marquer comme non lue » : depuis l'application, lue_le revient à vide sur ses propres notifications. L'heure de
--      lecture reste posée par la base, et déjà lue, elle ne bouge pas. La policy et le droit de colonne ne changent pas
--      (chacun les siennes, lue_le seulement). Une notification remise en non lue a été vue : si son mail rapide n'est pas
--      encore parti, il ne part plus ;
--   2. les notifications de tâches disent lesquelles : tache_attribuee (une tâche confiée), taches_etape (créées ou reçues
--      en lot) et taches_du_jour portent les identifiants de leurs tâches (donnees.taches, les plus pressées d'abord, 20 au
--      plus). Leur titre, leur date et leur état se lisent au moment de l'affichage ou de l'envoi : une tâche renommée,
--      décalée ou faite depuis se dit comme elle est, et aucun nom de dossier n'est recopié ici.
--      - private.taches_apres retient les tâches confiées par un lot (capsul.taches_lot, le temps de la transaction) ;
--      - private.notifier_taches les range par personne, puis vide le lot : deux lots d'une même transaction ne se mêlent
--        pas, et une tâche seulement recalculée n'y est jamais ;
--      - private.rappeler prend celles qu'elle compte.
-- Les autres notifications portent déjà de quoi tout dire (jalon et date, étape avant et après, qui a rejoint) : seuls les
-- textes de l'application changent (lib/data/notifications.ts).
--
-- Effet sur l'application en service : aucun. Les notifications ne servent qu'aux écrans du suivi, derrière SUIVI_ACTIF,
-- et leur table est vide en production. Un écran d'avant ignore donnees.taches ; l'écran d'après, sans cette migration, ne
-- donne que le nombre des tâches et dit que « non lue » n'a pas pu être enregistré.
--
-- Prérequis : v2_fil_notifications, v2_taches et v2_rappels. À appliquer dans une seule transaction (apply_migration le
-- fait). Bornes en tête, comme les autres migrations : 5 s pour chaque attente d'un verrou, 6 s en tout. Quatre fonctions
-- remplacées, rien d'autre : aucune table, aucune policy, aucun droit.
--
-- Annulation : supabase/retour_arriere/ (même nom de fichier), sous le nom annulation_alertes.

set local lock_timeout = '5s';
set local transaction_timeout = '6s';

-- 0. Prérequis -----------------------------------------------------------------------------------------------

do $$
begin
  if pg_catalog.to_regprocedure('private.notifications_avant()') is null
     or pg_catalog.to_regprocedure('private.taches_apres()') is null
     or pg_catalog.to_regprocedure('private.notifier_taches(uuid, uuid, uuid[])') is null
     or pg_catalog.to_regprocedure('private.rappeler(date)') is null then
    raise exception 'v2_alertes annulée : prérequis absents (v2_fil_notifications, v2_taches et v2_rappels). Rien n''a été changé.';
  end if;
end $$;

-- 1. Lue, puis non lue -----------------------------------------------------------------------------------------

-- Version de v2_fil_notifications, où une notification lue le restait
create or replace function private.notifications_avant() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user = 'authenticated' then
    if new.lue_le is not null then
      new.lue_le := coalesce(old.lue_le, pg_catalog.now());
    elsif old.lue_le is not null and new.email_mode = 'rapide' and new.email_envoye_le is null then
      new.email_mode := 'aucun';   -- remise en non lue : elle a été vue, aucun mail ne part plus
    end if;
  end if;
  return new;
end
$$;
comment on function private.notifications_avant() is
  'Trigger b_notifications_avant : lue_le posée par la base depuis l''application ; remise en non lue, sans mail rapide.';

-- 2. De quelles tâches il s'agit ---------------------------------------------------------------------------------

-- Version de v2_taches, plus le lot
create or replace function private.taches_apres() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if private.en_reprise() then
    return null;
  end if;
  -- « En faire une tâche » : le fil du dossier le dit
  if tg_op = 'INSERT' and new.activite_source_id is not null then
    perform private.ecrire_evenement(new.client_id, new.operation_id, 'tache_creee',
      pg_catalog.jsonb_build_object('tache_id', new.id, 'titre', new.titre, 'assigne', new.assigne_id));
  end if;
  -- Traitée, ou confiée à quelqu'un d'autre : la notification encore non lue n'a plus d'objet, aucun mail ne part
  if tg_op = 'UPDATE' and (new.statut <> 'a_faire' or new.assigne_id is distinct from old.assigne_id) then
    delete from public.notifications n
     where n.tache_id = new.id and n.lue_le is null and n.email_envoye_le is null;
  end if;
  if new.statut = 'a_faire' and new.assigne_id is not null
     and (tg_op = 'INSERT' or new.assigne_id is distinct from old.assigne_id) then
    if coalesce(pg_catalog.current_setting('capsul.taches', true), '') = 'generation' then
      -- En lot : notifier_taches, appelée juste après, n'en fait qu'une notification par personne
      perform pg_catalog.set_config('capsul.taches_lot',
        pg_catalog.concat_ws(',', nullif(pg_catalog.current_setting('capsul.taches_lot', true), ''), new.id), true);
    else
      -- Confiée par quelqu'un d'autre (notifier écarte l'auteur)
      perform private.notifier(array[new.assigne_id], 'tache_attribuee', new.client_id, new.operation_id, new.id, null,
        pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object('auteur', auth.uid(), 'titre', new.titre,
                                                                   'taches', pg_catalog.jsonb_build_array(new.id))),
        case when new.operation_id is not null then '/operations/' || new.operation_id
             else '/clients/' || new.client_id end || '?tache=' || new.id,
        'rapide', 'tache_attribuee:' || new.id || ':' || pg_catalog.pg_current_xact_id()::text);
    end if;
  end if;
  return null;
end
$$;
comment on function private.taches_apres() is
  'Trigger c_taches_apres : événement tache_creee, notification d''attribution (en lot : tâches retenues pour notifier_taches), notification devenue sans objet effacée.';

-- Version de v2_taches, plus les tâches du lot
create or replace function private.notifier_taches(p_client uuid, p_op uuid, p_assignes uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_lot uuid[] := pg_catalog.string_to_array(nullif(pg_catalog.current_setting('capsul.taches_lot', true), ''), ',')::uuid[];
  r record;
begin
  perform pg_catalog.set_config('capsul.taches_lot', '', true);
  for r in select a.id, pg_catalog.count(*) as nb from pg_catalog.unnest(p_assignes) as a(id)
            where a.id is not null group by a.id loop
    perform private.notifier(array[r.id], 'taches_etape', p_client, p_op, null, null,
      pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object('nb', r.nb, 'auteur', auth.uid(), 'taches',
        (select (pg_catalog.array_agg(t.id order by t.echeance, t.ordre, t.id))[1:20]
           from public.taches t
          where t.id = any (v_lot) and t.assigne_id = r.id and t.client_id = p_client
            and t.operation_id is not distinct from p_op))),
      case when p_op is not null then '/operations/' || p_op || '?onglet=a-faire' else '/clients/' || p_client end,
      'rapide', 'taches_etape:' || pg_catalog.gen_random_uuid());
  end loop;
end
$$;
comment on function private.notifier_taches(uuid, uuid, uuid[]) is
  'Tâches créées ou reçues en lot : une notification par personne, avec leur nombre et lesquelles.';

-- Version de v2_rappels, plus les tâches comptées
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

  for r in select t.assigne_id, pg_catalog.count(*) as nb, pg_catalog.count(*) filter (where t.echeance < p_jour) as retard,
                  (pg_catalog.array_agg(t.id order by t.echeance, t.ordre, t.id))[1:20] as taches
             from public.taches t
             left join public.operations o on o.id = t.operation_id
            where t.statut = 'a_faire' and t.echeance <= p_jour and t.assigne_id is not null
              and coalesce(o.statut, 'en_cours') not in ('standby', 'abandonnee')
            group by t.assigne_id loop
    perform private.notifier(array[r.assigne_id], 'taches_du_jour', null, null, null, null,
      pg_catalog.jsonb_build_object('nb', r.nb, 'retard', r.retard, 'jour', p_jour, 'taches', r.taches),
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
  'Rappels d''un jour : tâches en retard ou du jour (combien, et lesquelles), jalons d''opérations. Retire ceux qui ne sont plus vrais. Rejouable.';

-- 3. Contrôle final ------------------------------------------------------------------------------------------------

-- create or replace garde les droits de chaque fonction : personne ne les appelle depuis l'application.
do $$
declare
  v_objets text;
begin
  select pg_catalog.string_agg(pg_catalog.format('exécution de %s par %s', f, r), ', ')
    into v_objets
    from pg_catalog.unnest(array['private.notifications_avant()', 'private.taches_apres()', 'private.notifier_taches(uuid, uuid, uuid[])',
                                 'private.rappeler(date)']) as f
   cross join pg_catalog.unnest(array['anon', 'authenticated']) as r
   where pg_catalog.has_function_privilege(r, f, 'execute');
  if v_objets is not null then
    raise exception 'v2_alertes annulée : contrôle final en échec (%). Rien n''a été changé.', v_objets;
  end if;
  if pg_catalog.has_table_privilege('authenticated', 'public.notifications', 'update')
     or not pg_catalog.has_column_privilege('authenticated', 'public.notifications', 'lue_le', 'update')
     or pg_catalog.has_column_privilege('authenticated', 'public.notifications', 'email_mode', 'update') then
    raise exception 'v2_alertes annulée : contrôle final en échec (droits de notifications inattendus). Rien n''a été changé.';
  end if;
end $$;
