-- Opérations : droits, règles, événements, vues et fusion de clients (sprint 2, spécification docs/v2/phase-1.md,
-- sections 2.3 à 2.7 et 7, option 2 décidée le 3 décembre 2026 ; calendrier 2.9).
--
-- Objet :
--   1. droits (option 2) : tout compte actif lit les opérations, leurs intervenants, leurs partenaires et le fil
--      d'activité ; le chargé du client, les intervenants de l'une de ses opérations et les admins les
--      modifient (tout le monde tant que le client n'a pas de chargé actif). « Rejoindre » ajoute la personne
--      comme intervenant suivi. Aucune suppression d'opération. Les fiches rattachées à un client se lisent
--      comme le client (consultation seulement : l'écriture reste au propriétaire, policy projects_owner) ;
--   2. règles des opérations (b_operations_avant) : l'étape Terminée entraîne le statut terminée et en sortir
--      remet en cours ; date de clôture posée par la base ; motif « archivé dans Notion » réservé à la reprise ;
--      client changé par un admin seulement ; référent actif, changé par lui-même ou par un admin. Colonnes de
--      la reprise figées (b_figer_reprise) ; colonnes d'audit (b_audit) ; auteur et date des intervenants et
--      des partenaires d'opération posés par la base (b_horodatage) ;
--   3. effets (c_, security definer) : le référent est toujours intervenant « charge » (l'ancien passe
--      « suivi » et ses tâches « chargé » ouvertes suivent) ; la déco par défaut rejoint une opération locative
--      ou RP à sa création ; événements du fil (operation_creee, etape, statut, charge, modification,
--      client_cree, statut_client, client_charge, membre_ajoute, membre_retire, partenaire_ajoute, fiche_liee),
--      avec l'auteur, l'avant et l'après. Rien de tout cela pendant la reprise, sauf le référent intervenant ;
--   4. vues clients_liste (statut affiché déduit des opérations, client à attribuer) et operations_tableau
--      (security_invoker : la RLS de l'appelant s'applique) ;
--   5. public.fusionner_clients(p_source, p_cible) : réservée aux admins, déplace tout vers la cible puis
--      supprime la source devenue vide ; les pages Notion de la source (reprise.correspondances) désignent
--      ensuite la cible.
-- Hors de ce sprint (2.9) : notifications (sprint 3), commentaires et mentions (sprint 3), tâches générées
-- (sprint 4), documents et mails (sprint 5).
--
-- Effet sur l'application en service : aucun. Les tables du suivi sont vides en production et les écrans sont
-- derrière SUIVI_ACTIF. projects reçoit une policy de lecture des fiches rattachées (aucune fiche ne l'est) et
-- un trigger c_projects_client qui ne fait rien tant que client_id ne change pas.
--
-- Prérequis : les migrations du sprint 1 (v2_socle, v2_squelette, v2_droits_clients, v2_rpc_clients).
-- À appliquer dans une seule transaction (apply_migration le fait). Bornes en tête, comme le socle (voir son
-- en-tête) : 5 s pour chaque attente d'un verrou (lock_timeout), 6 s pour toute la migration
-- (transaction_timeout, connexion coupée au-delà). Les create policy de postgres verrouillent aussi auth,
-- storage et realtime (supautils 3.4.0) ; create policy et create trigger verrouillent un instant projects,
-- clients et les tables des opérations : les pages qui lisent les fiches attendent derrière elle. En cas
-- d'attente, la migration s'annule sans rien changer et se relance. En cas d'interblocage, PostgreSQL annule soit
-- la migration, soit l'opération de l'autre session. Appliquer en heure creuse.
--
-- Annulation : supabase/retour_arriere/ (même nom de fichier), sous le nom annulation_operations.

set local lock_timeout = '5s';
set local transaction_timeout = '6s';

-- 1. Gardes et horodatage (b_, before) ------------------------------------------------------------------------

-- Colonnes de la reprise sur operations : posées par la reprise seulement, jamais modifiables depuis l'API.
create or replace function private.figer_reprise_operations() returns trigger
language plpgsql set search_path = '' as $$
begin
  if private.en_reprise() or auth.uid() is null then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.notion_id := null;
    new.import_notion := null;
    new.charge_historique := null;
    new.intervenants_historiques := '{}';
  else
    new.notion_id := old.notion_id;
    new.import_notion := old.import_notion;
    new.charge_historique := old.charge_historique;
    new.intervenants_historiques := old.intervenants_historiques;
  end if;
  return new;
end
$$;
comment on function private.figer_reprise_operations() is
  'Trigger b_figer_reprise (operations) : notion_id, import_notion, charge_historique et intervenants_historiques non modifiables depuis l''API.';

create or replace function private.operations_avant() returns trigger
language plpgsql set search_path = '' as $$
begin
  -- Étape Terminée et statut terminée vont ensemble ; sortir de Terminée remet en cours (aussi en reprise)
  if new.etape = 'terminee' then
    new.statut := 'terminee';
  elsif new.statut = 'terminee' and tg_op = 'UPDATE' and old.etape = 'terminee' then
    new.statut := 'en_cours';
  end if;
  if new.statut <> 'abandonnee' then
    new.motif_abandon := null;
  end if;
  if private.en_reprise() then
    return new;
  end if;
  -- Appelant connecté mais inactif : la RLS refusera l'écriture (42501). Rien n'est vérifié pour lui, sinon
  -- compte_inactif lui dirait quels comptes sont encore actifs.
  if auth.uid() is not null and not private.est_membre_actif() then
    return new;
  end if;
  -- Clôture : date posée par la base au passage en terminée ou abandonnée, vidée à la réouverture
  if new.statut in ('terminee', 'abandonnee') then
    new.date_cloture := case when tg_op = 'UPDATE' and old.statut in ('terminee', 'abandonnee')
                             then old.date_cloture else private.aujourdhui() end;
  else
    new.date_cloture := null;
  end if;
  if new.motif_abandon = 'archive_notion'
     and (tg_op = 'INSERT' or new.motif_abandon is distinct from old.motif_abandon) then
    raise exception 'motif_reserve_reprise';
  end if;
  if tg_op = 'UPDATE' and new.client_id is distinct from old.client_id and not private.is_admin() then
    raise exception 'changement_client_reserve';
  end if;
  -- Référent : mêmes règles que le chargé d'un client (private.clients_avant)
  if new.charge_id is not null and (tg_op = 'INSERT' or new.charge_id is distinct from old.charge_id)
     and not private.compte_actif(new.charge_id) then
    raise exception 'compte_inactif';
  end if;
  if tg_op = 'UPDATE' and old.charge_id is not null and new.charge_id is distinct from old.charge_id
     and private.compte_actif(old.charge_id) and old.charge_id <> (select auth.uid()) and not private.is_admin() then
    raise exception 'reattribution_reservee';
  end if;
  return new;
end
$$;
comment on function private.operations_avant() is
  'Trigger b_operations_avant : étape et statut, date de clôture, motif réservé à la reprise, client changé par un admin, référent actif et protégé.';

-- Auteur et date d'ajout d'un intervenant ou d'un partenaire d'opération : posés par la base (hors reprise).
create or replace function private.horodater_lien() returns trigger
language plpgsql set search_path = '' as $$
begin
  if private.en_reprise() then
    return new;
  end if;
  if tg_table_name = 'operation_membres' then
    if tg_op = 'INSERT' then
      new.ajoute_par := auth.uid();
      new.ajoute_le := pg_catalog.now();
    else
      new.ajoute_par := old.ajoute_par;
      new.ajoute_le := old.ajoute_le;
    end if;
  else
    if tg_op = 'INSERT' then
      new.created_by := auth.uid();
      new.created_at := pg_catalog.now();
    else
      new.created_by := old.created_by;
      new.created_at := old.created_at;
    end if;
  end if;
  return new;
end
$$;
comment on function private.horodater_lien() is
  'Trigger b_horodatage (operation_membres, operation_partenaires) : auteur et date posés par la base.';

create trigger b_audit before insert or update on public.operations
  for each row execute function private.horodater();
create trigger b_figer_reprise before insert or update on public.operations
  for each row execute function private.figer_reprise_operations();
create trigger b_operations_avant before insert or update on public.operations
  for each row execute function private.operations_avant();
create trigger b_horodatage before insert or update on public.operation_membres
  for each row execute function private.horodater_lien();
create trigger b_horodatage before insert or update on public.operation_partenaires
  for each row execute function private.horodater_lien();

-- 2. Événements du fil (c_, after, security definer) ---------------------------------------------------------

-- Seul point d'écriture des événements : auteur = l'appelant (vide pour un automatisme), date posée par la base.
create or replace function private.ecrire_evenement(p_client uuid, p_operation uuid, p_evenement text, p_donnees jsonb)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.activites (client_id, operation_id, type, evenement, auteur_id, donnees)
  values (p_client, p_operation, 'evenement', p_evenement, auth.uid(), coalesce(p_donnees, '{}'));
end
$$;
comment on function private.ecrire_evenement(uuid, uuid, text, jsonb) is
  'Écrit un événement du fil (auteur : l''appelant). Appelée par les triggers c_ seulement.';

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

create or replace function private.operation_partenaires_apres() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_client uuid;
begin
  if private.en_reprise() then
    return null;
  end if;
  select o.client_id into v_client from public.operations o where o.id = new.operation_id;
  if v_client is not null then
    perform private.ecrire_evenement(v_client, new.operation_id, 'partenaire_ajoute',
      pg_catalog.jsonb_build_object('partenaire_id', new.partenaire_id, 'role', new.role));
  end if;
  return null;
end
$$;
comment on function private.operation_partenaires_apres() is
  'Trigger c_operation_partenaires_apres : événement partenaire_ajoute.';

-- Fiche rattachée à un client (ou changée de client) : l'appelant doit voir ce client, puis l'événement
-- fiche_liee est écrit sur le client.
create or replace function private.projects_client() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.client_id is null or private.en_reprise() then
    return null;
  end if;
  if auth.uid() is not null and not private.peut_voir_client(new.client_id) then
    raise exception 'client_invisible';
  end if;
  perform private.ecrire_evenement(new.client_id, null, 'fiche_liee',
    pg_catalog.jsonb_build_object('fiche_id', new.id,
                                  'ancien_client', case when tg_op = 'UPDATE' then old.client_id end));
  return null;
end
$$;
comment on function private.projects_client() is
  'Trigger c_projects_client : fiche rattachée à un client visible, événement fiche_liee.';

create trigger c_operations_apres after insert or update on public.operations
  for each row execute function private.operations_apres();
create trigger c_clients_apres after insert or update on public.clients
  for each row execute function private.clients_apres();
create trigger c_membres_apres after insert or delete on public.operation_membres
  for each row execute function private.membres_apres();
create trigger c_operation_partenaires_apres after insert on public.operation_partenaires
  for each row execute function private.operation_partenaires_apres();
-- Fiches : à l'insertion d'une fiche rattachée, et quand client_id change vraiment (réécrire la même valeur ne
-- rattache rien)
create trigger c_projects_client after insert on public.projects
  for each row when (new.client_id is not null)
  execute function private.projects_client();
create trigger c_projects_client_change after update of client_id on public.projects
  for each row when (new.client_id is not null and old.client_id is distinct from new.client_id)
  execute function private.projects_client();

-- 3. Droits (option 2) ---------------------------------------------------------------------------------------

create policy operations_lire on public.operations for select to authenticated
  using (private.peut_voir_client(client_id));
create policy operations_creer on public.operations for insert to authenticated
  with check (private.peut_modifier_client(client_id));
create policy operations_modifier on public.operations for update to authenticated
  using (private.peut_modifier_client(client_id)) with check (private.peut_modifier_client(client_id));
-- Aucune policy de suppression : une opération créée par erreur passe abandonnée (motif doublon ou autre).

create policy operation_membres_lire on public.operation_membres for select to authenticated
  using (exists (select 1 from public.operations o where o.id = operation_id));   -- la RLS d'operations s'applique
create policy operation_membres_ajouter on public.operation_membres for insert to authenticated with check (
  role <> 'charge' and (                                      -- le référent est posé par trigger, jamais à la main
    (user_id = (select auth.uid()) and role = 'suivi' and exists (select 1 from public.operations o where o.id = operation_id))
    or private.peut_modifier_operation(operation_id)));       -- « Rejoindre », ou ajout par qui peut modifier
create policy operation_membres_retirer on public.operation_membres for delete to authenticated using (
  role <> 'charge' and (user_id = (select auth.uid()) or private.peut_modifier_operation(operation_id)));

create policy operation_partenaires_lire on public.operation_partenaires for select to authenticated
  using (exists (select 1 from public.operations o where o.id = operation_id));
create policy operation_partenaires_ajouter on public.operation_partenaires for insert to authenticated
  with check (private.peut_modifier_operation(operation_id));
create policy operation_partenaires_retirer on public.operation_partenaires for delete to authenticated
  using (private.peut_modifier_operation(operation_id));

-- Fil : lecture comme le client ; les événements ne viennent que des triggers (commentaires : sprint 3)
create policy activites_lire on public.activites for select to authenticated
  using (private.peut_voir_client(client_id));

-- Fiches rattachées : lisibles comme leur client, en consultation (s'ajoute à projects_owner, qui garde
-- l'écriture au propriétaire). Les photos suivent : project_images_lire lit à travers la RLS des fiches.
create policy projects_lire_rattachees on public.projects for select to authenticated
  using (client_id is not null and private.peut_voir_client(client_id));

-- 4. Vues (security_invoker : la RLS de l'appelant s'applique) -----------------------------------------------

create view public.clients_liste with (security_invoker = true) as
select c.*,
       case when exists (select 1 from public.operations o
                          where o.client_id = c.id and o.statut = 'en_cours' and o.etape <> 'sous_offre') then 'sous_projet'
            when exists (select 1 from public.operations o
                          where o.client_id = c.id and o.statut = 'en_cours') then 'sous_offre'
            when exists (select 1 from public.operations o
                          where o.client_id = c.id and o.statut = 'standby') then 'standby'
            else c.statut end as statut_affiche,
       (c.charge_id is null or not private.compte_actif(c.charge_id)) as a_attribuer
  from public.clients c;
comment on view public.clients_liste is
  'Clients avec le statut affiché (Sous projet, Sous offre ou Standby déduits des opérations, sinon le statut saisi) et « à attribuer ».';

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

-- Lecture seule, quelle que soit l'image : la production (17.6) donne par défaut tous les droits sur une nouvelle
-- vue à anon, authenticated et service_role, les images récentes (17.12) aucun.
revoke all on public.clients_liste, public.operations_tableau from public, anon, authenticated, service_role;
grant select on public.clients_liste, public.operations_tableau to authenticated, service_role;

-- 5. Fusion de deux clients en double (admins) ---------------------------------------------------------------

create or replace function public.fusionner_clients(p_source uuid, p_cible uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_source public.clients;
  v_cible public.clients;
begin
  if not private.is_admin() then
    raise exception 'acces_refuse' using errcode = '42501';
  end if;
  if p_source is null or p_cible is null or p_source = p_cible then
    raise exception 'fusion_invalide';
  end if;
  select * into v_source from public.clients where id = p_source for update;
  select * into v_cible from public.clients where id = p_cible for update;
  if v_source.id is null or v_cible.id is null then
    raise exception 'client_introuvable';
  end if;

  -- 1. Opérations et fiches : la clé composite (vérifiée à la validation) les fait voyager ensemble, la cascade
  --    fait suivre leur fil, leurs tâches, leurs documents et leurs mails.
  update public.operations set client_id = p_cible where client_id = p_source;
  update public.projects set client_id = p_cible where client_id = p_source;

  -- 2. Personnes, dédoublonnées par mail : la personne de la cible complète ses champs vides, celle de la source
  --    disparaît ; la personne principale de la cible le reste.
  update public.contacts t
     set prenom = coalesce(t.prenom, s.prenom), nom = coalesce(t.nom, s.nom), telephone = coalesce(t.telephone, s.telephone)
    from public.contacts s
   where s.client_id = p_source and t.client_id = p_cible and s.email is not null and s.email = t.email;
  -- Reprise : une page Notion qui désignait la personne en double désigne désormais celle de la cible (sinon une
  -- reprise rejouée la recréerait). Le schéma reprise peut ne pas exister (après annulation_reprise).
  if pg_catalog.to_regclass('reprise.correspondances') is not null then
    update reprise.correspondances r
       set cible_id = t.id::text
      from public.contacts s
      join public.contacts t on t.client_id = p_cible and t.email = s.email
     where s.client_id = p_source and s.email is not null
       and r.table_cible = 'contacts' and r.cible_id = s.id::text;
  end if;
  delete from public.contacts s
   using public.contacts t
   where s.client_id = p_source and t.client_id = p_cible and s.email is not null and s.email = t.email;
  update public.contacts set est_principal = false
   where client_id = p_source and est_principal
     and exists (select 1 from public.contacts t where t.client_id = p_cible and t.est_principal);
  update public.contacts set client_id = p_cible where client_id = p_source;

  -- 3. Fil, tâches, documents et mails du client lui-même (ceux des opérations ont suivi), notifications
  update public.taches s set modele_id = null           -- une tâche de modèle déjà présente chez la cible
   where s.client_id = p_source and s.operation_id is null and s.modele_id is not null
     and exists (select 1 from public.taches t
                  where t.client_id = p_cible and t.operation_id is null and t.modele_id = s.modele_id);
  update public.activites set client_id = p_cible where client_id = p_source and operation_id is null;
  update public.taches set client_id = p_cible where client_id = p_source and operation_id is null;
  update public.documents set client_id = p_cible where client_id = p_source and operation_id is null;
  update public.emails set client_id = p_cible where client_id = p_source and operation_id is null;
  update public.notifications set client_id = p_cible where client_id = p_source;

  -- 4. Villes recherchées, critères et notes réunis ; parrainages qui désignaient la source
  insert into public.client_villes (client_id, ville_id)
  select p_cible, cv.ville_id from public.client_villes cv where cv.client_id = p_source
  on conflict do nothing;
  delete from public.client_villes where client_id = p_source;
  update public.clients c
     set notes = case when v_source.notes is null or btrim(v_source.notes) = '' then c.notes
                      when c.notes is null or btrim(c.notes) = '' then v_source.notes
                      else c.notes || E'\n\n' || v_source.notes end,
         exploitations_recherchees = (select coalesce(pg_catalog.array_agg(distinct e order by e), '{}')
                                        from pg_catalog.unnest(c.exploitations_recherchees || v_source.exploitations_recherchees) as e),
         villes_hors_catalogue = (select coalesce(pg_catalog.array_agg(distinct h order by h), '{}')
                                    from pg_catalog.unnest(c.villes_hors_catalogue || v_source.villes_hors_catalogue) as h),
         ville_indifferente = c.ville_indifferente or v_source.ville_indifferente,
         budget = coalesce(c.budget, v_source.budget),
         charge_id = case when c.charge_id is null and v_source.charge_id is not null
                               and private.compte_actif(v_source.charge_id) then v_source.charge_id
                          else c.charge_id end,
         parrain_client_id = case when c.parrain_client_id = p_source then null else c.parrain_client_id end
   where c.id = p_cible;
  update public.clients set parrain_client_id = p_cible where parrain_client_id = p_source;

  -- 5. Reprise : les pages Notion du client source désignent désormais la cible (spécification, section 10 : un
  --    client fusionné a plusieurs pages qui pointent vers lui). Ses opérations, personnes déplacées, fil et
  --    documents gardent leur identifiant ; ses villes recherchées se recalculent depuis la page du client.
  if pg_catalog.to_regclass('reprise.correspondances') is not null then
    update reprise.correspondances set cible_id = p_cible::text
     where table_cible = 'clients' and cible_id = p_source::text;
  end if;

  -- 6. Trace sur la cible, puis suppression de la source devenue vide (clés en RESTRICT : rien ne doit rester)
  perform private.ecrire_evenement(p_cible, null, 'modification',
    pg_catalog.jsonb_build_object('fusion', pg_catalog.jsonb_build_object(
      'source_id', p_source, 'source_nom', v_source.nom, 'source_notion_id', v_source.notion_id)));
  delete from public.clients where id = p_source;
end
$$;
comment on function public.fusionner_clients(uuid, uuid) is
  'Fusionne deux clients en double (admins) : tout passe sur la cible, la source disparaît, un événement le trace.';

-- 6. Droits d'exécution ---------------------------------------------------------------------------------------

revoke execute on function private.figer_reprise_operations(), private.operations_avant(), private.horodater_lien(),
  private.ecrire_evenement(uuid, uuid, text, jsonb), private.operations_apres(), private.clients_apres(),
  private.membres_apres(), private.operation_partenaires_apres(), private.projects_client()
  from public, anon, authenticated;
revoke execute on function public.fusionner_clients(uuid, uuid) from public, anon;
grant execute on function public.fusionner_clients(uuid, uuid) to authenticated, service_role;

-- 7. Contrôle final -------------------------------------------------------------------------------------------

do $$
declare
  v_manquants text;
begin
  select pg_catalog.string_agg(x.objet, ', ' order by x.objet)
    into v_manquants
    from (
      select pg_catalog.format('policy %s', p) as objet
        from pg_catalog.unnest(array['operations_lire', 'operations_creer', 'operations_modifier',
                                     'operation_membres_lire', 'operation_membres_ajouter', 'operation_membres_retirer',
                                     'operation_partenaires_lire', 'operation_partenaires_ajouter',
                                     'operation_partenaires_retirer', 'activites_lire', 'projects_lire_rattachees']) as p
       where not exists (select 1 from pg_catalog.pg_policies where schemaname = 'public' and policyname = p)
      union all
      select pg_catalog.format('vue %s', v)
        from pg_catalog.unnest(array['clients_liste', 'operations_tableau']) as v
       where not exists (select 1 from pg_catalog.pg_class c
                          where c.oid = pg_catalog.to_regclass('public.' || v)
                            and 'security_invoker=true' = any (coalesce(c.reloptions, '{}')))
      union all
      select 'exécution de fusionner_clients par anon'
       where pg_catalog.has_function_privilege('anon', 'public.fusionner_clients(uuid, uuid)', 'execute')
    ) as x;
  if v_manquants is not null then
    raise exception 'v2_operations annulée : contrôle final en échec (%). Rien n''a été changé.', v_manquants;
  end if;
end $$;
