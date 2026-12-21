-- Migration historique, archivée le 3 décembre 2026. Remplacée par supabase/migrations/20261203100000_schema_initial.sql : ne jamais la rejouer.

-- financing, charges, scenarios : tables normalisées jamais utilisées par l'application
-- (0 lignes chacune ; toutes les données équivalentes vivent en colonnes directes sur public.projects)
-- Vérifié avant suppression : aucune référence dans le code (.from()), aucune vue dépendante,
-- aucune fonction RPC, aucun job pg_cron actif.
drop table if exists public.financing;
drop table if exists public.charges;
drop table if exists public.scenarios;
