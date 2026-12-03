-- Socle de la v2 (sprint 1, spécification docs/v2/phase-1.md, section 2.1, et section 7 point 6).
--
-- Objet :
--   1. extensions pg_trgm et unaccent (schéma extensions) ;
--   2. users.actif et users.fonctions, activation de tous les comptes existants, contrôlée ;
--   3. fonctions du socle dans private (compte actif, admin, date de Paris, reprise, normalisation, horodatage) ;
--   4. contrôle du domaine à l'inscription par la base (handle_new_user) ; un nouveau compte est inactif ;
--   5. durcissement de l'existant : toutes les policies de projects, project_images, villes, users et des
--      buckets project-images et villes réécrites avec une clause « to » explicite et un compte actif exigé ;
--   6. annuaire : tout membre actif lit tous les comptes, chacun lit sa propre ligne même inactif.
--
-- Prérequis :
--   - le rôle admin de Lucas posé depuis le dashboard : la migration s'annule s'il n'y a pas exactement
--     2 comptes admin ;
--   - aucun compte hors du domaine capsul-france.com (dans public.users comme dans auth.users) : sinon la
--     migration s'annule en les listant ;
--   - la migration de base 20261203100000_schema_initial.sql.
--   À appliquer dans une seule transaction (apply_migration le fait) : tout passe ou rien ne change.
--
-- Effet sur l'application en service :
--   - comptes existants : tous activés, aucun changement visible (fiches, photos, villes, PDF) ;
--   - nouveau compte : inactif, il ne lit rien d'autre que sa propre ligne de users tant qu'un admin ne l'a
--     pas activé (écran « Compte en attente d'activation » à livrer avant toute nouvelle inscription) ;
--   - inscription hors domaine, même par appel direct à l'API : refusée par la base, signUp renvoie
--     « Database error saving new user » (traduction à ajouter dans translateAuthError) ;
--   - photos : seul le propriétaire de la fiche (ou un admin) dépose, remplace ou supprime un fichier de son
--     dossier ; après la suppression d'une fiche, son propriétaire peut encore effacer ses fichiers restés
--     dans le dossier (deleteProject supprime la ligne avant les fichiers) ;
--   - villes : inchangé pour les comptes actifs ; la lecture anonyme des 5 colonnes (PDF diagnostic) reste ;
--   - annuaire : nom, adresse, téléphone, rôle et fonctions de toute l'équipe lisibles par tout membre actif.
--
-- Étape à faire après l'application (SQL Editor du dashboard, par identifiant de compte) :
--   update public.users set fonctions = '{gestion}'          where id = '<uuid du compte admin d Alvin>';
--   update public.users set fonctions = '{direction,charge}' where id = '<uuid de Lucas>';
--   update public.users set fonctions = '{charge}'           where id in ('<Quentin>', '<Eloïse>', '<Florian>', '<Jules>');
--   Enzo, après son inscription et la mise en ligne de l'écran d'attente :
--   update public.users set actif = true, fonctions = '{deco}' where id = '<uuid d Enzo>';
--   Second compte d'Alvin (rôle charge) : activé comme les autres ; le désactiver s'il ne sert pas
--   (update public.users set actif = false where id = '<uuid>').
--
-- Annulation (dans une transaction, après avoir annulé les migrations suivantes) :
--   1. supprimer les policies créées ici (projects_owner, project_images_lire, project_images_ajouter,
--      project_images_modifier, project_images_supprimer, users_select, villes_lire_equipe,
--      villes_lire_anon, villes_ajouter, villes_modifier, villes_supprimer,
--      project_images_fichiers_lire, _ajouter, _modifier, _supprimer, villes_fichiers_lire, _ajouter,
--      _modifier, _supprimer) et recréer celles de la migration de base (section « Policies ») ;
--   2. recréer private.is_admin() et public.handle_new_user() avec le texte de la migration de base ;
--   3. drop function private.est_membre_actif(), private.compte_actif(uuid), private.aujourdhui(),
--      private.en_reprise(), private.normaliser(text), private.horodater(), private.fiche_existe(text),
--      private.adresse_autorisee(text) ;
--   4. alter table public.users drop column actif, drop column fonctions ;
--   5. drop extension unaccent, pg_trgm, si rien d'autre ne s'en sert.
--   Les droits d'exécution retirés à public sur private.villes_avant_ecriture() et
--   private.villes_propager_nom() (fonctions de trigger) peuvent rester retirés.

-- 1. Extensions --------------------------------------------------------------------------------------------

-- Les noms qualifiés extensions.unaccent et extensions.gin_trgm_ops supposent ce schéma : on s'arrête tout de
-- suite, avec un message clair, si l'une des deux extensions existe déjà ailleurs.
do $$
begin
  if exists (select 1 from pg_catalog.pg_extension e
              where e.extname in ('pg_trgm', 'unaccent')
                and e.extnamespace <> 'extensions'::regnamespace) then
    raise exception 'socle annulé : pg_trgm ou unaccent est déjà installée hors du schéma extensions';
  end if;
end $$;

create extension if not exists pg_trgm with schema extensions;
create extension if not exists unaccent with schema extensions;

-- 2. Comptes : actif et fonctions ------------------------------------------------------------------------

-- users reste en lecture seule depuis l'API : ces colonnes se changent depuis le dashboard.
alter table public.users
  add column actif boolean not null default false,
  add column fonctions text[] not null default '{}'
    constraint users_fonctions_check
    check (fonctions <@ array['charge', 'deco', 'travaux', 'gestion', 'direction', 'partenariats']);

comment on column public.users.actif is
  'Compte activé par un admin depuis le dashboard. Un compte inscrit est inactif et n''a accès à rien.';
comment on column public.users.fonctions is
  'Fonctions dans l''équipe (charge, deco, travaux, gestion, direction, partenariats), posées depuis le dashboard.';

-- Règle unique du domaine autorisé, utilisée par le contrôle d'activation ci-dessous et par handle_new_user.
-- Exactement une arobase, aucun espace, domaine capsul-france.com quelle que soit la casse.
create or replace function private.adresse_autorisee(p_email text) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(pg_catalog.lower(p_email) ~ '^[^@\s]+@capsul-france\.com$', false)
$$;
comment on function private.adresse_autorisee(text) is
  'Vrai si l''adresse appartient au domaine capsul-france.com. Seule définition de la règle du domaine.';

-- Activation de tous les comptes existants : sans elle, is_admin() et les policies durcies ci-dessous
-- couperaient l'accès de tout le monde, admins compris. Le contrôle annule toute la migration si un compte
-- est hors du domaine (inscription par l'API avant ce correctif) ou s'il n'y a pas exactement 2 admins.
-- Sur une base vide (branche de recette, base locale), il n'y a rien à activer ni à contrôler.
update public.users set actif = true;

do $$
declare
  v_hors_domaine text;
  v_admins integer;
begin
  if not exists (select 1 from public.users) then
    return;
  end if;

  select string_agg(u.email || case when a.email is distinct from u.email
                                     then format(' (auth.users : %s)', coalesce(a.email, 'vide'))
                                     else '' end,
                    ', ' order by u.email)
    into v_hors_domaine
    from public.users u
    left join auth.users a on a.id = u.id
   where u.actif
     and (not private.adresse_autorisee(u.email)
          or (a.id is not null and not private.adresse_autorisee(a.email)));
  if v_hors_domaine is not null then
    raise exception 'activation annulée : comptes hors du domaine capsul-france.com (%). Les supprimer ou corriger leur adresse avant d''appliquer.', v_hors_domaine;
  end if;

  select count(*) into v_admins from public.users where actif and role = 'admin';
  if v_admins <> 2 then
    raise exception 'activation annulée : % compte(s) admin au lieu de 2. Poser le rôle admin de Lucas depuis le dashboard avant d''appliquer.', v_admins;
  end if;
end $$;

-- 3. Fonctions du socle ----------------------------------------------------------------------------------

create or replace function private.est_membre_actif() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.users where id = (select auth.uid()) and actif)
$$;
comment on function private.est_membre_actif() is
  'Vrai si l''appelant a un compte actif. Exigé par toutes les policies des comptes connectés.';

-- Existante : exige désormais un compte actif.
create or replace function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.users where id = (select auth.uid()) and actif and role = 'admin')
$$;

