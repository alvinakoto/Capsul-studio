-- Annulation de la migration v2_fil_notifications (fil, mentions et notifications, sprint 3). À appliquer par
-- apply_migration sous le nom annulation_fil_notifications. Ce fichier porte la version de la migration qu'il
-- annule ; il la suit quand elle prend sa version de production (git mv, voir le README de ce dossier, section 12).
--
-- Quand s'en servir : les commentaires ou les notifications posent un problème en production et aucune migration
-- corrective ne peut passer à temps. Elle passe après annulation_planification (si v2_planification est appliquée)
-- et avant annulation_compromis_prevu et annulation_operations ; jouée seule, elle laisse en place les sprints 1
-- et 2.
--
-- Prérequis :
--   - la migration v2_fil_notifications appliquée ;
--   - plus aucune tâche planifiée capsul-notifications (annulation_planification passée) : la route des mails
--     rapides appellerait sinon une fonction disparue ;
--   - une version de l'application qui ne commente plus et ne lit plus les notifications (SUIVI_ACTIF éteint et
--     redéployé) : sinon commenter échoue (42501) et la cloche reste vide.
--
-- Ce qui est perdu : aucune donnée. Les commentaires et les notifications restent dans leurs tables : les
-- commentaires restent lisibles comme le reste du fil mais ne se modifient plus, les notifications ne se lisent
-- plus par l'API (RLS sans policy, comme avant la migration). Disparaissent : 4 policies, 4 triggers,
-- private.notifier, private.mentions_de, private.client_de_operation, les fonctions des triggers du fil et des
-- notifications, reserver_notifications_email, marquer_notifications_email, et la publication en temps réel des
-- deux tables. Reviennent à leur état d'avant : private.operations_apres (version de v2_compromis_prevu),
-- private.membres_apres (version de v2_operations) et les droits de table d'activites pour authenticated.
--
-- Garde-fous : le script s'arrête sur un message clair, sans rien changer :
--   - s'il est joué une seconde fois, ou sur une base où la migration n'est pas appliquée ;
--   - si annulation_compromis_prevu ou annulation_operations est déjà passée (fonctions ou colonne absentes) :
--     l'ordre des annulations n'est pas respecté ;
--   - si v2_planification est encore appliquée, ou si la tâche planifiée capsul-notifications existe encore
--     (annulation_planification à faire d'abord) ;
--   - si une fonction de public ou de private, autre que celles que ce script remplace ou supprime, cite dans son
--     corps une fonction qu'il supprime (migration plus récente, sprint 4 par exemple) ;
--   - si un trigger, autre que ceux de cette migration, appelle private.client_de_operation (tâches, documents ou
--     mails des sprints 4 et 5).
--   Ce qu'il ne voit pas : une fonction d'un autre schéma qui citerait ces fonctions, un appel extérieur.
--
-- Application (README, sections 3 et 14) : apply_migration, nom annulation_fil_notifications, texte de ce fichier
-- à l'identique, en rôle postgres et dans une seule transaction ; puis copier ce fichier dans supabase/migrations/
-- sous la version donnée par la production. Bornes en tête : 5 s par attente de verrou, 6 s en tout ; les drop
-- policy de postgres verrouillent aussi auth, storage et realtime (supautils 3.4.0) ; drop trigger et alter
-- publication verrouillent un instant activites et notifications. Heure creuse.

set local lock_timeout = '5s';
set local transaction_timeout = '6s';

-- 1. Garde-fous ----------------------------------------------------------------------------------------------

do $$
declare
  v_objets text;
  v_commentaires bigint;
  v_notifications bigint;
begin
  if pg_catalog.to_regprocedure('private.notifier(uuid[], text, uuid, uuid, uuid, bigint, jsonb, text, text, text)') is null
     or not exists (select 1 from pg_catalog.pg_policies where schemaname = 'public' and policyname = 'activites_commenter') then
    raise exception 'annulation_fil_notifications refusée : private.notifier ou la policy activites_commenter n''existe pas (migration jamais appliquée, ou déjà annulée). Rien n''a été changé.';
  end if;
  if pg_catalog.to_regprocedure('private.operations_apres()') is null
     or pg_catalog.to_regprocedure('private.membres_apres()') is null
     or pg_catalog.to_regprocedure('private.ecrire_evenement(uuid, uuid, text, jsonb)') is null
     or not exists (select 1 from pg_catalog.pg_attribute a
                     where a.attrelid = 'public.operations'::pg_catalog.regclass and a.attname = 'date_compromis_prevue'
                       and not a.attisdropped) then
    raise exception 'annulation_fil_notifications refusée : annulation_compromis_prevu ou annulation_operations est déjà passée (fonctions des opérations ou colonne date_compromis_prevue absentes). Cette annulation passe avant elles : réappliquer les migrations annulées, ou retirer le fil par une migration corrective. Rien n''a été changé.';
  end if;
  if pg_catalog.to_regprocedure('private.cron_notifications()') is not null then
    raise exception 'annulation_fil_notifications refusée : v2_planification est encore appliquée (private.cron_notifications existe). Appliquer d''abord annulation_planification. Rien n''a été changé.';
  end if;
  if pg_catalog.to_regclass('cron.job') is not null then
    execute 'select pg_catalog.string_agg(jobname, '', '' order by jobname) from cron.job where jobname = ''capsul-notifications'''
       into v_objets;
    if v_objets is not null then
      raise exception 'annulation_fil_notifications refusée : la tâche planifiée capsul-notifications existe encore (elle appelle la route des mails rapides, qui se sert de reserver_notifications_email). Appliquer d''abord annulation_planification. Rien n''a été changé.';
    end if;
  end if;

  -- Fonctions qui citent ce que le script supprime, en dehors de celles qu'il remplace ou supprime
  select pg_catalog.string_agg(p.oid::pg_catalog.regprocedure::text, ', ' order by p.oid::pg_catalog.regprocedure::text)
    into v_objets
    from pg_catalog.pg_proc p
   where p.pronamespace in ('public'::pg_catalog.regnamespace, 'private'::pg_catalog.regnamespace)
     and p.prosrc ~ '(notifier|mentions_de|client_de_operation|activites_avant|activites_apres|notifications_avant|reserver_notifications_email|marquer_notifications_email)'
     and p.oid not in (select f.oid from pg_catalog.unnest(array[
           pg_catalog.to_regprocedure('private.notifier(uuid[], text, uuid, uuid, uuid, bigint, jsonb, text, text, text)'),
           pg_catalog.to_regprocedure('private.mentions_de(text, uuid)'), pg_catalog.to_regprocedure('private.client_de_operation()'),
           pg_catalog.to_regprocedure('private.activites_avant()'), pg_catalog.to_regprocedure('private.activites_apres()'),
           pg_catalog.to_regprocedure('private.notifications_avant()'), pg_catalog.to_regprocedure('private.operations_apres()'),
           pg_catalog.to_regprocedure('private.membres_apres()'),
           pg_catalog.to_regprocedure('public.reserver_notifications_email(int)'),
           pg_catalog.to_regprocedure('public.marquer_notifications_email(bigint[], boolean)')]) as f(oid)
                        where f.oid is not null);
  if v_objets is not null then
    raise exception 'annulation_fil_notifications refusée : des fonctions se servent du fil ou des notifications (%). Annuler d''abord la migration qui les a créées. Rien n''a été changé.', v_objets;
  end if;

  -- Triggers qui appellent nos fonctions, en dehors des quatre de cette migration
  select pg_catalog.string_agg(pg_catalog.format('%s.%s', t.tgrelid::pg_catalog.regclass, t.tgname), ', '
                               order by pg_catalog.format('%s.%s', t.tgrelid::pg_catalog.regclass, t.tgname))
    into v_objets
    from pg_catalog.pg_trigger t
   where not t.tgisinternal
     and t.tgfoid in (pg_catalog.to_regprocedure('private.client_de_operation()'), pg_catalog.to_regprocedure('private.activites_avant()'),
                      pg_catalog.to_regprocedure('private.activites_apres()'), pg_catalog.to_regprocedure('private.notifications_avant()'))
     and (t.tgrelid, t.tgname) not in (('public.activites'::pg_catalog.regclass, 'a_client'),
                                       ('public.activites'::pg_catalog.regclass, 'b_activites_avant'),
                                       ('public.activites'::pg_catalog.regclass, 'c_activites_apres'),
                                       ('public.notifications'::pg_catalog.regclass, 'b_notifications_avant'));
  if v_objets is not null then
    raise exception 'annulation_fil_notifications refusée : des triggers se servent des fonctions du fil (%). Annuler d''abord la migration qui les a créés. Rien n''a été changé.', v_objets;
  end if;

  select pg_catalog.count(*) into v_commentaires from public.activites where type = 'commentaire';
  select pg_catalog.count(*) into v_notifications from public.notifications;
  raise notice 'annulation_fil_notifications : % commentaire(s) et % notification(s) restent en base.', v_commentaires, v_notifications;
end $$;

-- 2. Triggers et policies ------------------------------------------------------------------------------------

drop trigger c_activites_apres on public.activites;
drop trigger b_activites_avant on public.activites;
drop trigger a_client on public.activites;
drop trigger b_notifications_avant on public.notifications;

drop policy activites_commenter on public.activites;
drop policy activites_mes_commentaires on public.activites;
drop policy notifications_lire on public.notifications;
drop policy notifications_marquer_lue on public.notifications;

-- Droits de table d'avant (v2_squelette : tous les droits sur activites, la RLS filtre) ; ceux de notifications
-- n'ont pas changé.
revoke insert, update on public.activites from authenticated;
grant insert, update on public.activites to authenticated;

-- 3. Temps réel ----------------------------------------------------------------------------------------------

do $$
declare
  v_table text;
begin
  foreach v_table in array array['notifications', 'activites'] loop
    if exists (select 1 from pg_catalog.pg_publication_tables
                where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = v_table) then
      execute pg_catalog.format('alter publication supabase_realtime drop table public.%I', v_table);
    end if;
  end loop;
end $$;

-- 4. Fonctions des opérations d'avant (sans notification) -----------------------------------------------------

-- Version de v2_compromis_prevu
create or replace function private.operations_apres() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_deco uuid;
  v_modifs jsonb;
begin
  -- 1. Le référent est toujours intervenant « charge » ; l'ancien passe « suivi » (avant l'insertion, pour
  --    l'index unique) et ses tâches « chargé » ouvertes passent au nouveau. Aussi pendant la reprise.
  if tg_op = 'UPDATE' and old.charge_id is not null and new.charge_id is distinct from old.charge_id then
    update public.operation_membres set role = 'suivi'
     where operation_id = new.id and user_id = old.charge_id and role = 'charge';
    if new.charge_id is not null then
      update public.taches set assigne_id = new.charge_id
       where operation_id = new.id and role_cible = 'charge' and statut = 'a_faire' and assigne_id = old.charge_id;
    end if;
  end if;
  if new.charge_id is not null and (tg_op = 'INSERT' or new.charge_id is distinct from old.charge_id) then
    insert into public.operation_membres (operation_id, user_id, role)
    values (new.id, new.charge_id, 'charge')
    on conflict (operation_id, user_id) do update set role = 'charge';
  end if;

  -- 2. Reprise : ni déco ajoutée d'office, ni événement
  if private.en_reprise() then
    return null;
  end if;

  if tg_op = 'INSERT' then
    -- 3. Déco par défaut : le seul compte actif de fonction deco, pour une opération locative ou RP
    if new.nature in ('locatif', 'rp') then
      select (pg_catalog.array_agg(u.id))[1] into v_deco
        from public.users u
       where u.actif and 'deco' = any (u.fonctions)
      having pg_catalog.count(*) = 1;
      if v_deco is not null and v_deco is distinct from new.charge_id then
        insert into public.operation_membres (operation_id, user_id, role)
        values (new.id, v_deco, 'deco')
        on conflict (operation_id, user_id) do nothing;
      end if;
    end if;
    -- 4. Événement de création
    perform private.ecrire_evenement(new.client_id, new.id, 'operation_creee',
      pg_catalog.jsonb_build_object('etape', new.etape, 'statut', new.statut, 'charge', new.charge_id));
    return null;
  end if;

  -- 4. Événements : étape, statut (avec le motif), référent, puis une seule ligne pour le reste
  if new.etape is distinct from old.etape then
    perform private.ecrire_evenement(new.client_id, new.id, 'etape',
      pg_catalog.jsonb_build_object('etape', pg_catalog.jsonb_build_array(old.etape, new.etape)));
  end if;
  if new.statut is distinct from old.statut then
    perform private.ecrire_evenement(new.client_id, new.id, 'statut',
      pg_catalog.jsonb_build_object('statut', pg_catalog.jsonb_build_array(old.statut, new.statut),
                                    'motif', new.motif_abandon));
  end if;
  if new.charge_id is distinct from old.charge_id then
    perform private.ecrire_evenement(new.client_id, new.id, 'charge',
      pg_catalog.jsonb_build_object('charge', pg_catalog.jsonb_build_array(old.charge_id, new.charge_id)));
  end if;
  select pg_catalog.jsonb_object_agg(n.key, pg_catalog.jsonb_build_array(o.value, n.value))
    into v_modifs
    from pg_catalog.jsonb_each(pg_catalog.to_jsonb(new)) as n
    join pg_catalog.jsonb_each(pg_catalog.to_jsonb(old)) as o on o.key = n.key
   where n.key = any (array[
           'client_id', 'fiche_id', 'adresse', 'ville_id', 'ville_autre', 'type_bien', 'nature', 'exploitations',
           'projet_supp', 'financement_mode',
           'date_offre_validee', 'date_compromis_prevue', 'date_compromis', 'date_limite_pret', 'date_accord_pret',
           'date_acte_prevue', 'date_acte', 'date_debut_travaux', 'date_fin_travaux_prevue', 'date_fin_travaux',
           'date_livraison_prevue', 'date_livraison', 'date_revente',
           'prix_affiche', 'prix_achat', 'budget_travaux', 'budget_decoration', 'honoraires_achat_factures',
           'honoraires_travaux_factures', 'retro_commission_travaux', 'commission_courtier', 'montant_pret',
           'prix_revente'])
     and n.value is distinct from o.value;
  if v_modifs is not null then
    perform private.ecrire_evenement(new.client_id, new.id, 'modification', v_modifs);
  end if;
  return null;
end
$$;
comment on function private.operations_apres() is
  'Trigger c_operations_apres : référent intervenant charge, déco par défaut, événements (sans notification ni tâche avant les sprints 3 et 4).';

-- Version de v2_operations
create or replace function private.membres_apres() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_client uuid;
begin
  if private.en_reprise() then
    return null;
  end if;
  if tg_op = 'INSERT' then
    -- Le référent est posé par c_operations_apres : son ajout automatique n'écrit rien
    if new.role = 'charge' then
      return null;
    end if;
    select o.client_id into v_client from public.operations o where o.id = new.operation_id;
    if v_client is not null then
      perform private.ecrire_evenement(v_client, new.operation_id, 'membre_ajoute',
        pg_catalog.jsonb_build_object('user_id', new.user_id, 'role', new.role));
    end if;
  else
    select o.client_id into v_client from public.operations o where o.id = old.operation_id;
    if v_client is not null then   -- opération disparue : rien à écrire
      perform private.ecrire_evenement(v_client, old.operation_id, 'membre_retire',
        pg_catalog.jsonb_build_object('user_id', old.user_id, 'role', old.role));
    end if;
  end if;
  return null;
end
$$;
comment on function private.membres_apres() is
  'Trigger c_membres_apres : événements membre_ajoute et membre_retire (pas pour le référent posé par trigger).';

revoke execute on function private.operations_apres(), private.membres_apres() from public, anon, authenticated;

-- 5. Fonctions de cette migration ----------------------------------------------------------------------------

drop function public.reserver_notifications_email(int);
drop function public.marquer_notifications_email(bigint[], boolean);
drop function private.activites_apres();
drop function private.activites_avant();
drop function private.notifications_avant();
drop function private.client_de_operation();
drop function private.mentions_de(text, uuid);
drop function private.notifier(uuid[], text, uuid, uuid, uuid, bigint, jsonb, text, text, text);

-- 6. Contrôle final ------------------------------------------------------------------------------------------

do $$
declare
  v_restes text;
begin
  select pg_catalog.string_agg(x.objet, ', ' order by x.objet)
    into v_restes
    from (
      select pg_catalog.format('policy %s', p.policyname) as objet
        from pg_catalog.pg_policies p
       where p.schemaname = 'public'
         and p.policyname in ('activites_commenter', 'activites_mes_commentaires', 'notifications_lire', 'notifications_marquer_lue')
      union all
      select pg_catalog.format('trigger %s', t.tgname)
        from pg_catalog.pg_trigger t
       where t.tgrelid in ('public.activites'::pg_catalog.regclass, 'public.notifications'::pg_catalog.regclass)
         and not t.tgisinternal
      union all
      select pg_catalog.format('fonction %s', f)
        from pg_catalog.unnest(array['private.notifier(uuid[], text, uuid, uuid, uuid, bigint, jsonb, text, text, text)', 'private.mentions_de(text, uuid)', 'private.client_de_operation()',
                                     'private.activites_avant()', 'private.activites_apres()', 'private.notifications_avant()',
                                     'public.reserver_notifications_email(int)', 'public.marquer_notifications_email(bigint[], boolean)']) as f
       where pg_catalog.to_regprocedure(f) is not null
      union all
      select pg_catalog.format('table %s dans la publication supabase_realtime', t.tablename)
        from pg_catalog.pg_publication_tables t
       where t.pubname = 'supabase_realtime' and t.schemaname = 'public' and t.tablename in ('activites', 'notifications')
      union all
      select 'notification dans private.operations_apres ou private.membres_apres'
       where pg_catalog.strpos(pg_catalog.pg_get_functiondef('private.operations_apres()'::pg_catalog.regprocedure), 'notifier') > 0
          or pg_catalog.strpos(pg_catalog.pg_get_functiondef('private.membres_apres()'::pg_catalog.regprocedure), 'notifier') > 0
      union all
      select 'droits de table d''activites pour authenticated'
       where not pg_catalog.has_table_privilege('authenticated', 'public.activites', 'insert, update')
    ) as x;
  if v_restes is not null then
    raise exception 'annulation_fil_notifications annulée : contrôle final en échec (%). Rien n''a été changé.', v_restes;
  end if;
end $$;
