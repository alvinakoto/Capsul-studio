-- Annulation de la migration v2_regles_echeances (échéances hors week-end, rappel du compromis prévu). À appliquer par
-- apply_migration sous le nom annulation_regles_echeances. Ce fichier porte la version de la migration qu'il annule ; il
-- la suit quand elle prend sa version de production (git mv, voir le README de ce dossier, section 18).
--
-- Quand s'en servir : l'une des deux règles pose un problème et aucune migration corrective ne peut passer à temps. Elle
-- passe avant annulation_rappels et annulation_taches.
--
-- Ce qui est perdu : rien. Les échéances déjà décalées gardent leur date ; les suivantes peuvent de nouveau tomber un
-- week-end. Un rappel de compromis déjà créé et non lu est retiré au passage suivant de capsul-rappels. L'application n'a
-- rien à changer.
--
-- Garde-fous : le script s'arrête sur un message clair, sans rien changer, s'il est joué une seconde fois, si
-- annulation_rappels ou annulation_taches est déjà passée, ou si une autre fonction de public ou de private cite
-- jour_ouvre. Aucune policy, aucune table modifiée.

set local lock_timeout = '5s';
set local transaction_timeout = '6s';

do $$
declare
  v_objets text;
begin
  if pg_catalog.to_regprocedure('private.jour_ouvre(date, int)') is null then
    raise exception 'annulation_regles_echeances refusée : private.jour_ouvre n''existe pas (migration jamais appliquée, ou déjà annulée). Rien n''a été changé.';
  end if;
  if pg_catalog.to_regprocedure('private.jalons_a_rappeler(date)') is null or pg_catalog.to_regprocedure('private.taches_avant()') is null then
    raise exception 'annulation_regles_echeances refusée : annulation_rappels ou annulation_taches est déjà passée. Rien n''a été changé.';
  end if;
  select pg_catalog.string_agg(p.oid::pg_catalog.regprocedure::text, ', ' order by p.oid::pg_catalog.regprocedure::text)
    into v_objets
    from pg_catalog.pg_proc p
   where p.pronamespace in ('public'::pg_catalog.regnamespace, 'private'::pg_catalog.regnamespace)
     and p.prosrc ~ 'jour_ouvre'
     and p.oid not in ('private.taches_avant()'::pg_catalog.regprocedure, 'public.modeles_etape(uuid)'::pg_catalog.regprocedure,
                       'public.preparer_taches_etape(uuid, uuid[])'::pg_catalog.regprocedure);
  if v_objets is not null then
    raise exception 'annulation_regles_echeances refusée : des fonctions se servent de private.jour_ouvre (%). Annuler d''abord la migration qui les a créées. Rien n''a été changé.', v_objets;
  end if;
end $$;

-- Versions de v2_taches
create or replace function private.taches_avant() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_interne text := coalesce(pg_catalog.current_setting('capsul.taches', true), '');
begin
  if private.en_reprise() then
    return new;
  end if;
  -- Compte connecté mais inactif : la RLS refusera l'écriture (comme pour les opérations)
  if auth.uid() is not null and not private.est_membre_actif() then
    return new;
  end if;
  if new.assigne_id is not null and (tg_op = 'INSERT' or new.assigne_id is distinct from old.assigne_id)
     and not private.compte_actif(new.assigne_id) then
    raise exception 'compte_inactif';
  end if;
  if tg_op = 'INSERT' then
    if new.modele_id is null then   -- tâche libre : aucun calcul ne suit son échéance
      new.echeance_ref := null;
      new.echeance_jours := null;
      new.echeance_auto := false;
    end if;
  elsif new.echeance is distinct from old.echeance and v_interne <> 'recalcul' then
    new.echeance_auto := false;     -- changée par quelqu'un : plus jamais recalculée
  end if;
  -- Faite ou sans objet : qui et quand, posés par la base. Fermée par un abandon : personne.
  if new.statut = 'a_faire' then
    new.traitee_le := null;
    new.traitee_par := null;
  elsif tg_op = 'INSERT' or new.statut is distinct from old.statut then
    new.traitee_le := pg_catalog.now();
    new.traitee_par := case when v_interne = 'abandon' then null else auth.uid() end;
  else
    new.traitee_le := old.traitee_le;
    new.traitee_par := old.traitee_par;
  end if;
  return new;
