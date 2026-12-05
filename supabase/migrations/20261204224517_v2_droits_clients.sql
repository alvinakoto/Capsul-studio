-- Droits des clients, personnes, villes recherchées et partenaires (sprint 1, spécification docs/v2/phase-1.md,
-- section 7, option 2 décidée le 3 décembre : lecture commune, modification par les intervenants).
--
-- Objet :
--   1. fonctions de droits : private.est_intervenant_client, peut_voir_client et peut_modifier_client (corps
--      de l'option 2), peut_voir_confidentiel, peut_modifier_operation, telles que spécifiées ;
--   2. triggers de garde dont l'option 2 a besoin dès le premier jour sur ces tables : b_audit (clients,
--      partenaires), b_figer_reprise et b_clients_avant (clients), b_dates (contacts : created_at posé par la
--      base à l'insertion et figé ensuite, updated_at à chaque modification ; nommé autrement que le
--      b_horodatage de la spécification 2.6, qui pose aussi un auteur). Écart assumé avec le calendrier 2.9,
--      qui les plaçait au sprint 2 : sans b_clients_avant, n'importe quel intervenant remplacerait le chargé
--      actif d'un collègue, et creer_client (migration suivante) s'appuie sur la vérification du compte
--      actif. Aucun trigger d'événement ni de notification ;
--   3. policies : clients (lire, créer, modifier ; aucune suppression), contacts et client_villes (lire par
--      peut_voir_client, ajouter, modifier, supprimer par peut_modifier_client), partenaires (lire, ajouter,
--      modifier par l'équipe active ; aucune suppression) ;
--   4. droits de service_role, rôle des traitements serveur prévus par la spécification (mails des
--      notifications, mails entrants de la Phase 2) : usage du schéma private et exécution de
--      private.en_reprise(), est_membre_actif(), compte_actif(uuid), is_admin() et normaliser(text). Les triggers
--      SECURITY INVOKER ci-dessus (horodater, clients_avant, figer_reprise, dater) et les index de clients et de
--      partenaires sur private.normaliser() les appellent avec les droits de service_role : sans eux, toute
--      écriture de service_role dans clients, partenaires ou contacts échoue (« permission denied for schema
--      private »). Écart assumé : la spécification ne donne aucun droit à service_role sur private. Aucune
--      table de private ne lui est ouverte, ni aucune autre fonction.
--
-- Règles de l'option 2 :
--   - tout membre actif lit les clients, leurs personnes et leurs villes recherchées ;
--   - modifient un client : son chargé, les intervenants de l'une de ses opérations et les admins ; tout
--     membre actif tant que le client n'a pas de chargé actif (pour se l'attribuer) ;
--   - un chargé actif ne change que par lui-même ou par un admin (b_clients_avant) ; un chargé attribué est
--     toujours un compte actif. Un compte connecté mais inactif n'apprend pas si un compte est actif : ses
--     écritures sont refusées par la RLS (42501) avant tout contrôle du chargé.
--
-- Prérequis : les migrations v2_socle et v2_squelette.
-- À appliquer dans une seule transaction (apply_migration le fait). Bornes en tête, comme le socle (voir son
-- en-tête) : 5 s pour chaque attente d'un verrou (lock_timeout), 6 s pour toute la migration
-- (transaction_timeout, connexion coupée au-delà). Les create policy de postgres verrouillent aussi auth,
-- storage et realtime (supautils 3.4.0) ; en cas d'attente, la migration s'annule sans rien changer et se
-- relance. En cas d'interblocage, PostgreSQL annule soit la migration, soit l'opération de l'autre session.
--
-- Effet sur l'application en service : aucun (tables encore inutilisées par le code, aucun code en
-- service_role).
--
-- Annulation (par apply_migration sous le nom annulation_droits_clients, dans une transaction, après avoir
-- annulé la migration des RPC) :
--   drop policy clients_lire, clients_creer, clients_modifier on public.clients (une instruction par policy),
--     de même contacts_*, client_villes_*, partenaires_* ;
--   drop trigger b_audit on public.clients ; drop trigger b_audit on public.partenaires ;
--   drop trigger b_clients_avant on public.clients ; drop trigger b_figer_reprise on public.clients ;
--   drop trigger b_dates on public.contacts ;
--   drop function private.peut_modifier_operation(uuid), private.peut_voir_confidentiel(uuid),
--     private.peut_modifier_client(uuid), private.peut_voir_client(uuid), private.est_intervenant_client(uuid),
--     private.clients_avant(), private.figer_reprise(), private.dater() ;
--   revoke execute on function private.en_reprise(), private.est_membre_actif(), private.compte_actif(uuid),
--     private.is_admin(), private.normaliser(text) from service_role ;
--   revoke usage on schema private from service_role.