create or replace function private.compte_actif(p uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.users where id = p and actif)
$$;
comment on function private.compte_actif(uuid) is
  'Vrai si le compte donné est actif (chargé, référent ou responsable qu''on attribue).';

create or replace function private.aujourdhui() returns date
language sql stable set search_path = '' as $$
  select (pg_catalog.now() at time zone 'Europe/Paris')::date
$$;
comment on function private.aujourdhui() is 'Date du jour à l''heure de Paris.';

-- Posé par le script de reprise (set local capsul.reprise = 'on'), sans effet depuis l'API.
create or replace function private.en_reprise() returns boolean
language sql stable set search_path = '' as $$
  select coalesce(pg_catalog.current_setting('capsul.reprise', true), '') = 'on'
     and session_user <> 'authenticator'
$$;
comment on function private.en_reprise() is
  'Vrai pendant la reprise Notion (réglage capsul.reprise), jamais pour une requête de l''API.';

-- Recherche sans accents et index (partenaires_nom_uniq, clients_nom_trgm).
create or replace function private.normaliser(t text) returns text
language sql immutable parallel safe set search_path = '' as $$
  select pg_catalog.lower(extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(t, '')))
$$;
comment on function private.normaliser(text) is 'Texte en minuscules et sans accents, pour la recherche et les index.';

