-- Migration historique, archivée le 3 décembre 2026. Remplacée par supabase/migrations/20261203100000_schema_initial.sql : ne jamais la rejouer.

-- Catalogue de villes partagé (demande Lucas, novembre 2026).
-- Remplace les données de lib/data/villes.ts : une ville ajoutée sert à tous les
-- chargés et tous les projets. Seul le bloc « diagnostic » (PDF Make) reste dans le code.

create table public.villes (
  id uuid primary key default gen_random_uuid(),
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
  quartiers text[] not null default '{}',
  projets_a_venir text[] not null default '{}',
  zone_touristique boolean not null default false,
  photo_path text,
  carte_path text,
  carte_largeur integer,
  carte_hauteur integer,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_by uuid,
  updated_by_nom text,
  updated_at timestamptz not null default now(),
  constraint villes_slug_key unique (slug),
  constraint villes_nom_check check (char_length(btrim(nom)) between 1 and 60),
  constraint villes_slug_check check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  constraint villes_positifs_check check (
    coalesce(habitants, 0) >= 0 and coalesce(etudiants, 0) >= 0
    and coalesce(prix_m2_min, 0) >= 0 and coalesce(prix_m2_max, 0) >= 0
    and coalesce(aire_attraction, 0) >= 0
  ),
  constraint villes_prix_check check (prix_m2_min is null or prix_m2_max is null or prix_m2_min <= prix_m2_max),
  constraint villes_carte_check check (carte_path is null or (carte_largeur > 0 and carte_hauteur > 0))
);

comment on table public.villes is
  'Catalogue de villes partagé : select du wizard, page « La ville » de la fiche, chiffres de marché du PDF diagnostic.';
comment on column public.villes.slug is
  'Figé à la création (chemins Storage, textes du diagnostic dans lib/data/villesDiagnostic.ts).';
comment on column public.villes.carte_largeur is
  'Dimensions de la carte en pixels, pour plafonner sa hauteur dans le PDF sans la rogner.';

-- ─── Champs d'audit et slug figé ───────────────────────────────────────────────
create or replace function private.villes_avant_ecriture()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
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
$$;

create trigger villes_avant_ecriture
  before insert or update on public.villes
  for each row execute function private.villes_avant_ecriture();

-- ─── Renommage : le nom affiché des projets suit le catalogue ─────────────────
-- SECURITY DEFINER : un chargé qui corrige le nom d'une ville met aussi à jour
-- les projets des autres chargés (invisibles pour lui à cause de la RLS).
create or replace function private.villes_propager_nom()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.projects
     set city = new.nom,
         ville = new.nom
   where ville_id = new.id;
  return null;
end;
$$;

create trigger villes_propager_nom
  after update of nom on public.villes
  for each row
  when (old.nom is distinct from new.nom)
  execute function private.villes_propager_nom();

-- ─── RLS : tous les chargés lisent, ajoutent et modifient ; seul l'admin supprime
alter table public.villes enable row level security;

create policy villes_select on public.villes
  for select to authenticated
  using (true);

create policy villes_insert on public.villes
  for insert to authenticated
  with check ((select auth.uid()) is not null);

create policy villes_update on public.villes
  for update to authenticated
  using ((select auth.uid()) is not null)
  with check ((select auth.uid()) is not null);

create policy villes_delete on public.villes
  for delete to authenticated
  using ((select private.is_admin()));

-- PDF diagnostic : route publique appelée par Make, sans session. Lecture limitée
-- aux chiffres de marché déjà imprimés dans les documents clients.
create policy villes_select_anon on public.villes
  for select to anon
  using (true);

revoke all on public.villes from anon;
grant select (slug, nom, prix_m2_min, prix_m2_max, rendement_moyen_pct) on public.villes to anon;

-- ─── Les 8 villes de lib/data/villes.ts (valeurs identiques) ──────────────────
insert into public.villes
  (nom, slug, surnom, habitants, etudiants, acces, atout, prix_m2_min, prix_m2_max, rendement_moyen_pct,
   aire_attraction, croissance_demographique_pct, quartiers, projets_a_venir, zone_touristique)
