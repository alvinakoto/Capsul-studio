-- Annulation de la migration v2_alertes (remettre une notification en non lue, notifications qui disent de quelles tâches il
-- s'agit). À appliquer par apply_migration sous le nom annulation_alertes. Ce fichier porte la version de la migration qu'il
-- annule ; il la suit quand elle prend sa version de production (git mv, voir le README de ce dossier, section 22).
--
-- Quand s'en servir : les alertes posent un problème et aucune migration corrective ne peut passer à temps. Elle passe avant
-- annulation_rappels, annulation_taches et annulation_fil_notifications, dont elle remet les fonctions dans leur version.
--
-- Ce qui est perdu : rien. Les notifications gardent la liste de leurs tâches (donnees.taches), que l'application sait lire
-- avec ou sans la migration ; les suivantes n'en donnent plus que le nombre. Une notification remise en non lue le reste
-- jusqu'à ce qu'on l'ouvre. L'application n'a rien à changer d'abord : « Marquer comme non lue » dit que ce n'est pas passé.
--
-- Garde-fous : le script s'arrête sur un message clair, sans rien changer, s'il est joué une seconde fois, si l'une des trois
-- annulations citées plus haut est déjà passée, ou si une autre fonction de public ou de private se sert du lot de tâches
-- (capsul.taches_lot). Quatre fonctions remplacées, rien d'autre : aucune table, aucune policy, aucun droit.

set local lock_timeout = '5s';
set local transaction_timeout = '6s';

do $$
declare
  v_objets text;
begin
  if pg_catalog.to_regprocedure('private.notifications_avant()') is null or pg_catalog.to_regprocedure('private.taches_apres()') is null
     or pg_catalog.to_regprocedure('private.notifier_taches(uuid, uuid, uuid[])') is null or pg_catalog.to_regprocedure('private.rappeler(date)') is null then
    raise exception 'annulation_alertes refusée : annulation_rappels, annulation_taches ou annulation_fil_notifications est déjà passée. Rien n''a été changé.';
  end if;
  if not exists (select 1 from pg_catalog.pg_proc p
                  where p.oid = 'private.notifier_taches(uuid, uuid, uuid[])'::pg_catalog.regprocedure and p.prosrc ~ 'capsul\.taches_lot') then
    raise exception 'annulation_alertes refusée : private.notifier_taches ne connaît pas le lot de tâches (migration jamais appliquée, ou déjà annulée). Rien n''a été changé.';
  end if;
  select pg_catalog.string_agg(p.oid::pg_catalog.regprocedure::text, ', ' order by p.oid::pg_catalog.regprocedure::text)
    into v_objets
    from pg_catalog.pg_proc p
   where p.pronamespace in ('public'::pg_catalog.regnamespace, 'private'::pg_catalog.regnamespace)
     and p.prosrc ~ 'capsul\.taches_lot'
     and p.oid not in ('private.taches_apres()'::pg_catalog.regprocedure, 'private.notifier_taches(uuid, uuid, uuid[])'::pg_catalog.regprocedure);
  if v_objets is not null then
    raise exception 'annulation_alertes refusée : des fonctions se servent du lot de tâches (%). Annuler d''abord la migration qui les a créées. Rien n''a été changé.', v_objets;
  end if;
end $$;

-- Version de v2_fil_notifications
create or replace function private.notifications_avant() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user = 'authenticated' then
    new.lue_le := case when old.lue_le is not null then old.lue_le
                       when new.lue_le is not null then pg_catalog.now() end;
  end if;
  return new;
end
$$;
comment on function private.notifications_avant() is
  'Trigger b_notifications_avant : lue_le posée par la base depuis l''application, et définitive.';

-- Versions de v2_taches
create or replace function private.notifier_taches(p_client uuid, p_op uuid, p_assignes uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r record;
begin
  for r in select a.id, pg_catalog.count(*) as nb from pg_catalog.unnest(p_assignes) as a(id)
            where a.id is not null group by a.id loop
    perform private.notifier(array[r.id], 'taches_etape', p_client, p_op, null, null,
      pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object('nb', r.nb, 'auteur', auth.uid())),
      case when p_op is not null then '/operations/' || p_op || '?onglet=a-faire' else '/clients/' || p_client end,
      'rapide', 'taches_etape:' || pg_catalog.gen_random_uuid());
  end loop;
end
$$;
comment on function private.notifier_taches(uuid, uuid, uuid[]) is
  'Tâches créées ou reçues en lot : une notification par personne, avec leur nombre.';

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
  -- Confiée par quelqu'un d'autre (notifier écarte l'auteur) ; en lot, notifier_taches s'en charge
  if new.statut = 'a_faire' and new.assigne_id is not null
     and (tg_op = 'INSERT' or new.assigne_id is distinct from old.assigne_id)
     and coalesce(pg_catalog.current_setting('capsul.taches', true), '') <> 'generation' then
    perform private.notifier(array[new.assigne_id], 'tache_attribuee', new.client_id, new.operation_id, new.id, null,
      pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object('auteur', auth.uid(), 'titre', new.titre)),
      case when new.operation_id is not null then '/operations/' || new.operation_id
           else '/clients/' || new.client_id end || '?tache=' || new.id,
      'rapide', 'tache_attribuee:' || new.id || ':' || pg_catalog.pg_current_xact_id()::text);
  end if;
  return null;
end
$$;
comment on function private.taches_apres() is
  'Trigger c_taches_apres : événement tache_creee, notification d''attribution, notification devenue sans objet effacée.';

-- Version de v2_rappels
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
