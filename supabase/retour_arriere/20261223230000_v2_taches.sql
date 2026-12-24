-- Annulation de la migration v2_taches (tâches, sprint 4). À appliquer par apply_migration sous le nom
-- annulation_taches. Ce fichier porte la version de la migration qu'il annule ; il la suit quand elle prend sa
-- version de production (git mv, voir le README de ce dossier, section 12).
--
-- Quand s'en servir : les tâches posent un problème en production (création en trop, enregistrement d'une opération
-- ou d'un client qui échoue) et aucune migration corrective ne peut passer à temps. Elle passe après
-- annulation_rappels (si v2_rappels est appliquée) et avant annulation_fil_notifications ; jouée seule, elle laisse
-- en place les sprints 1 à 3.
--
-- Prérequis :
--   - la migration v2_taches appliquée ;
--   - une version de l'application sans tâches (SUIVI_ACTIF éteint et redéployé) : sinon « À faire » reste vide,
--     cocher ou créer une tâche échoue (42501) et la liste des opérations échoue (colonne taches_a_preparer
--     disparue).
--
-- Ce qui est perdu : aucune donnée. Les tâches déjà créées restent dans leur table, dans l'état où elles sont ;
-- elles ne se lisent plus et ne se modifient plus par l'API (RLS sans policy, comme avant la migration). Restent
-- aussi les modèles dont une tâche se sert, ou qu'un admin a créés ou modifiés ; les autres, que la migration
-- recrée à l'identique, sont retirés (sinon annulation_squelette les compterait comme des données). Les
-- notifications de tâches déjà envoyées restent, avec leur lien vers le dossier.
-- Disparaissent : 7 policies, 5 triggers, les fonctions des tâches (création, échéances, attribution, modeles_etape,
-- preparer_taches_etape), la colonne taches_a_preparer de operations_tableau et taches en temps réel. Reviennent à
-- leur état d'avant : private.operations_apres et private.membres_apres (versions de v2_fil_notifications),
-- private.clients_apres (version de v2_operations), la vue operations_tableau (version de v2_compromis_prevu, mêmes
-- droits) et les droits de table de taches pour authenticated.
--
-- Garde-fous : le script s'arrête sur un message clair, sans rien changer :
--   - s'il est joué une seconde fois, ou sur une base où la migration n'est pas appliquée ;
--   - si annulation_fil_notifications est déjà passée (private.notifier absente) : l'ordre des annulations n'est pas
--     respecté ;
--   - si v2_rappels est encore appliquée, ou si une tâche planifiée capsul-rappels ou capsul-resume existe encore
--     (annulation_rappels à faire d'abord) ;
--   - si une fonction de public ou de private, autre que celles que ce script remplace ou supprime, cite dans son
--     corps une fonction qu'il supprime (migration plus récente) ;
--   - si un trigger, autre que ceux de cette migration, appelle private.taches_avant ou private.taches_apres ;
--   - si un objet dépend de la vue operations_tableau (vue qui la lit, colonne ou fonction de son type de ligne).
--   Ce qu'il ne voit pas : une fonction d'un autre schéma qui citerait ces fonctions, un appel extérieur.
--
-- Application (README, sections 3 et 16) : apply_migration, nom annulation_taches, texte de ce fichier à l'identique,
-- en rôle postgres et dans une seule transaction ; puis copier ce fichier dans supabase/migrations/ sous la version
-- donnée par la production. Bornes en tête : 5 s par attente de verrou, 6 s en tout ; les drop policy de postgres
-- verrouillent aussi auth, storage et realtime (supautils 3.4.0) ; drop trigger, drop view et alter publication
-- verrouillent un instant taches, modeles_taches et la vue. Heure creuse.

set local lock_timeout = '5s';
set local transaction_timeout = '6s';

-- 1. Garde-fous ----------------------------------------------------------------------------------------------

do $$
declare
  v_vue oid := pg_catalog.to_regclass('public.operations_tableau');
  v_objets text;
  v_taches bigint;
  v_modeles bigint;
begin
  if pg_catalog.to_regprocedure('private.generer_taches(uuid, int, int)') is null
     or not exists (select 1 from pg_catalog.pg_policies where schemaname = 'public' and policyname = 'taches_lire') then
    raise exception 'annulation_taches refusée : private.generer_taches ou la policy taches_lire n''existe pas (migration jamais appliquée, ou déjà annulée). Rien n''a été changé.';
  end if;
  if pg_catalog.to_regprocedure('private.notifier(uuid[], text, uuid, uuid, uuid, bigint, jsonb, text, text, text)') is null
     or v_vue is null then
    raise exception 'annulation_taches refusée : annulation_fil_notifications ou annulation_operations est déjà passée (private.notifier ou la vue operations_tableau absente). Cette annulation passe avant elles : réappliquer les migrations annulées, ou retirer les tâches par une migration corrective. Rien n''a été changé.';
  end if;
  if pg_catalog.to_regprocedure('private.generer_rappels()') is not null then
    raise exception 'annulation_taches refusée : v2_rappels est encore appliquée (private.generer_rappels existe). Appliquer d''abord annulation_rappels. Rien n''a été changé.';
  end if;
  if pg_catalog.to_regclass('cron.job') is not null then
    execute $q$select pg_catalog.string_agg(jobname, ', ' order by jobname) from cron.job where jobname in ('capsul-rappels', 'capsul-resume')$q$
       into v_objets;
    if v_objets is not null then
      raise exception 'annulation_taches refusée : des tâches planifiées se servent encore des tâches (%). Appliquer d''abord annulation_rappels. Rien n''a été changé.', v_objets;
    end if;
  end if;

  -- Fonctions qui citent ce que le script supprime, en dehors de celles qu'il remplace ou supprime
  select pg_catalog.string_agg(p.oid::pg_catalog.regprocedure::text, ', ' order by p.oid::pg_catalog.regprocedure::text)
    into v_objets
    from pg_catalog.pg_proc p
   where p.pronamespace in ('public'::pg_catalog.regnamespace, 'private'::pg_catalog.regnamespace)
     and p.prosrc ~ '(private\.date_etape|private\.date_ref|responsable_par_defaut|modeles_applicables|deco_a_ajouter|taches_avant|taches_apres|notifier_taches|generer_taches|recalculer_echeances|reattribuer_taches|modeles_etape|preparer_taches_etape|taches_a_preparer)'
     and p.oid not in (select f.oid from pg_catalog.unnest(array[
           pg_catalog.to_regprocedure('private.date_etape(public.operations, text)'),
           pg_catalog.to_regprocedure('private.date_ref(public.operations, text, text)'),
           pg_catalog.to_regprocedure('private.responsable_par_defaut(uuid, text)'),
           pg_catalog.to_regprocedure('private.modeles_applicables(uuid, int, int)'),
           pg_catalog.to_regprocedure('private.deco_a_ajouter(uuid)'),
           pg_catalog.to_regprocedure('private.taches_avant()'), pg_catalog.to_regprocedure('private.taches_apres()'),
           pg_catalog.to_regprocedure('private.notifier_taches(uuid, uuid, uuid[])'),
           pg_catalog.to_regprocedure('private.generer_taches(uuid, int, int)'),
           pg_catalog.to_regprocedure('private.generer_taches_client(uuid)'),
           pg_catalog.to_regprocedure('private.recalculer_echeances(public.operations, public.operations)'),
           pg_catalog.to_regprocedure('private.reattribuer_taches(uuid, text[], uuid)'),
           pg_catalog.to_regprocedure('private.operations_apres()'), pg_catalog.to_regprocedure('private.membres_apres()'),
           pg_catalog.to_regprocedure('private.clients_apres()'),
           pg_catalog.to_regprocedure('public.modeles_etape(uuid)'),
           pg_catalog.to_regprocedure('public.preparer_taches_etape(uuid, uuid[])')]) as f(oid)
                        where f.oid is not null);
  if v_objets is not null then
    raise exception 'annulation_taches refusée : des fonctions se servent des tâches (%). Annuler d''abord la migration qui les a créées. Rien n''a été changé.', v_objets;
  end if;

  -- Triggers qui appellent nos fonctions, en dehors des deux de cette migration
  select pg_catalog.string_agg(pg_catalog.format('%s.%s', t.tgrelid::pg_catalog.regclass, t.tgname), ', '
                               order by pg_catalog.format('%s.%s', t.tgrelid::pg_catalog.regclass, t.tgname))
    into v_objets
    from pg_catalog.pg_trigger t
   where not t.tgisinternal
     and t.tgfoid in (pg_catalog.to_regprocedure('private.taches_avant()'), pg_catalog.to_regprocedure('private.taches_apres()'))
     and (t.tgrelid, t.tgname) not in (('public.taches'::pg_catalog.regclass, 'b_taches_avant'),
                                       ('public.taches'::pg_catalog.regclass, 'c_taches_apres'));
  if v_objets is not null then
    raise exception 'annulation_taches refusée : des triggers se servent des fonctions des tâches (%). Annuler d''abord la migration qui les a créés. Rien n''a été changé.', v_objets;
  end if;

  -- Objets qui dépendent de la vue operations_tableau, que le script recrée (sa règle de lecture mise à part)
  select pg_catalog.string_agg(distinct
           case when d.classid = 'pg_catalog.pg_rewrite'::pg_catalog.regclass
                 and (select r.rulename from pg_catalog.pg_rewrite r where r.oid = d.objid) = '_RETURN'
                then pg_catalog.pg_describe_object('pg_catalog.pg_class'::pg_catalog.regclass,
                       (select r.ev_class from pg_catalog.pg_rewrite r where r.oid = d.objid), 0)
                else pg_catalog.pg_describe_object(d.classid, d.objid, d.objsubid) end, ', ')
    into v_objets
    from pg_catalog.pg_depend d
   where d.deptype in ('n', 'a')
     and (   (d.refclassid = 'pg_catalog.pg_class'::pg_catalog.regclass and d.refobjid = v_vue)
          or (d.refclassid = 'pg_catalog.pg_type'::pg_catalog.regclass
              and d.refobjid in (select t.oid from pg_catalog.pg_type t
                                  where t.oid = (select c.reltype from pg_catalog.pg_class c where c.oid = v_vue)
                                     or t.typelem = (select c.reltype from pg_catalog.pg_class c where c.oid = v_vue)
                                        and t.typelem <> 0)))
     and not (d.classid = 'pg_catalog.pg_rewrite'::pg_catalog.regclass
              and (select r.ev_class from pg_catalog.pg_rewrite r where r.oid = d.objid) = v_vue)
     and not (d.classid = 'pg_catalog.pg_type'::pg_catalog.regclass
              and d.objid = (select c.reltype from pg_catalog.pg_class c where c.oid = v_vue));
  if v_objets is not null then
    raise exception 'annulation_taches refusée : des objets se servent de la vue operations_tableau (%). Annuler d''abord la migration qui les a créés. Rien n''a été changé.', v_objets;
  end if;

  select pg_catalog.count(*) into v_taches from public.taches;
  select pg_catalog.count(*) into v_modeles from public.modeles_taches m
   where m.created_by is not null or m.updated_by is not null or exists (select 1 from public.taches t where t.modele_id = m.id);
  raise notice 'annulation_taches : % tâche(s) et % modèle(s) de tâches restent en base.', v_taches, v_modeles;
end $$;

-- 2. Triggers, policies et droits ----------------------------------------------------------------------------

drop trigger c_taches_apres on public.taches;
drop trigger b_taches_avant on public.taches;
drop trigger b_audit on public.taches;
drop trigger a_client on public.taches;
drop trigger b_audit on public.modeles_taches;

drop policy taches_lire on public.taches;
drop policy taches_creer on public.taches;
drop policy taches_modifier on public.taches;
drop policy taches_supprimer on public.taches;
drop policy modeles_taches_lire on public.modeles_taches;
drop policy modeles_taches_creer on public.modeles_taches;
drop policy modeles_taches_modifier on public.modeles_taches;

-- Droits de table d'avant (v2_squelette : tous les droits, la RLS filtre)
revoke insert, update on public.taches from authenticated;
grant insert, update on public.taches to authenticated;

-- 3. Temps réel ----------------------------------------------------------------------------------------------

do $$
begin
  if exists (select 1 from pg_catalog.pg_publication_tables
              where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'taches') then
    alter publication supabase_realtime drop table public.taches;
  end if;
end $$;

-- 4. Vue d'avant (sans taches_a_preparer), mêmes droits -------------------------------------------------------

drop view public.operations_tableau;
create view public.operations_tableau with (security_invoker = true) as
select o.id, o.client_id, c.nom as client_nom, o.adresse, o.ville_id, coalesce(v.nom, o.ville_autre) as ville_nom,
       o.type_bien, o.nature, o.exploitations, o.projet_supp, o.etape, o.statut, o.motif_abandon, o.charge_id,
       o.date_offre_validee, o.date_compromis, o.date_limite_pret, o.date_accord_pret, o.date_acte_prevue, o.date_acte,
       o.date_fin_travaux_prevue, o.date_livraison_prevue, o.date_cloture, o.notion_id is not null as reprise_notion,
       t.prochaine_echeance, coalesce(t.ouvertes, 0) as taches_ouvertes, coalesce(t.en_retard, 0) as taches_en_retard,
       greatest(a.derniere, t.derniere_traitee) as derniere_activite,
       o.created_at, o.updated_at, o.date_compromis_prevue
  from public.operations o
  join public.clients c on c.id = o.client_id
  left join public.villes v on v.id = o.ville_id
  left join lateral (
    select pg_catalog.min(x.echeance) filter (where x.statut = 'a_faire') as prochaine_echeance,
           pg_catalog.count(*) filter (where x.statut = 'a_faire') as ouvertes,
           pg_catalog.count(*) filter (where x.statut = 'a_faire' and x.echeance < private.aujourdhui()
                                         and o.statut <> 'standby') as en_retard,
           pg_catalog.max(x.traitee_le) as derniere_traitee
      from public.taches x
     where x.operation_id = o.id) as t on true
  left join lateral (
    select pg_catalog.max(y.created_at) as derniere
      from public.activites y
     where y.operation_id = o.id) as a on true;
comment on view public.operations_tableau is
  'Opérations avec le client, la ville, la prochaine échéance, les tâches ouvertes et en retard (hors standby) et la dernière activité.';
revoke all on public.operations_tableau from public, anon, authenticated, service_role;
grant select on public.operations_tableau to authenticated, service_role;

-- 5. Fonctions d'avant (sans tâches) ---------------------------------------------------------------------------

-- Version de v2_fil_notifications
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

  -- 5. Étape ou statut changé : le référent et la déco sont prévenus (notifier écarte l'auteur du changement).
  --    Une notification par enregistrement et par personne, même si l'étape et le statut changent ensemble : la
  --    clé reprend l'identifiant du dernier événement que cet enregistrement vient d'écrire (currval, propre à la
  --    session), unique pour chaque changement.
  if new.etape is distinct from old.etape or new.statut is distinct from old.statut then
    perform private.notifier(
      array[new.charge_id] || array(select m.user_id from public.operation_membres m
                                     where m.operation_id = new.id and m.role = 'deco'),
      'etape', new.client_id, new.id, null, null,
      pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
        'auteur', auth.uid(),
        'etape', case when new.etape is distinct from old.etape
                      then pg_catalog.jsonb_build_array(old.etape, new.etape) end,
        'statut', case when new.statut is distinct from old.statut
                       then pg_catalog.jsonb_build_array(old.statut, new.statut) end,
        'motif', case when new.statut is distinct from old.statut then new.motif_abandon end)),
      '/operations/' || new.id, 'aucun', 'etape:' || pg_catalog.currval('public.activites_id_seq'));
  end if;
  return null;
