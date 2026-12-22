-- Annulation de la migration v2_compromis_prevu (colonne operations.date_compromis_prevue, vue Gantt des
-- opérations). À appliquer par apply_migration sous le nom annulation_compromis_prevu. Ce fichier porte la version
-- de la migration qu'il annule ; il la suit quand elle prend sa version de production (git mv, voir le README de
-- ce dossier, section 12).
--
-- Quand s'en servir : la colonne pose un problème en production et aucune migration corrective ne peut passer à
-- temps. Elle passe avant annulation_operations (et donc avant toutes les autres) ; jouée seule, elle laisse en
-- place les sprints 1 et 2.
--
-- Prérequis :
--   - la migration v2_compromis_prevu appliquée ;
--   - aucune version de l'application en service qui lise la colonne (écrans du suivi, derrière SUIVI_ACTIF) :
--     éteindre le drapeau et redéployer d'abord, sinon les écrans des opérations échouent (colonne introuvable).
--
-- Ce qui est perdu : les dates de compromis prévues saisies. Refus tant qu'une opération en a une, forçable par
-- capsul.annulation_forcee = 'on' ajouté juste après les deux lignes de bornes (README, section 4), après les
-- avoir exportées (select id, date_compromis_prevue from public.operations where date_compromis_prevue is not
-- null). Les lignes déjà écrites dans le fil gardent la clé date_compromis_prevue (avant et après) : l'écran
-- affiche le nom de la colonne à la place de son libellé.
-- Reviennent à l'état de v2_operations : la fonction private.operations_apres (sans la colonne) et la vue
-- operations_tableau (recréée sans la colonne, mêmes droits).
--
-- Garde-fous : le script s'arrête sur un message clair, sans rien changer :
--   - s'il est joué une seconde fois, ou sur une base où la migration n'est pas appliquée ;
--   - si annulation_operations est déjà passée (vue ou fonction absentes) : l'ordre des annulations n'est pas
--     respecté ;
--   - si v2_fil_notifications est encore appliquée (private.notifier existe) : elle remettrait
--     private.operations_apres sans la notification d'étape. annulation_fil_notifications passe avant elle ;
--   - si un objet dépend de la colonne, en dehors de la vue operations_tableau (index, statistique étendue,
--     contrainte, autre vue...), ou de la vue elle-même (vue qui la lit, colonne ou fonction de son type de ligne) ;
--   - si une colonne, un domaine ou un type composite stocke une ligne entière d'operations (type de ligne de la
--     table, direct, en tableau ou par un domaine) : supprimer la colonne la ferait disparaître de ces valeurs sans
--     erreur ;
--   - si une opération a une date de compromis prévue (forçable, voir plus haut).
--   Ce qu'il ne voit pas : une fonction qui citerait la colonne dans son corps (aucune dépendance enregistrée),
--   un appel extérieur.
--
-- Application (README, sections 3 et 12) : apply_migration, nom annulation_compromis_prevu, texte de ce fichier à
-- l'identique, en rôle postgres et dans une seule transaction ; puis copier ce fichier dans supabase/migrations/
-- sous la version donnée par la production. Bornes en tête : 5 s par attente de verrou, 6 s en tout ; alter table
-- et drop view verrouillent un instant operations et la vue.

set local lock_timeout = '5s';
set local transaction_timeout = '6s';

-- 1. Garde-fous ----------------------------------------------------------------------------------------------

do $$
declare
  v_forcee constant boolean := coalesce(pg_catalog.current_setting('capsul.annulation_forcee', true), '') = 'on';
  v_attnum smallint;
  v_vue oid := pg_catalog.to_regclass('public.operations_tableau');
  v_dependants text;
  v_lignes bigint;