values
  ('Reims', 'reims', 'La cité des sacres', 179992, 37000, 'à 45 min de Paris en TGV', '12ème ville de France', 2200, 3600, 6, 356721, 0.1, array['Clairmarais', 'Croix-Rouge', 'Saint-Remi', 'Centre-ville / Cathédrale', 'Jean-Jaurès / Moissons']::text[], array['Reims Grand Centre : reconversion des friches ferroviaires et pôle d''échanges multimodal bus-tram-train', 'Reconstruction du nouveau CHU de Reims (secteur Croix-Rouge), 564 M€, achèvement prévu 2031', 'Deux lignes de bus à haut niveau de service (BHNS) portées par le Grand Reims', 'ZAC de Bezannes (172 ha) près de la gare Champagne-TGV : logements, activités, commerces']::text[], true),
  ('Paris', 'paris', 'La Ville Lumière', 2102650, 350000, null, '1ère ville de France', 8500, 11500, 3.5, 13320752, 0.3, '{}'::text[], array['Grand Paris Express : nouvelles lignes de métro automatique (15, 16, 17, 18) et prolongements, mises en service échelonnées d''ici la fin de la décennie']::text[], true),
  ('Toulouse', 'toulouse', 'La Ville Rose', 511684, 130000, 'à 1h10 de Paris en avion', '4ème ville de France', 3000, 4200, 5.8, 1529112, 1.3, array['Saint-Cyprien', 'Compans-Caffarelli', 'Montaudran', 'Les Chalets']::text[], array['Ligne C du métro (Toulouse Aerospace Express) : 27 km, 21 stations, mise en service fin 2028', 'Grand Matabiau (projet TESO) : réaménagement du cœur ferroviaire et quartier d''affaires, chantier en cours d''ici 2030', 'Reconversion de la caserne Vion à Saint-Cyprien, d''ici 2030']::text[], true),
  ('Amiens', 'amiens', 'Capitale picarde', 134706, 30000, 'à 1h05 de Paris en train', 'Cathédrale classée UNESCO', 1700, 2300, 7.5, 354368, 0, array['Saint-Leu', 'Henriville', 'Gare La Vallée', 'Centre-ville / secteur Gare', 'Saint-Maurice']::text[], array['ZAC Gare La Vallée (« Les 3 Mondes ») : ~500 logements et 14 500 m² de bureaux, travaux sur ~10 ans', 'Réseau BHNS Nemo (bus à haut niveau de service, 100 % électrique)', 'Écoquartier Intercampus (~1 900 logements) et transformation de la Citadelle en pôle universitaire (Renzo Piano)', 'Nouvelle cité administrative de l''État dans le quartier Gare La Vallée, inaugurée le 31 janvier 2025']::text[], false),
  ('Nancy', 'nancy', 'Capitale de l''Art nouveau', 104260, 50000, 'à 1h30 de Paris en TGV', 'Place Stanislas (UNESCO)', 1800, 2600, 7, 507812, -0.1, array['Rives de Meurthe', 'Quartier Gare / Nancy Grand Cœur', 'Hypercentre (Ville-Vieille / Stanislas)', 'Artem / campus', 'Nancy-Thermal / Haussonville']::text[], array['Nancy Grand Cœur : écoquartier et pôle d''échanges autour de la gare', 'Complexe Nancy Thermal (thermalisme et bien-être)', 'Extension de l''écoquartier des Rives de Meurthe le long de la ligne T1']::text[], true),
  ('Troyes', 'troyes', 'La cité des Ducs', 61652, 12000, 'à 1h30 de Paris en train', 'Préfecture de l''Aube', 1400, 1900, 8.2, 221893, 0.4, array['Bouchon de Champagne (centre historique)', 'Quartier de la Gare', 'Chartreux', 'Sénardes', 'Les Marots']::text[], array['Pôle multimodal de la Gare de Troyes', 'Projet Troyes 2030 (aménagement urbain d''ensemble)', 'Réhabilitation des digues de la Seine']::text[], false),
  ('Épernay', 'epernay', 'Capitale du Champagne', 22300, null, 'à 1h30 de Paris en TGV', 'Avenue de Champagne (UNESCO)', 1400, 2100, 7.2, 55524, -0.4, array['Quartier de la Gare / Centre Est', 'Centre-ville / hypercentre', 'Mont Bernon', 'Vignes Blanches – Beausoleil Est']::text[], array['ÉcoQuartier Berges de Marne (18 ha, ~300-500 logements), premières opérations en 2027, programme jusqu''à ~2040', 'Pôle d''échanges multimodal de la gare (~7 M€), travaux démarrés sept. 2024, livraison ~2027', 'Action Cœur de Ville « Épernay, centre-ville du futur » (OPAH-RU), phase 2 2023-2026']::text[], true),
  ('Châlons-en-Champagne', 'chalons-en-champagne', 'Au cœur de la Champagne', 44246, null, 'à 1h30 de Paris en train', 'Préfecture de la Marne', 900, 1500, 9, 85434, -0.5, array['Centre-ville', 'Quartier de la Gare (rive gauche)', 'Rive gauche (Orléans, La Bidée, Mont-Saint-Michel)']::text[], array['Rénovation urbaine de la rive gauche (ANRU, ~65 M€) : Orléans et La Bidée réhabilités, Mont-Saint-Michel à suivre', 'Nouveau quartier Chanzy (administration unifiée ville/agglo), agents à partir de 2026, gros travaux 2027', 'Rénovation du quartier Schmit (~38 M€), travaux à partir de fin 2025', 'Pôle multimodal de la gare et projet de quartier d''affaires (~10 000 m²)']::text[], false);

-- ─── Rattachement des projets au catalogue ────────────────────────────────────
alter table public.projects
  add column ville_id uuid references public.villes(id) on delete restrict;

create index projects_ville_id_idx on public.projects (ville_id);

-- Rattachement par nom, sans toucher à la date de dernière modification des projets
alter table public.projects disable trigger trg_projects_updated_at;
update public.projects p
   set ville_id = v.id
  from public.villes v
 where lower(btrim(coalesce(nullif(p.ville, ''), p.city))) = lower(v.nom);
alter table public.projects enable trigger trg_projects_updated_at;

-- ─── Stockage des photos de ville et cartes des quartiers ─────────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('villes', 'villes', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy villes_images_select on storage.objects
  for select to authenticated
  using (bucket_id = 'villes');

create policy villes_images_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'villes');

create policy villes_images_update on storage.objects
  for update to authenticated
  using (bucket_id = 'villes')
  with check (bucket_id = 'villes');

create policy villes_images_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'villes');