end
$$;
comment on function private.operations_apres() is
  'Trigger c_operations_apres : référent intervenant charge, déco par défaut, événements, notification d''étape (sans tâche avant le sprint 4).';

-- Version de v2_fil_notifications
create or replace function private.membres_apres() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_client uuid;
  v_referent uuid;
begin
  if private.en_reprise() then
    return null;
  end if;
  if tg_op = 'INSERT' then
    -- Le référent est posé par c_operations_apres : son ajout automatique n'écrit rien
    if new.role = 'charge' then
      return null;
    end if;
    select o.client_id, o.charge_id into v_client, v_referent from public.operations o where o.id = new.operation_id;
    if v_client is not null then
      perform private.ecrire_evenement(v_client, new.operation_id, 'membre_ajoute',
        pg_catalog.jsonb_build_object('user_id', new.user_id, 'role', new.role));
      -- Quelqu'un rejoint l'opération (ou y est ajouté) : le référent est prévenu. Pas pour la déco ajoutée
      -- d'office à la création de l'opération (ajout fait par un trigger). Clé : l'événement membre_ajoute qui
      -- vient d'être écrit (currval, propre à la session).
      if pg_catalog.pg_trigger_depth() = 1 then
        perform private.notifier(array[v_referent], 'rejoint', v_client, new.operation_id, null, null,
          pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object('user_id', new.user_id, 'role', new.role,
                                                                     'auteur', auth.uid())),
          '/operations/' || new.operation_id, 'aucun', 'rejoint:' || pg_catalog.currval('public.activites_id_seq'));
      end if;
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
  'Trigger c_membres_apres : événements membre_ajoute et membre_retire (pas pour le référent posé par trigger), notification rejoint au référent.';

