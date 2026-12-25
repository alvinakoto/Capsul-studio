-- Deux règles validées par Alvin le 24 décembre 2026, après la recette du sprint 4 (docs/v2/sprint-4/README.md,
-- section 9).
--
-- Objet :
--   1. une échéance calculée par Studio ne tombe plus un samedi ni un dimanche : elle passe au lundi. Une tâche à faire
--      avant une date (finitions, ménage) revient au vendredi : le lundi, il serait trop tard. Une échéance choisie par
--      quelqu'un ne bouge pas, ni aucune date du dossier. Un seul point de passage, private.taches_avant (création,
--      recalcul, client, import) ; modeles_etape et preparer_taches_etape montrent et testent la même date ;
--   2. compromis prévu : le référent est prévenu 7 jours avant (étape Offre validée, compromis pas encore signé), dans
--      Studio et dans le mail du matin.
-- Les jours fériés ne comptent pas comme des week-ends.
--
-- Effet sur l'application en service : aucun, les tables du suivi sont vides en production. Les échéances automatiques
-- déjà posées un week-end, sur des tâches à faire, sont décalées par la migration.
--
-- Prérequis : v2_taches et v2_rappels. À appliquer dans une seule transaction (apply_migration le fait). Bornes en tête,
-- comme les autres migrations : 5 s pour chaque attente d'un verrou, 6 s en tout. Aucune policy, aucune table modifiée.
--
-- Annulation : supabase/retour_arriere/ (même nom de fichier), sous le nom annulation_regles_echeances.

set local lock_timeout = '5s';
set local transaction_timeout = '6s';

-- 0. Prérequis -----------------------------------------------------------------------------------------------

do $$
begin
  if pg_catalog.to_regprocedure('private.taches_avant()') is null
     or pg_catalog.to_regprocedure('private.jalons_a_rappeler(date)') is null then
    raise exception 'v2_regles_echeances annulée : prérequis absents (v2_taches et v2_rappels). Rien n''a été changé.';
  end if;
end $$;

-- 1. Jours ouvrés ----------------------------------------------------------------------------------------------

create or replace function private.jour_ouvre(p_date date, p_jours int) returns date
language sql immutable set search_path = '' as $$
  select case pg_catalog.date_part('isodow', p_date)
           when 6 then p_date + case when p_jours < 0 then -1 else 2 end
           when 7 then p_date + case when p_jours < 0 then -2 else 1 end
           else p_date end
$$;
comment on function private.jour_ouvre(date, int) is
  'Échéance hors week-end : le lundi qui suit, ou le vendredi d''avant pour une tâche à faire avant une date (p_jours négatif).';

-- Version de v2_taches, plus le décalage
create or replace function private.taches_avant() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_interne text := coalesce(pg_catalog.current_setting('capsul.taches', true), '');
begin
  if private.en_reprise() then
    if new.echeance_auto and new.echeance_ref is not null and (tg_op = 'INSERT' or new.echeance is distinct from old.echeance) then
      new.echeance := private.jour_ouvre(new.echeance, new.echeance_jours);
    end if;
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
  -- Calculée par Studio : jamais un samedi ni un dimanche. Une date choisie par quelqu'un reste la sienne.
  if new.echeance_auto and new.echeance_ref is not null and (tg_op = 'INSERT' or new.echeance is distinct from old.echeance) then
    new.echeance := private.jour_ouvre(new.echeance, new.echeance_jours);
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

-- Version de v2_taches, plus le décalage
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
         private.jour_ouvre(private.date_ref(o, m.echeance_ref, m.etape) + m.echeance_jours, m.echeance_jours)
    from private.modeles_applicables(o.id, private.rang_etape(o.etape) - 1, private.rang_etape(o.etape)) as m;
end
$$;

-- Version de v2_taches, plus le décalage (celle qui devient « dans 7 jours » comprise)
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
           case when x.repoussee then private.jour_ouvre(private.aujourdhui() + 7, 7) else x.echeance end, not x.repoussee,
           case when x.faite then 'faite' else 'a_faire' end, m.ordre
      from private.modeles_applicables(o.id, private.rang_etape(o.etape) - 1, private.rang_etape(o.etape)) as m
     cross join lateral (select private.jour_ouvre(private.date_ref(o, m.echeance_ref, m.etape) + m.echeance_jours, m.echeance_jours) as echeance,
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

-- Échéances automatiques déjà posées un week-end
do $$
begin
  perform pg_catalog.set_config('capsul.taches', 'recalcul', true);
  update public.taches set echeance = private.jour_ouvre(echeance, echeance_jours)
   where statut = 'a_faire' and echeance_auto and echeance_ref is not null
     and echeance is distinct from private.jour_ouvre(echeance, echeance_jours);
  perform pg_catalog.set_config('capsul.taches', '', true);
end $$;

-- 2. Rappel du compromis prévu ------------------------------------------------------------------------------------

-- Version de v2_rappels, plus le compromis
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
     ('compromis', o.date_compromis_prevue, array[7], 'charge',
      e.rang = private.rang_etape('offre_validee') and o.date_compromis is null),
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
  'Jalons d''opérations à rappeler un jour donné (compromis, prêt, acte, début des travaux, livraison) : seuil franchi et destinataires.';

-- 3. Droits d'exécution et contrôle final ----------------------------------------------------------------------------

-- taches_avant s'exécute avec les droits de qui écrit. Les fonctions remplacées gardent les leurs.
revoke all on function private.jour_ouvre(date, int) from public, anon, authenticated, service_role;
grant execute on function private.jour_ouvre(date, int) to authenticated, service_role;

do $$
begin
  if pg_catalog.has_function_privilege('anon', 'private.jour_ouvre(date, int)', 'execute')
     or not pg_catalog.has_function_privilege('authenticated', 'private.jour_ouvre(date, int)', 'execute')
     or pg_catalog.has_function_privilege('authenticated', 'private.jalons_a_rappeler(date)', 'execute')
     or pg_catalog.has_function_privilege('anon', 'public.preparer_taches_etape(uuid, uuid[])', 'execute')
     or private.jour_ouvre('2026-12-26', 3) <> '2026-12-28' or private.jour_ouvre('2026-12-27', -1) <> '2026-12-25' then
    raise exception 'v2_regles_echeances annulée : contrôle final en échec. Rien n''a été changé.';
  end if;
end $$;