-- Au-delà de 5 s d'attente d'un verrou, ou de 6 s pour toute la migration, elle s'annule sans rien changer.
set local lock_timeout = '5s';
set local transaction_timeout = '6s';

-- 1. Fonctions de droits ---------------------------------------------------------------------------------

-- Chargé du client, ou intervenant de l'une de ses opérations.
create or replace function private.est_intervenant_client(p_client uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.clients c where c.id = p_client and c.charge_id = (select auth.uid()))
      or exists (select 1 from public.operation_membres m join public.operations o on o.id = m.operation_id
                  where o.client_id = p_client and m.user_id = (select auth.uid()))
$$;
comment on function private.est_intervenant_client(uuid) is
  'Vrai si l''appelant est le chargé du client ou un intervenant de l''une de ses opérations.';

-- Option 2 : lecture commune.
create or replace function private.peut_voir_client(p_client uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.est_membre_actif()
$$;
comment on function private.peut_voir_client(uuid) is
  'Droit de lecture d''un client et de ce qui s''y rattache. Option 2 : tout membre actif.';

-- Option 2 : modification par le chargé, les intervenants et les admins, ou par tous sans chargé actif.
create or replace function private.peut_modifier_client(p_client uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.est_membre_actif() and (private.is_admin()
    or exists (select 1 from public.clients c where c.id = p_client
               and (c.charge_id is null or not private.compte_actif(c.charge_id)))
    or private.est_intervenant_client(p_client))
$$;
comment on function private.peut_modifier_client(uuid) is
  'Droit de modification d''un client. Option 2 : chargé, intervenants, admins, ou tous si aucun chargé actif.';

-- Pièces confidentielles (sprint 5) : chargé du client, référent de l'une de ses opérations, admins.
create or replace function private.peut_voir_confidentiel(p_client uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.est_membre_actif() and (private.is_admin()
    or exists (select 1 from public.clients c where c.id = p_client and c.charge_id = (select auth.uid()))
    or exists (select 1 from public.operations o where o.client_id = p_client and o.charge_id = (select auth.uid())))
$$;
comment on function private.peut_voir_confidentiel(uuid) is
  'Droit de lire les pièces confidentielles d''un client : son chargé, le référent d''une opération, les admins.';

create or replace function private.peut_modifier_operation(p_op uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.peut_modifier_client((select client_id from public.operations where id = p_op))
$$;
comment on function private.peut_modifier_operation(uuid) is
  'Droit de modification d''une opération : celui de son client.';

-- 2. Triggers de garde -------------------------------------------------------------------------------------

-- notion_id et import_notion ne sont posés que par la reprise et ne se modifient jamais depuis l'API.
-- Version clients ; operations (charge_historique, intervenants_historiques) et documents (notion_ref)
-- s'y ajouteront aux sprints 2 et 5.
create or replace function private.figer_reprise() returns trigger
language plpgsql set search_path = '' as $$
begin
  if private.en_reprise() or auth.uid() is null then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.notion_id := null;
    new.import_notion := null;
  else
    new.notion_id := old.notion_id;
    new.import_notion := old.import_notion;
  end if;
  return new;
end
$$;
comment on function private.figer_reprise() is
  'Trigger b_figer_reprise : colonnes de la reprise Notion non modifiables depuis l''API.';

-- Un chargé attribué est un compte actif ; un chargé actif ne change que par lui-même ou par un admin.
create or replace function private.clients_avant() returns trigger
language plpgsql set search_path = '' as $$
begin
  if private.en_reprise() then
    return new;
  end if;
  -- Appelant connecté mais inactif : ce trigger passe avant la RLS, qui refusera l'écriture (42501). Rien n'est
  -- vérifié pour lui, sinon compte_inactif lui dirait quels comptes sont encore actifs.
  if auth.uid() is not null and not private.est_membre_actif() then
    return new;
  end if;
  -- Origine « inconnue » : réservée à la reprise (décision d'Alvin, 4 décembre 2026). Un client repris garde
  -- la sienne tant qu'on ne la change pas ; on ne peut ni créer un client ainsi, ni y revenir.
  if new.origine = 'inconnue' and (tg_op = 'INSERT' or new.origine is distinct from old.origine) then
    raise exception 'origine_obligatoire';
  end if;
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
comment on function private.clients_avant() is
  'Trigger b_clients_avant : chargé actif exigé, réattribution par le chargé en place ou un admin.';

-- Dates d'une table sans colonnes d'auteur (contacts) : created_at posé par la base à l'insertion (sauf en
-- reprise) et jamais modifiable ensuite, updated_at à chaque écriture. Jamais l'heure du téléphone.
create or replace function private.dater() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if not private.en_reprise() then
      new.created_at := pg_catalog.now();
    end if;
  else
    new.created_at := old.created_at;
  end if;
  new.updated_at := pg_catalog.now();
  return new;
end
$$;
comment on function private.dater() is
  'Trigger b_dates : created_at posé à l''insertion puis figé, updated_at à chaque écriture.';

-- Noms en b_ : gardes et horodatage, exécutés dans l'ordre alphabétique.
create trigger b_audit before insert or update on public.partenaires
  for each row execute function private.horodater();
create trigger b_audit before insert or update on public.clients
  for each row execute function private.horodater();
create trigger b_clients_avant before insert or update on public.clients
  for each row execute function private.clients_avant();
create trigger b_figer_reprise before insert or update on public.clients
  for each row execute function private.figer_reprise();
create trigger b_dates before insert or update on public.contacts
  for each row execute function private.dater();

-- 3. Policies ------------------------------------------------------------------------------------------------

-- Clients. Aucune policy de suppression, admins compris (section 7, point 7).
create policy clients_lire on public.clients for select to authenticated
  using (private.peut_voir_client(id));
create policy clients_creer on public.clients for insert to authenticated
  with check ((select private.est_membre_actif()));
create policy clients_modifier on public.clients for update to authenticated
  using (private.peut_modifier_client(id))
  with check (private.peut_modifier_client(id));

-- Personnes.
create policy contacts_lire on public.contacts for select to authenticated
  using (private.peut_voir_client(client_id));
create policy contacts_ajouter on public.contacts for insert to authenticated
  with check (private.peut_modifier_client(client_id));
create policy contacts_modifier on public.contacts for update to authenticated
  using (private.peut_modifier_client(client_id))
  with check (private.peut_modifier_client(client_id));
create policy contacts_supprimer on public.contacts for delete to authenticated
  using (private.peut_modifier_client(client_id));

-- Villes recherchées.
create policy client_villes_lire on public.client_villes for select to authenticated
  using (private.peut_voir_client(client_id));
create policy client_villes_ajouter on public.client_villes for insert to authenticated
  with check (private.peut_modifier_client(client_id));
create policy client_villes_modifier on public.client_villes for update to authenticated
  using (private.peut_modifier_client(client_id))
  with check (private.peut_modifier_client(client_id));
create policy client_villes_supprimer on public.client_villes for delete to authenticated
  using (private.peut_modifier_client(client_id));

-- Partenaires : l'équipe active lit, ajoute, modifie et désactive ; aucune suppression (point 8).
create policy partenaires_lire on public.partenaires for select to authenticated
  using ((select private.est_membre_actif()));
create policy partenaires_ajouter on public.partenaires for insert to authenticated
  with check ((select private.est_membre_actif()));
create policy partenaires_modifier on public.partenaires for update to authenticated
  using ((select private.est_membre_actif()))
  with check ((select private.est_membre_actif()));

-- 4. Droits d'exécution ----------------------------------------------------------------------------------

revoke execute on function private.est_intervenant_client(uuid), private.peut_voir_client(uuid),
  private.peut_modifier_client(uuid), private.peut_voir_confidentiel(uuid), private.peut_modifier_operation(uuid),
  private.figer_reprise(), private.clients_avant(), private.dater()
  from public, anon;
-- est_intervenant_client n'est appelée que par peut_modifier_client (SECURITY DEFINER) ; fonctions de trigger.
revoke execute on function private.est_intervenant_client(uuid), private.figer_reprise(), private.clients_avant(),
  private.dater()
  from authenticated;
-- Lues par les policies (celles des sprints 2 à 5 pour peut_modifier_operation et peut_voir_confidentiel).
grant execute on function private.peut_voir_client(uuid), private.peut_modifier_client(uuid),
  private.peut_modifier_operation(uuid), private.peut_voir_confidentiel(uuid)
  to authenticated;
-- service_role (traitements serveur, sans jeton d'utilisateur ; la RLS ne s'applique pas à lui) : les triggers
-- SECURITY INVOKER de clients, partenaires et contacts et les index sur private.normaliser() s'exécutent avec
-- ses droits. Rien d'autre dans private : ni table, ni autre fonction.
grant usage on schema private to service_role;
grant execute on function private.en_reprise(), private.est_membre_actif(), private.compte_actif(uuid),
  private.is_admin(), private.normaliser(text)
  to service_role;

-- Contrôle final : aucune fonction de private exécutable par public ou anon.
do $$
declare
  v_ouvertes text;
begin
  select string_agg(p.oid::regprocedure::text, ', ')
    into v_ouvertes
    from pg_catalog.pg_proc p
   where p.pronamespace = 'private'::regnamespace
     and (pg_catalog.has_function_privilege('public', p.oid, 'execute')
          or pg_catalog.has_function_privilege('anon', p.oid, 'execute'));
  if v_ouvertes is not null then
    raise exception 'droits annulés : fonctions de private exécutables par public ou anon (%)', v_ouvertes;
  end if;
end $$;