-- Version de v2_operations
create or replace function private.clients_apres() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if private.en_reprise() then
    return null;
  end if;
  if tg_op = 'INSERT' then
    perform private.ecrire_evenement(new.id, null, 'client_cree',
      pg_catalog.jsonb_build_object('statut', new.statut, 'charge', new.charge_id));
    return null;
  end if;
  if new.statut is distinct from old.statut then
    perform private.ecrire_evenement(new.id, null, 'statut_client',
      pg_catalog.jsonb_build_object('statut', pg_catalog.jsonb_build_array(old.statut, new.statut)));
  end if;
  if new.charge_id is distinct from old.charge_id then
    if old.charge_id is null and old.created_at = pg_catalog.now() then
      -- Chargé posé dans la transaction qui crée le client (creer_client pose le chargé en dernier) : il
      -- complète l'événement de création plutôt que d'en écrire un second
      update public.activites set donnees = donnees || pg_catalog.jsonb_build_object('charge', new.charge_id)
       where client_id = new.id and evenement = 'client_cree';
    else
      perform private.ecrire_evenement(new.id, null, 'client_charge',
        pg_catalog.jsonb_build_object('charge', pg_catalog.jsonb_build_array(old.charge_id, new.charge_id)));
    end if;
  end if;
  return null;