-- Colonnes d'audit (created_by, created_at, updated_by, updated_at), trigger b_audit.
create or replace function private.horodater() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if not private.en_reprise() then
      new.created_by := auth.uid();
      new.created_at := pg_catalog.now();
    end if;
  else
    new.created_by := old.created_by;   -- non modifiables depuis l'API
    new.created_at := old.created_at;
  end if;
  new.updated_by := auth.uid();
  new.updated_at := pg_catalog.now();
  return new;
end
$$;
comment on function private.horodater() is 'Trigger b_audit : pose les colonnes d''audit, jamais l''heure du téléphone.';

-- Vrai si une fiche existe sous ce nom de dossier (premier segment d'un chemin du bucket project-images),
-- quels que soient ses droits de lecture : sert à reconnaître le dossier d'une fiche supprimée.
create or replace function private.fiche_existe(p_dossier text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.projects p where p.id::text = p_dossier)
$$;
comment on function private.fiche_existe(text) is
  'Vrai si le dossier project-images donné correspond à une fiche existante (comparaison en texte).';

-- 4. Inscription : domaine vérifié par la base ------------------------------------------------------------

-- Même corps qu'avant, précédé du contrôle du domaine. Le compte créé est inactif (défaut de users.actif).
-- Vaut pour toute création dans auth.users : inscription, appel direct à l'API, « Create new user » du
-- dashboard. Une adresse vide (téléphone, inscription anonyme) est refusée.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $function$
begin
  if not private.adresse_autorisee(new.email) then
    raise exception 'domaine_non_autorise'
      using hint = 'Seules les adresses @capsul-france.com peuvent créer un compte Capsul Studio.';
  end if;
  insert into public.users (id, email, full_name, role)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)),
    'charge'
  )
  on conflict (id) do update
    set full_name = excluded.full_name,
        email = excluded.email;
  return new;
end;
$function$;

-- 5. Droits d'exécution ----------------------------------------------------------------------------------

-- Une fonction nouvelle est exécutable par public : on retire ce droit à chacune. La ligne de la
-- spécification « alter default privileges in schema private revoke execute on functions from public » ne
-- change rien dans PostgreSQL (un défaut par schéma ne peut pas retirer un droit accordé globalement) : elle
-- est remplacée par ces révocations explicites et par le contrôle de fin de fichier.
revoke execute on function private.est_membre_actif(), private.compte_actif(uuid), private.aujourdhui(),
  private.en_reprise(), private.normaliser(text), private.horodater(), private.fiche_existe(text),
  private.adresse_autorisee(text)
  from public, anon;
revoke execute on function private.horodater(), private.adresse_autorisee(text) from authenticated;

-- authenticated : fonctions lues par les policies, les index ou les triggers qui s'exécutent avec les droits
-- de l'appelant. en_reprise() s'ajoute à la liste de la spécification : horodater(), clients_avant() et
-- figer_reprise() l'appellent avec les droits de l'appelant.
grant execute on function private.est_membre_actif(), private.compte_actif(uuid), private.aujourdhui(),
  private.en_reprise(), private.normaliser(text), private.fiche_existe(text)
  to authenticated;

-- Fonctions déjà présentes dans private (villes_avant_ecriture, villes_propager_nom) : droits par défaut
-- jusqu'ici, donc exécutables par public.
revoke execute on all functions in schema private from public, anon;

-- 6. Durcissement des policies existantes ------------------------------------------------------------------

