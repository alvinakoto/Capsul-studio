-- Migration historique, archivée le 3 décembre 2026. Remplacée par supabase/migrations/20261203100000_schema_initial.sql : ne jamais la rejouer.

ALTER TABLE public.projects ADD COLUMN commentaire_travaux TEXT NULL;
COMMENT ON COLUMN public.projects.commentaire_travaux IS 'Commentaire libre optionnel du chargé, affiché en bas de la page Travaux de la fiche PDF.';