begin
  select a.attnum into v_attnum
    from pg_catalog.pg_attribute a
   where a.attrelid = 'public.operations'::pg_catalog.regclass and a.attname = 'date_compromis_prevue' and not a.attisdropped;
  if v_attnum is null then
    raise exception 'annulation_compromis_prevu refusée : la colonne operations.date_compromis_prevue n''existe pas (migration jamais appliquée, ou déjà annulée). Rien n''a été changé.';
  end if;
  if v_vue is null or pg_catalog.to_regprocedure('private.operations_apres()') is null then
    raise exception 'annulation_compromis_prevu refusée : la vue operations_tableau ou la fonction private.operations_apres n''existe plus (annulation_operations déjà passée ?). Cette annulation passe avant elle : réappliquer v2_operations, ou supprimer la colonne par une migration corrective. Rien n''a été changé.';
  end if;
  if pg_catalog.to_regprocedure('private.notifier(uuid[], text, uuid, uuid, uuid, bigint, jsonb, text, text, text)') is not null then
    raise exception 'annulation_compromis_prevu refusée : v2_fil_notifications est encore appliquée (private.notifier existe) ; cette annulation remettrait private.operations_apres sans la notification d''étape. Appliquer d''abord annulation_fil_notifications. Rien n''a été changé.';
  end if;

  -- Objets qui dépendent de la colonne (hors la vue operations_tableau, que le script recrée) ou de la vue
  -- (sa règle de lecture mise à part). Une vue dépend par sa règle _RETURN : on nomme la vue.
  select pg_catalog.string_agg(distinct
           case when d.classid = 'pg_catalog.pg_rewrite'::pg_catalog.regclass
                 and (select r.rulename from pg_catalog.pg_rewrite r where r.oid = d.objid) = '_RETURN'
                then pg_catalog.pg_describe_object('pg_catalog.pg_class'::pg_catalog.regclass,
                       (select r.ev_class from pg_catalog.pg_rewrite r where r.oid = d.objid), 0)
                else pg_catalog.pg_describe_object(d.classid, d.objid, d.objsubid) end, ', ')
    into v_dependants
    from pg_catalog.pg_depend d
   where d.deptype in ('n', 'a')
     and (   (d.refclassid = 'pg_catalog.pg_class'::pg_catalog.regclass
              and d.refobjid = 'public.operations'::pg_catalog.regclass and d.refobjsubid = v_attnum)
          or (d.refclassid = 'pg_catalog.pg_class'::pg_catalog.regclass and d.refobjid = v_vue)
          or (d.refclassid = 'pg_catalog.pg_type'::pg_catalog.regclass
              and d.refobjid in (select t.oid from pg_catalog.pg_type t
                                  where t.oid = (select c.reltype from pg_catalog.pg_class c where c.oid = v_vue)
                                     or t.typelem = (select c.reltype from pg_catalog.pg_class c where c.oid = v_vue)
                                        and t.typelem <> 0)))
     and not (d.classid = 'pg_catalog.pg_rewrite'::pg_catalog.regclass
              and (select r.ev_class from pg_catalog.pg_rewrite r where r.oid = d.objid) = v_vue)
     and not (d.classid = 'pg_catalog.pg_type'::pg_catalog.regclass
              and d.objid = (select c.reltype from pg_catalog.pg_class c where c.oid = v_vue));
  if v_dependants is not null then
    raise exception 'annulation_compromis_prevu refusée : des objets se servent de la colonne date_compromis_prevue ou de la vue operations_tableau (%). Annuler d''abord la migration qui les a créés. Rien n''a été changé.', v_dependants;
  end if;

  -- Valeurs qui stockent une ligne entière d'operations : colonne d'une table (hors operations elle-même),
  -- domaine ou type composite, du type de ligne de la table, de son type tableau ou d'un domaine sur eux.
  with recursive types_ligne(oid) as (
    select t.oid from pg_catalog.pg_type t where t.oid = 'public.operations'::pg_catalog.regtype
    union
    select t.oid from pg_catalog.pg_type t join types_ligne l on t.typelem = l.oid or t.typbasetype = l.oid
  )
  select pg_catalog.string_agg(pg_catalog.format('%s.%s', a.attrelid::pg_catalog.regclass, a.attname), ', ')
    into v_dependants
    from pg_catalog.pg_attribute a
   where a.atttypid in (select oid from types_ligne) and not a.attisdropped and a.attnum > 0
     and a.attrelid <> 'public.operations'::pg_catalog.regclass;
  if v_dependants is not null then
    raise exception 'annulation_compromis_prevu refusée : des colonnes stockent des lignes entières d''operations (%), qui perdraient la colonne sans erreur. Les examiner d''abord. Rien n''a été changé.', v_dependants;
  end if;

  -- Données : verrou posé avant de compter, pour qu'aucune écriture validée pendant l'annulation ne se perde
  -- sans refus.
  lock table public.operations in share row exclusive mode;
  select pg_catalog.count(*) into v_lignes from public.operations where date_compromis_prevue is not null;
  if v_lignes > 0 then
    if not v_forcee then
      raise exception 'annulation_compromis_prevu refusée : % opération(s) ont une date de compromis prévue, qui serait perdue. L''exporter (select id, date_compromis_prevue from public.operations where date_compromis_prevue is not null), puis ajouter juste après les deux lignes de bornes en tête du script : set local capsul.annulation_forcee = ''on''; Rien n''a été changé.', v_lignes;
    end if;
    raise notice 'annulation_compromis_prevu forcée : % date(s) de compromis prévue(s) supprimée(s).', v_lignes;
  end if;