drop policy if exists projects_owner on public.projects;
drop policy if exists project_images_via_project on public.project_images;
drop policy if exists users_select on public.users;
drop policy if exists villes_delete on public.villes;
drop policy if exists villes_insert on public.villes;
drop policy if exists villes_select on public.villes;
drop policy if exists villes_select_anon on public.villes;
drop policy if exists villes_update on public.villes;
drop policy if exists "Give anon users access to JPG images in folder 1mnl3fw_0" on storage.objects;
drop policy if exists "chargés upload et suppression 1mnl3fw_0" on storage.objects;
drop policy if exists "chargés upload et suppression 1mnl3fw_1" on storage.objects;
drop policy if exists "chargés upload et suppression 1mnl3fw_2" on storage.objects;
drop policy if exists villes_images_delete on storage.objects;
drop policy if exists villes_images_insert on storage.objects;
drop policy if exists villes_images_select on storage.objects;
drop policy if exists villes_images_update on storage.objects;

-- Une policy ajoutée à la main depuis le relevé du 3 décembre s'additionnerait aux nouvelles (les policies
-- permissives se cumulent) : la migration s'annule en la nommant, pour qu'on l'examine avant d'appliquer.
do $$
declare
  v_restantes text;
begin
  select string_agg(format('%s.%s : %s', schemaname, tablename, policyname), ', ' order by tablename, policyname)
    into v_restantes
    from pg_catalog.pg_policies
   where (schemaname = 'public' and tablename in ('projects', 'project_images', 'villes', 'users'))
      or (schemaname = 'storage' and tablename = 'objects');
  if v_restantes is not null then
    raise exception 'durcissement annulé : policies inattendues (%). Les relever et les intégrer avant d''appliquer.', v_restantes;
  end if;
end $$;

-- Fiches : le propriétaire ou un admin, avec un compte actif.
create policy projects_owner on public.projects for all to authenticated
  using ((select private.est_membre_actif())
         and (charge_id = (select auth.uid()) or (select private.is_admin())))
  with check ((select private.est_membre_actif())
              and (charge_id = (select auth.uid()) or (select private.is_admin())));

