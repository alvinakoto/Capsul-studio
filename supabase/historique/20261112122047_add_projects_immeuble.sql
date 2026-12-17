-- Migration historique, archivée le 3 décembre 2026. Remplacée par supabase/migrations/20261203100000_schema_initial.sql : ne jamais la rejouer.

-- Immeuble à plusieurs lots (demande d'Eloïse, novembre 2026) : lots, typologies,
-- DPE et exploitation de chacun, paramètres communs. null = bien simple (comportement
-- inchangé, y compris pour les immeubles saisis avant cette colonne).
-- Format : lib/data/immeuble.ts (ImmeubleSaisie) ; conversion moteur : depuisProjet.ts.
alter table public.projects add column immeuble jsonb;

comment on column public.projects.immeuble is
  'Lots d''un immeuble (ImmeubleSaisie, lib/data/immeuble.ts). null = bien simple.';