end $$;

-- 2. Vue d'avant (sans la colonne), mêmes droits ---------------------------------------------------------------

drop view public.operations_tableau;
create view public.operations_tableau with (security_invoker = true) as
select o.id, o.client_id, c.nom as client_nom, o.adresse, o.ville_id, coalesce(v.nom, o.ville_autre) as ville_nom,
       o.type_bien, o.nature, o.exploitations, o.projet_supp, o.etape, o.statut, o.motif_abandon, o.charge_id,
       o.date_offre_validee, o.date_compromis, o.date_limite_pret, o.date_accord_pret, o.date_acte_prevue, o.date_acte,
       o.date_fin_travaux_prevue, o.date_livraison_prevue, o.date_cloture, o.notion_id is not null as reprise_notion,
       t.prochaine_echeance, coalesce(t.ouvertes, 0) as taches_ouvertes, coalesce(t.en_retard, 0) as taches_en_retard,
       greatest(a.derniere, t.derniere_traitee) as derniere_activite,
       o.created_at, o.updated_at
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

-- 3. Fonction d'avant (sans la colonne) -------------------------------------------------------------------------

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
           'date_offre_validee', 'date_compromis', 'date_limite_pret', 'date_accord_pret', 'date_acte_prevue',
           'date_acte', 'date_debut_travaux', 'date_fin_travaux_prevue', 'date_fin_travaux',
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

revoke execute on function private.operations_apres() from public, anon, authenticated;

-- 4. Colonne ---------------------------------------------------------------------------------------------------

alter table public.operations drop column date_compromis_prevue;

-- 5. Contrôle final -------------------------------------------------------------------------------------------

do $$
declare
  v_restes text;
begin
  select pg_catalog.string_agg(x.objet, ', ' order by x.objet)
    into v_restes
    from (
      select 'la colonne operations.date_compromis_prevue' as objet
       where exists (select 1 from pg_catalog.pg_attribute a
                      where a.attrelid = 'public.operations'::pg_catalog.regclass and a.attname = 'date_compromis_prevue'
                        and not a.attisdropped)
      union all
      select 'date_compromis_prevue dans c_operations_apres'
       where pg_catalog.strpos(pg_catalog.pg_get_functiondef('private.operations_apres()'::pg_catalog.regprocedure),
                               'date_compromis_prevue') > 0
      union all
      select 'une vue operations_tableau sans security_invoker'
       where not exists (select 1 from pg_catalog.pg_class c
                          where c.oid = pg_catalog.to_regclass('public.operations_tableau')
                            and 'security_invoker=true' = any (coalesce(c.reloptions, '{}')))
      union all
      select 'une lecture de operations_tableau par anon'
       where pg_catalog.has_table_privilege('anon', 'public.operations_tableau', 'select')
      union all
      select 'une vue operations_tableau illisible par authenticated'
       where not pg_catalog.has_table_privilege('authenticated', 'public.operations_tableau', 'select')
    ) as x;
  if v_restes is not null then
    raise exception 'annulation_compromis_prevu annulée : il reste %. Rien n''a été changé.', v_restes;
  end if;
end $$;