-- Photos (table) : lecture à travers la RLS des fiches (elle suivra donc, au sprint 2, la lecture des fiches
-- rattachées) ; écriture avec la propriété de la fiche vérifiée explicitement, jamais par la seule RLS des
-- fiches. Une policy par commande plutôt qu'une policy « for all » : une seule policy de lecture par rôle
-- (sinon l'advisor de performance signale multiple_permissive_policies).
create policy project_images_lire on public.project_images for select to authenticated
  using ((select private.est_membre_actif())
         and exists (select 1 from public.projects p where p.id = project_images.project_id));
create policy project_images_ajouter on public.project_images for insert to authenticated
  with check ((select private.est_membre_actif())
              and exists (select 1 from public.projects p
                           where p.id = project_images.project_id
                             and (p.charge_id = (select auth.uid()) or (select private.is_admin()))));
create policy project_images_modifier on public.project_images for update to authenticated
  using ((select private.est_membre_actif())
         and exists (select 1 from public.projects p
                      where p.id = project_images.project_id
                        and (p.charge_id = (select auth.uid()) or (select private.is_admin()))))
  with check ((select private.est_membre_actif())
              and exists (select 1 from public.projects p
                           where p.id = project_images.project_id
                             and (p.charge_id = (select auth.uid()) or (select private.is_admin()))));
create policy project_images_supprimer on public.project_images for delete to authenticated
  using ((select private.est_membre_actif())
         and exists (select 1 from public.projects p
                      where p.id = project_images.project_id
                        and (p.charge_id = (select auth.uid()) or (select private.is_admin()))));

-- Annuaire (section 7, point 6) : tout membre actif lit tous les comptes ; chacun lit sa propre ligne, même
-- inactif (écran d'attente). Toujours aucun droit d'écriture depuis l'API.
create policy users_select on public.users for select to authenticated
  using (id = (select auth.uid()) or (select private.est_membre_actif()));

-- Villes : lecture et écriture par l'équipe active, suppression par un admin. La lecture anonyme reste une
-- policy distincte ; les droits de colonnes (5 colonnes pour anon, PDF diagnostic) ne changent pas.
create policy villes_lire_equipe on public.villes for select to authenticated
  using ((select private.est_membre_actif()));
create policy villes_lire_anon on public.villes for select to anon
  using (true);
create policy villes_ajouter on public.villes for insert to authenticated
  with check ((select private.est_membre_actif()));
create policy villes_modifier on public.villes for update to authenticated
  using ((select private.est_membre_actif()))
  with check ((select private.est_membre_actif()));
create policy villes_supprimer on public.villes for delete to authenticated
  using ((select private.is_admin()));

-- Bucket project-images (public : la lecture des images par leur adresse ne passe pas par ces policies).
-- Le premier segment du chemin est l'identifiant de la fiche, comparé en texte (jamais converti en uuid).
-- objects.name est toujours qualifié : dans la sous-requête, « name » seul désignerait projects.name.
create policy project_images_fichiers_lire on storage.objects for select to authenticated
  using (bucket_id = 'project-images' and (select private.est_membre_actif()));   -- list, copy, remove
create policy project_images_fichiers_ajouter on storage.objects for insert to authenticated
  with check (bucket_id = 'project-images'
              and (select private.est_membre_actif())
              and exists (select 1 from public.projects p
                           where p.id::text = (storage.foldername(objects.name))[1]
                             and (p.charge_id = (select auth.uid()) or (select private.is_admin()))));
create policy project_images_fichiers_modifier on storage.objects for update to authenticated
  using (bucket_id = 'project-images'
         and (select private.est_membre_actif())
         and exists (select 1 from public.projects p
                      where p.id::text = (storage.foldername(objects.name))[1]
                        and (p.charge_id = (select auth.uid()) or (select private.is_admin()))))
  with check (bucket_id = 'project-images'
              and (select private.est_membre_actif())
              and exists (select 1 from public.projects p
                           where p.id::text = (storage.foldername(objects.name))[1]
                             and (p.charge_id = (select auth.uid()) or (select private.is_admin()))));
-- Suppression : dossier d'une fiche possédée (ou admin) ; ou dossier d'une fiche qui n'existe plus, pour
-- les fichiers qu'on y a déposés (ou pour un admin). deleteProject supprime la fiche puis ses fichiers.
create policy project_images_fichiers_supprimer on storage.objects for delete to authenticated
  using (bucket_id = 'project-images'
         and (select private.est_membre_actif())
         and (exists (select 1 from public.projects p
                       where p.id::text = (storage.foldername(objects.name))[1]
                         and (p.charge_id = (select auth.uid()) or (select private.is_admin())))
              or (not private.fiche_existe((storage.foldername(objects.name))[1])
                  and (objects.owner_id = (select auth.uid())::text or (select private.is_admin())))));

-- Bucket villes : catalogue partagé, toute l'équipe active ajoute, remplace et supprime les images
-- (l'ancienne image d'une ville a souvent été envoyée par un autre chargé).
create policy villes_fichiers_lire on storage.objects for select to authenticated
  using (bucket_id = 'villes' and (select private.est_membre_actif()));
create policy villes_fichiers_ajouter on storage.objects for insert to authenticated
  with check (bucket_id = 'villes' and (select private.est_membre_actif()));
create policy villes_fichiers_modifier on storage.objects for update to authenticated
  using (bucket_id = 'villes' and (select private.est_membre_actif()))
  with check (bucket_id = 'villes' and (select private.est_membre_actif()));
create policy villes_fichiers_supprimer on storage.objects for delete to authenticated
  using (bucket_id = 'villes' and (select private.est_membre_actif()));

-- 7. Contrôle final ------------------------------------------------------------------------------------------

-- Annule la migration si une fonction de private reste exécutable par public ou anon, ou si les fonctions
-- lues par les policies ne sont pas exécutables par authenticated (chaque requête échouerait alors).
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
    raise exception 'socle annulé : fonctions de private exécutables par public ou anon (%)', v_ouvertes;
  end if;
  if not (pg_catalog.has_function_privilege('authenticated', 'private.est_membre_actif()', 'execute')
          and pg_catalog.has_function_privilege('authenticated', 'private.is_admin()', 'execute')
          and pg_catalog.has_function_privilege('authenticated', 'private.fiche_existe(text)', 'execute')
          and pg_catalog.has_function_privilege('authenticated', 'private.en_reprise()', 'execute')) then
    raise exception 'socle annulé : une fonction lue par les policies n''est pas exécutable par authenticated';
  end if;
end $$;
