-- Migration de base : le schéma de production tel qu'il était le 3 décembre 2026, avant la v2.
--
-- Pourquoi : une partie du schéma (projects, users, project_images, config) a été créée à la main dans le
-- dashboard, hors de l'historique des migrations. Rejouer cet historique sur une base vierge (branche de
-- recette, base locale) échouait donc dès la deuxième migration. Ce fichier remplace les 12 migrations
-- de juillet à novembre 2026, archivées dans supabase/migrations/_archive/.
--
-- En production, ce fichier n'est JAMAIS exécuté : tout y existe déjà. Il y est seulement enregistré
-- comme appliqué (voir docs/v2/sprint-1/migrations.md, « Historique des migrations »).
--
-- Vérifié par empreintes : appliqué sur une base vierge identique à la plateforme, il produit exactement
-- le même catalogue que la production (colonnes, contraintes, index, fonctions, triggers, RLS, policies,
-- droits, commentaires, buckets).
--
-- Fidèle à l'existant, y compris ses défauts connus (policies « to public », bucket project-images
-- modifiable par tout compte connecté, villes modifiables par tout compte) : ils sont corrigés par la
-- migration suivante (socle de la v2), pas ici.

create extension if not exists "uuid-ossp" with schema extensions;   -- défaut de projects.id et project_images.id

create schema if not exists private;
grant usage on schema private to authenticated;

-- Tables
create table public.config (
  key text not null,
  value text not null,
  description text,
  updated_at timestamp with time zone default now() not null
);
create table public.project_images (
  id uuid default extensions.uuid_generate_v4() not null,
  project_id uuid not null,
  storage_path text not null,
  url_publique text,
  nom_fichier text,
  ordre smallint default 0 not null,
  taille_octets integer,
  created_at timestamp with time zone default now() not null,
  public_url text,
  type text default 'secondary'::text,
  legende text
);
create table public.projects (
  id uuid default extensions.uuid_generate_v4() not null,
  name text not null,
  address text,
  city text not null,
  postal_code text,
  email_contact text,
  charge_id uuid not null,
  status text default 'draft'::text not null,
  surface_m2 numeric(6,1),
  type_bien text,
  nb_pieces smallint,
  dpe_actuel character(1),
  dpe_apres_travaux character(1),
  prix_affiche numeric(12,2),
  prix_achat numeric(12,2) not null,
  frais_notaire_pct numeric(5,3) default 7.500 not null,
  frais_notaire_euros numeric(12,2),
  travaux numeric(12,2) default 0 not null,
  mobilier numeric(12,2) default 0 not null,
  honoraires_capsul numeric(12,2),
  honoraires_override boolean default false not null,
  plan_3d numeric(12,2) default 0 not null,
  autres_frais numeric(12,2) default 0 not null,
  prix_projet_total numeric(12,2),
  notes text,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null,
  adresse text,
  dpe text,
  apport numeric,
  duree_annees integer default 20,
  taux_interet_pct numeric,
  taux_assurance_pct numeric default 0,
  taxe_fonciere numeric,
  charges_copro_annuelles numeric,
  assurance_pno numeric,
  frais_comptabilite numeric default 250,
  electricite_eau numeric default 0,
  internet numeric default 0,
  chauffage numeric default 0,
  autres_charges numeric default 0,
  ville text,
  statut text default 'brouillon'::text,
  scenario_type text,
  loyer_cible numeric,
  description_bien text,
  cfe numeric(10,2) default 300,
  is_comptant boolean default false,
  frais_gestion_pct numeric(5,2) default 7,
  concierge_pct numeric(5,2) default 20,
  vacance_pct numeric(5,2),
  travaux_estime boolean default false,
  frais_notaire_estime boolean default false,
  charges_copro_estime boolean default false,
  taxe_fonciere_estime boolean default false,
  negociation_envisagee boolean default false,
  prix_affiche_origine numeric(12,2),
  nuits_conservateur integer,
  nuits_optimiste integer,
  valeur_bien_apres_travaux numeric(12,2),
  nb_chambres numeric(3,0),
  ville_infos jsonb,
  travaux_postes text[] default '{}'::text[] not null,
  commentaire_travaux text,
  assurance_pno_estime boolean default false,
  frais_comptabilite_estime boolean default false,
  cfe_estime boolean default false,
  autres_charges_estime boolean default false,
  taux_interet_estime boolean default false,
  taux_assurance_estime boolean default false,
  frais_agence numeric(12,2),
  scenario_comparaison_type text,
  scenario_comparaison_data jsonb,
  ville_id uuid,
  immeuble jsonb
);
create table public.users (
  id uuid not null,
  full_name text not null,
  email text not null,
  role text default 'charge'::text not null,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null,
  phone text
);
create table public.villes (
  id uuid default gen_random_uuid() not null,
  nom text not null,
  slug text not null,
  surnom text,
  habitants integer,
  etudiants integer,
  acces text,
  atout text,
  prix_m2_min integer,
  prix_m2_max integer,
  rendement_moyen_pct numeric(4,2),
  aire_attraction integer,
  croissance_demographique_pct numeric(4,2),
  quartiers text[] default '{}'::text[] not null,
  projets_a_venir text[] default '{}'::text[] not null,
  zone_touristique boolean default false not null,
  photo_path text,
  carte_path text,
  carte_largeur integer,
  carte_hauteur integer,
  created_by uuid,
  created_at timestamp with time zone default now() not null,
  updated_by uuid,
  updated_by_nom text,
  updated_at timestamp with time zone default now() not null
);

