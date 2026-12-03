-- Migration historique, archivée le 3 décembre 2026. Remplacée par supabase/migrations/20261203100000_schema_initial.sql : ne jamais la rejouer.

ALTER TABLE public.project_images DROP CONSTRAINT project_images_type_check;
ALTER TABLE public.project_images ADD CONSTRAINT project_images_type_check
  CHECK (type = ANY (ARRAY['cover'::text, 'main'::text, 'secondary'::text, 'localisation'::text]));