end
$$;
comment on function private.clients_apres() is
  'Trigger c_clients_apres : événements client_cree, statut_client et client_charge (hors reprise).';

revoke execute on function private.operations_apres(), private.membres_apres(), private.clients_apres()
  from public, anon, authenticated;

-- 6. Fonctions de cette migration ------------------------------------------------------------------------------

drop function public.preparer_taches_etape(uuid, uuid[]);
drop function public.modeles_etape(uuid);
drop function private.reattribuer_taches(uuid, text[], uuid);
drop function private.recalculer_echeances(public.operations, public.operations);
drop function private.generer_taches_client(uuid);
drop function private.generer_taches(uuid, int, int);
drop function private.taches_apres();
drop function private.notifier_taches(uuid, uuid, uuid[]);
drop function private.taches_avant();
drop function private.deco_a_ajouter(uuid);
drop function private.modeles_applicables(uuid, int, int);
drop function private.responsable_par_defaut(uuid, text);
drop function private.date_ref(public.operations, text, text);
drop function private.date_etape(public.operations, text);

-- 7. Modèles que la migration recrée à l'identique ----------------------------------------------------------------

delete from public.modeles_taches m
 where m.id::text like '7ac4e000-0000-4000-8000-0000000000%' and m.created_by is null and m.updated_by is null
   and not exists (select 1 from public.taches t where t.modele_id = m.id);