-- Contraintes
alter table public.config add constraint config_pkey PRIMARY KEY (key);
alter table public.project_images add constraint project_images_pkey PRIMARY KEY (id);
alter table public.project_images add constraint project_images_type_check CHECK ((type = ANY (ARRAY['cover'::text, 'main'::text, 'secondary'::text, 'localisation'::text])));
alter table public.projects add constraint projects_dpe_actuel_check CHECK ((dpe_actuel = ANY (ARRAY['A'::bpchar, 'B'::bpchar, 'C'::bpchar, 'D'::bpchar, 'E'::bpchar, 'F'::bpchar, 'G'::bpchar])));
alter table public.projects add constraint projects_dpe_apres_travaux_check CHECK ((dpe_apres_travaux = ANY (ARRAY['A'::bpchar, 'B'::bpchar, 'C'::bpchar, 'D'::bpchar, 'E'::bpchar, 'F'::bpchar, 'G'::bpchar])));
alter table public.projects add constraint projects_pkey PRIMARY KEY (id);
alter table public.projects add constraint projects_status_check CHECK ((status = ANY (ARRAY['draft'::text, 'simulation'::text, 'validated'::text, 'archived'::text])));
alter table public.projects add constraint projects_type_bien_check CHECK ((type_bien = ANY (ARRAY['studio'::text, 'T1'::text, 'T2'::text, 'T3'::text, 'T4'::text, 'T5'::text, 'T6+'::text, 'maison'::text, 'immeuble'::text])));
alter table public.users add constraint users_email_key UNIQUE (email);
alter table public.users add constraint users_pkey PRIMARY KEY (id);
alter table public.users add constraint users_role_check CHECK ((role = ANY (ARRAY['charge'::text, 'admin'::text])));
alter table public.villes add constraint villes_carte_check CHECK (((carte_path IS NULL) OR ((carte_largeur > 0) AND (carte_hauteur > 0))));
alter table public.villes add constraint villes_nom_check CHECK (((char_length(btrim(nom)) >= 1) AND (char_length(btrim(nom)) <= 60)));
alter table public.villes add constraint villes_pkey PRIMARY KEY (id);
alter table public.villes add constraint villes_positifs_check CHECK (((COALESCE(habitants, 0) >= 0) AND (COALESCE(etudiants, 0) >= 0) AND (COALESCE(prix_m2_min, 0) >= 0) AND (COALESCE(prix_m2_max, 0) >= 0) AND (COALESCE(aire_attraction, 0) >= 0)));
alter table public.villes add constraint villes_prix_check CHECK (((prix_m2_min IS NULL) OR (prix_m2_max IS NULL) OR (prix_m2_min <= prix_m2_max)));
alter table public.villes add constraint villes_slug_check CHECK ((slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'::text));
alter table public.villes add constraint villes_slug_key UNIQUE (slug);

alter table public.project_images add constraint project_images_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE CASCADE;
alter table public.projects add constraint projects_charge_id_fkey FOREIGN KEY (charge_id) REFERENCES public.users(id) ON DELETE RESTRICT;
alter table public.projects add constraint projects_ville_id_fkey FOREIGN KEY (ville_id) REFERENCES public.villes(id) ON DELETE RESTRICT;
alter table public.users add constraint users_id_fkey FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;

-- Index
CREATE INDEX idx_project_images_project_id ON public.project_images USING btree (project_id);
CREATE INDEX idx_projects_charge_id ON public.projects USING btree (charge_id);
CREATE INDEX idx_projects_city ON public.projects USING btree (city);
CREATE INDEX idx_projects_status ON public.projects USING btree (status);
CREATE INDEX projects_ville_id_idx ON public.projects USING btree (ville_id);

-- Commentaires
comment on table public.projects is 'Un projet = un bien immobilier avec ses coûts. Bloc A+B+C du moteur.';
comment on table public.users is 'Chargés de projets Capsul et administrateurs.';
comment on table public.villes is 'Catalogue de villes partagé : select du wizard, page « La ville » de la fiche, chiffres de marché du PDF diagnostic.';
comment on column public.projects.commentaire_travaux is 'Commentaire libre optionnel du chargé, affiché en bas de la page Travaux de la fiche PDF.';
comment on column public.projects.email_contact is 'Email du prospect/client — prévu pour future liaison HubSpot.';
comment on column public.projects.honoraires_override is 'Si TRUE, honoraires_capsul a été saisi manuellement et ne sera pas recalculé automatiquement.';
comment on column public.projects.immeuble is 'Lots d''un immeuble (ImmeubleSaisie, lib/data/immeuble.ts). null = bien simple.';
comment on column public.villes.carte_largeur is 'Dimensions de la carte en pixels, pour plafonner sa hauteur dans le PDF sans la rogner.';
comment on column public.villes.slug is 'Figé à la création (chemins Storage, textes du diagnostic dans lib/data/villesDiagnostic.ts).';

-- Fonctions (texte exact de la production)
CREATE OR REPLACE FUNCTION private.is_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1 from public.users
    where id = (select auth.uid()) and role = 'admin'
  );
$function$
;
CREATE OR REPLACE FUNCTION private.villes_avant_ecriture()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if tg_op = 'INSERT' then
    new.created_by := auth.uid();
    new.created_at := now();
  else
    new.slug := old.slug;
    new.created_by := old.created_by;
    new.created_at := old.created_at;
  end if;
  new.updated_by := auth.uid();
  new.updated_by_nom := (select u.full_name from public.users u where u.id = auth.uid());
  new.updated_at := now();
  return new;
end;
$function$
;
CREATE OR REPLACE FUNCTION private.villes_propager_nom()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  update public.projects
     set city = new.nom,
         ville = new.nom
   where ville_id = new.id;
  return null;
end;
$function$
;
CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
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
$function$
;
CREATE OR REPLACE FUNCTION public.update_updated_at()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$function$
;

-- Triggers
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
CREATE TRIGGER trg_projects_updated_at BEFORE UPDATE ON public.projects FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();
CREATE TRIGGER villes_avant_ecriture BEFORE INSERT OR UPDATE ON public.villes FOR EACH ROW EXECUTE FUNCTION private.villes_avant_ecriture();
CREATE TRIGGER villes_propager_nom AFTER UPDATE OF nom ON public.villes FOR EACH ROW WHEN ((old.nom IS DISTINCT FROM new.nom)) EXECUTE FUNCTION private.villes_propager_nom();

-- RLS
alter table public.config enable row level security;
alter table public.project_images enable row level security;
alter table public.projects enable row level security;
alter table public.users enable row level security;
alter table public.villes enable row level security;

-- Policies
create policy project_images_via_project on public.project_images as permissive for all to public
  using ((project_id IN ( SELECT projects.id
   FROM public.projects)));
create policy projects_owner on public.projects as permissive for all to authenticated
  using (((charge_id = ( SELECT auth.uid() AS uid)) OR ( SELECT private.is_admin() AS is_admin)))
  with check (((charge_id = ( SELECT auth.uid() AS uid)) OR ( SELECT private.is_admin() AS is_admin)));
create policy users_select on public.users as permissive for select to authenticated
  using (((id = ( SELECT auth.uid() AS uid)) OR ( SELECT private.is_admin() AS is_admin)));
create policy villes_delete on public.villes as permissive for delete to authenticated
  using (( SELECT private.is_admin() AS is_admin));
create policy villes_insert on public.villes as permissive for insert to authenticated
  with check ((( SELECT auth.uid() AS uid) IS NOT NULL));
create policy villes_select on public.villes as permissive for select to authenticated
  using (true);
create policy villes_select_anon on public.villes as permissive for select to anon
  using (true);
create policy villes_update on public.villes as permissive for update to authenticated
  using ((( SELECT auth.uid() AS uid) IS NOT NULL))
  with check ((( SELECT auth.uid() AS uid) IS NOT NULL));
create policy "Give anon users access to JPG images in folder 1mnl3fw_0" on storage.objects as permissive for select to public
  using (((bucket_id = 'project-images'::text) AND (storage.extension(name) = 'jpg'::text) AND (lower((storage.foldername(name))[1]) = 'public'::text) AND (auth.role() = 'anon'::text)));
create policy "chargés upload et suppression 1mnl3fw_0" on storage.objects as permissive for insert to public
  with check (((bucket_id = 'project-images'::text) AND (auth.role() = 'authenticated'::text)));
create policy "chargés upload et suppression 1mnl3fw_1" on storage.objects as permissive for delete to public
  using (((bucket_id = 'project-images'::text) AND (auth.role() = 'authenticated'::text)));
create policy "chargés upload et suppression 1mnl3fw_2" on storage.objects as permissive for select to public
  using (((bucket_id = 'project-images'::text) AND (auth.role() = 'authenticated'::text)));
create policy villes_images_delete on storage.objects as permissive for delete to authenticated
  using ((bucket_id = 'villes'::text));
create policy villes_images_insert on storage.objects as permissive for insert to authenticated
  with check ((bucket_id = 'villes'::text));
create policy villes_images_select on storage.objects as permissive for select to authenticated
  using ((bucket_id = 'villes'::text));
create policy villes_images_update on storage.objects as permissive for update to authenticated
  using ((bucket_id = 'villes'::text))
  with check ((bucket_id = 'villes'::text));

-- Droits de table : explicites, pour ne pas dépendre des privilèges par défaut de la base cible
revoke all on table public.config, public.project_images, public.projects, public.users, public.villes
  from public, anon, authenticated, service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.config to anon, authenticated, service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.project_images to anon, authenticated, service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.projects to anon, authenticated, service_role;
grant MAINTAIN, SELECT on table public.users to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.users to service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public.villes to authenticated, service_role;
grant SELECT (nom, slug, prix_m2_min, prix_m2_max, rendement_moyen_pct) on table public.villes to anon;   -- PDF diagnostic

-- Droits d'exécution
revoke all on function private.is_admin() from public, anon, authenticated, service_role;
grant execute on function private.is_admin() to authenticated;
revoke all on function public.handle_new_user() from public, anon, authenticated, service_role;
grant execute on function public.handle_new_user() to service_role;
-- private.villes_avant_ecriture() et private.villes_propager_nom() : droits par défaut (comme en production).
-- public.update_updated_at() : droits par défaut du schéma public (comme en production).

-- Buckets (une branche ou une base locale n'en a aucun)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('project-images', 'project-images', true, null, null),
       ('villes', 'villes', true, 5242880, '{image/jpeg,image/png,image/webp}')
on conflict (id) do nothing;
