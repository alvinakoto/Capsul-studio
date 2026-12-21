-- Surfaces multiples d'une fiche (demande d'Alvin, décembre 2026 : « pour les combles, avoir du Carrez »).
--
-- Objet :
--   1. projects.surface_type (text, facultatif) : le type de la surface principale (surface_m2), « habitable »
--      ou « carrez ». Vide = « Surface » sans précision : toutes les fiches existantes, que rien ne réécrit.
--      Une nouvelle fiche part sur « habitable » (choix de l'application, pas de valeur par défaut ici) ;
--   2. projects.surfaces (jsonb, liste, vide par défaut) : jusqu'à 5 surfaces en plus (Carrez, habitable, au sol,
--      balcon, loggia, terrasse, jardin, terrain, cave, garage ou parking, combles non aménagés, autre avec un
--      nom de 24 caractères au plus, qui tient sur une ligne de la fiche), détaillées sur la page « Le bien ».
--      Forme d'une entrée : {"type": "balcon", "m2": 6.5} ; {"type": "autre", "m2": 12, "libelle": "Cour"}.
--   Les deux contraintes reprennent les règles de lib/data/surfaces.ts (types, nombre, longueurs), que
--   l'application applique avant d'écrire.
--
-- Effet sur l'application en service : aucun. La version en service ne lit ni n'écrit ces colonnes ; une fiche
-- qu'elle crée reçoit une liste vide et un type vide, comme les fiches existantes. Les droits sont ceux de la
-- table (fiche du chargé, ou admin) : rien à accorder.
--
-- Prérequis : aucun (projects existe depuis la migration de base). À appliquer dans une seule transaction
-- (apply_migration le fait). Bornes en tête, comme les autres migrations : 5 s pour chaque attente d'un verrou,
-- 6 s pour toute la migration. alter table verrouille un instant projects (accès exclusif) : la valeur par défaut
-- constante ne réécrit pas la table, mais les deux contraintes la relisent une fois pour se vérifier (147 fiches
-- en production le 16 décembre 2026, une fraction de seconde). Aucune policy n'est créée. En cas d'attente, la
-- migration s'annule sans rien changer et se relance.
--
-- Annulation : supabase/retour_arriere/ (même nom de fichier), sous le nom annulation_surfaces_multiples.

set local lock_timeout = '5s';
set local transaction_timeout = '6s';

alter table public.projects
  add column surface_type text,
  add column surfaces jsonb not null default '[]'::jsonb,
  add constraint projects_surface_type_check check (surface_type in ('habitable', 'carrez')),
  add constraint projects_surfaces_check check (
    case when pg_catalog.jsonb_typeof(surfaces) = 'array' then
      pg_catalog.jsonb_array_length(surfaces) <= 5
      and not pg_catalog.jsonb_path_exists(surfaces,
        '$[*] ? (@.type() != "object"
                 || !exists(@."type") || @."type".type() != "string"
                 || !(@."type" like_regex "^(habitable|carrez|au_sol|balcon|loggia|terrasse|jardin|terrain|cave|parking|combles|autre)$")
                 || !exists(@.m2) || @.m2.type() != "number" || @.m2 <= 0 || @.m2 > 99999.9
                 || (exists(@.libelle) && (@.libelle.type() != "string" || !(@.libelle like_regex "^.{1,24}$"))))')
    else false end);

comment on column public.projects.surface_type is
  'Type de la surface principale (surface_m2) : habitable ou carrez ; vide = « Surface » sans précision (lib/data/surfaces.ts).';
comment on column public.projects.surfaces is
  'Surfaces en plus de la surface principale, 5 au plus : [{type, m2, libelle?}] (lib/data/surfaces.ts, page « Le bien »).';