-- 8. Contrôle final --------------------------------------------------------------------------------------------

do $$
declare
  v_restes text;
begin
  select pg_catalog.string_agg(x.objet, ', ' order by x.objet)
    into v_restes
    from (
      select pg_catalog.format('policy %s', p.policyname) as objet
        from pg_catalog.pg_policies p
       where p.schemaname = 'public' and p.tablename in ('taches', 'modeles_taches')
      union all
      select pg_catalog.format('trigger %s', t.tgname)
        from pg_catalog.pg_trigger t
       where t.tgrelid in ('public.taches'::pg_catalog.regclass, 'public.modeles_taches'::pg_catalog.regclass)
         and not t.tgisinternal
      union all
      select pg_catalog.format('fonction %s', p.oid::pg_catalog.regprocedure)
        from pg_catalog.pg_proc p
       where p.pronamespace in ('public'::pg_catalog.regnamespace, 'private'::pg_catalog.regnamespace)
         and p.proname in ('date_etape', 'date_ref', 'responsable_par_defaut', 'modeles_applicables', 'deco_a_ajouter', 'taches_avant',
                           'taches_apres', 'notifier_taches', 'generer_taches', 'generer_taches_client',
                           'recalculer_echeances', 'reattribuer_taches', 'modeles_etape', 'preparer_taches_etape')
      union all
      select 'taches dans la publication supabase_realtime'
       where exists (select 1 from pg_catalog.pg_publication_tables
                      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'taches')
      union all
      select 'création de tâches dans private.operations_apres, private.membres_apres ou private.clients_apres'
       where exists (select 1 from pg_catalog.unnest(array['private.operations_apres()', 'private.membres_apres()',
                                                           'private.clients_apres()']) as f
                      where pg_catalog.pg_get_functiondef(f::pg_catalog.regprocedure) ~ '(generer_taches|reattribuer_taches|notifier_taches)')
      union all
      select 'colonne taches_a_preparer de operations_tableau'
       where exists (select 1 from pg_catalog.pg_attribute a
                      where a.attrelid = 'public.operations_tableau'::pg_catalog.regclass and a.attname = 'taches_a_preparer')
      union all
      select 'vue operations_tableau sans security_invoker, ou droits de la vue'
       where not exists (select 1 from pg_catalog.pg_class c
                          where c.oid = 'public.operations_tableau'::pg_catalog.regclass
                            and 'security_invoker=true' = any (coalesce(c.reloptions, '{}')))
          or pg_catalog.has_table_privilege('anon', 'public.operations_tableau', 'select')
          or not pg_catalog.has_table_privilege('authenticated', 'public.operations_tableau', 'select')
      union all
      select 'droits de table de taches pour authenticated'
       where not pg_catalog.has_table_privilege('authenticated', 'public.taches', 'insert')
          or not pg_catalog.has_table_privilege('authenticated', 'public.taches', 'update')
    ) as x;
  if v_restes is not null then
    raise exception 'annulation_taches annulée : contrôle final en échec (%). Rien n''a été changé.', v_restes;
  end if;
end $$;
