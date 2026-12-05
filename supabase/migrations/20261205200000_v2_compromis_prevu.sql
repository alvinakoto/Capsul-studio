-- Date de compromis prévue (vue Gantt des opérations, docs/v2/vue-gantt/README.md, question 1, validée par Alvin le
-- 5 décembre 2026).
--
-- Objet :
--   1. operations.date_compromis_prevue (date, facultative) : la date à laquelle le compromis doit être signé.
--      Saisie au passage en Offre validée, modifiable dans le bloc Dates de l'opération et dans le Gantt ;
--   2. le fil : la colonne rejoint les dates suivies par c_operations_apres (ligne « modification », avec l'avant
--      et l'après), juste avant date_compromis. Le reste de la fonction est celui de v2_operations, à l'identique ;
--   3. la vue operations_tableau la montre en dernière colonne (create or replace n'ajoute qu'en fin de liste) :
--      les cartes des opérations en Offre validée affichent « Compromis dans N j ».
--
-- Effet sur l'application en service : aucun. Les tables du suivi sont vides en production et les écrans sont
-- derrière SUIVI_ACTIF. La colonne est facultative et sans valeur par défaut : aucune ligne n'est réécrite.
--
-- Prérequis : v2_operations. À appliquer dans une seule transaction (apply_migration le fait). Bornes en tête,
-- comme les autres migrations : 5 s pour chaque attente d'un verrou, 6 s pour toute la migration. alter table
-- verrouille un instant operations (accès exclusif, sans réécriture de la table) ; aucune policy n'est créée.
-- En cas d'attente, la migration s'annule sans rien changer et se relance.
--
-- Annulation : supabase/retour_arriere/ (même nom de fichier), sous le nom annulation_compromis_prevu.

set local lock_timeout = '5s';
set local transaction_timeout = '6s';

-- 1. Colonne ------------------------------------------------------------------------------------------------

alter table public.operations add column date_compromis_prevue date;
comment on column public.operations.date_compromis_prevue is
  'Compromis prévu, saisi en Offre validée ; vide tant qu''il n''est pas connu.';

-- 2. Fil : la date rejoint la ligne « modification » -------------------------------------------------------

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

-- 3. Vue des cartes ------------------------------------------------------------------------------------------

create or replace view public.operations_tableau with (security_invoker = true) as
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

-- Droits inchangés par create or replace ; réaffirmés, quelle que soit l'image (voir v2_operations).
revoke all on public.operations_tableau from public, anon, authenticated, service_role;
grant select on public.operations_tableau to authenticated, service_role;
revoke execute on function private.operations_apres() from public, anon, authenticated;

-- 4. Contrôle final -------------------------------------------------------------------------------------------

do $$
declare
  v_manquants text;
begin
  select pg_catalog.string_agg(x.objet, ', ' order by x.objet)
    into v_manquants
    from (
      select 'colonne operations.date_compromis_prevue (date)' as objet
       where not exists (select 1 from pg_catalog.pg_attribute a
                          where a.attrelid = 'public.operations'::pg_catalog.regclass and a.attname = 'date_compromis_prevue'
                            and not a.attisdropped and a.atttypid = 'pg_catalog.date'::pg_catalog.regtype)
      union all
      select 'colonne date_compromis_prevue de operations_tableau'
       where not exists (select 1 from pg_catalog.pg_attribute a
                          where a.attrelid = 'public.operations_tableau'::pg_catalog.regclass
                            and a.attname = 'date_compromis_prevue' and not a.attisdropped)
      union all
      select 'vue operations_tableau en security_invoker'
       where not exists (select 1 from pg_catalog.pg_class c
                          where c.oid = 'public.operations_tableau'::pg_catalog.regclass
                            and 'security_invoker=true' = any (coalesce(c.reloptions, '{}')))
      union all
      select 'date_compromis_prevue suivie par c_operations_apres'
       where pg_catalog.strpos(pg_catalog.pg_get_functiondef('private.operations_apres()'::pg_catalog.regprocedure),
                               '''date_compromis_prevue''') = 0
      union all
      select 'lecture de operations_tableau par anon'
       where pg_catalog.has_table_privilege('anon', 'public.operations_tableau', 'select')
      union all
      select 'lecture de operations_tableau par authenticated'
       where not pg_catalog.has_table_privilege('authenticated', 'public.operations_tableau', 'select')
    ) as x;
  if v_manquants is not null then
    raise exception 'v2_compromis_prevu annulée : contrôle final en échec (%). Rien n''a été changé.', v_manquants;
  end if;
end $$;
