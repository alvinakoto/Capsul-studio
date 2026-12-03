-- Migration historique, archivée le 3 décembre 2026. Remplacée par supabase/migrations/20261203100000_schema_initial.sql : ne jamais la rejouer.

alter table public.projects
  add column if not exists scenario_comparaison_type text,
  add column if not exists scenario_comparaison_data jsonb;