end
$$;

create or replace function public.modeles_etape(p_op uuid)
returns table (modele_id uuid, titre text, aide text, role_cible text, assigne_id uuid, echeance date)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  o public.operations;
begin
  select * into o from public.operations where id = p_op;
  if o.id is null or not private.peut_voir_client(o.client_id) then
    raise exception 'acces_refuse' using errcode = '42501';
  end if;
  return query
  select m.id, m.titre, m.aide, m.role_cible,
         coalesce(private.responsable_par_defaut(o.id, m.role_cible), case when m.role_cible = 'deco' then private.deco_a_ajouter(o.id) end),
         private.date_ref(o, m.echeance_ref, m.etape) + m.echeance_jours
    from private.modeles_applicables(o.id, private.rang_etape(o.etape) - 1, private.rang_etape(o.etape)) as m;
end
$$;

create or replace function public.preparer_taches_etape(p_op uuid, p_faites uuid[]) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  o public.operations;
  v_assignes uuid[];
  v_nb integer;
begin
  if p_op is null or not private.peut_modifier_operation(p_op) then
    raise exception 'acces_refuse' using errcode = '42501';
  end if;
  select * into o from public.operations where id = p_op for update;   -- deux appuis à la fois : un seul prépare
  if not found then
    raise exception 'operation_introuvable';
  end if;
  if o.statut not in ('en_cours', 'standby') then
    raise exception 'operation_fermee';
  end if;
  if exists (select 1 from public.taches t where t.operation_id = o.id and t.modele_id is not null and t.etape = o.etape) then
    raise exception 'taches_deja_preparees';
  end if;
  if exists (select 1 from private.modeles_applicables(o.id, private.rang_etape(o.etape) - 1, private.rang_etape(o.etape)) as m
              where m.role_cible = 'deco' and m.id <> all (coalesce(p_faites, '{}'))) then
    insert into public.operation_membres (operation_id, user_id, role)
    select o.id, d.id, 'deco' from private.deco_a_ajouter(o.id) as d(id) where d.id is not null;
  end if;
  perform pg_catalog.set_config('capsul.taches', 'generation', true);
  with nouvelles as (
    insert into public.taches (client_id, operation_id, modele_id, etape, titre, description, role_cible, assigne_id,
                               echeance_ref, echeance_jours, echeance, echeance_auto, statut, ordre)
    select o.client_id, o.id, m.id, m.etape, m.titre, m.aide, m.role_cible,
           private.responsable_par_defaut(o.id, m.role_cible), m.echeance_ref, m.echeance_jours,
           case when x.repoussee then private.aujourdhui() + 7 else x.echeance end, not x.repoussee,
           case when x.faite then 'faite' else 'a_faire' end, m.ordre
      from private.modeles_applicables(o.id, private.rang_etape(o.etape) - 1, private.rang_etape(o.etape)) as m
     cross join lateral (select private.date_ref(o, m.echeance_ref, m.etape) + m.echeance_jours as echeance,
                                m.id = any (coalesce(p_faites, '{}')) as faite) as d
     cross join lateral (select d.echeance, d.faite,
                                not d.faite and coalesce(d.echeance < private.aujourdhui(), false) as repoussee) as x
    on conflict (operation_id, modele_id) where operation_id is not null and modele_id is not null do nothing
    returning assigne_id, statut)
  select pg_catalog.array_agg(n.assigne_id) filter (where n.statut = 'a_faire'),
         pg_catalog.count(*) filter (where n.statut = 'a_faire')
    into v_assignes, v_nb
    from nouvelles n;
  perform pg_catalog.set_config('capsul.taches', '', true);
  perform private.notifier_taches(o.client_id, o.id, v_assignes);
  return v_nb;
end
$$;

-- Version de v2_rappels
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

drop function private.jour_ouvre(date, int);
