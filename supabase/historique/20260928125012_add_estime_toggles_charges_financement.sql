-- Migration historique, archivée le 3 décembre 2026. Remplacée par supabase/migrations/20261203100000_schema_initial.sql : ne jamais la rejouer.

alter table public.projects
  add column if not exists assurance_pno_estime boolean default false,
  add column if not exists frais_comptabilite_estime boolean default false,
  add column if not exists cfe_estime boolean default false,
  add column if not exists autres_charges_estime boolean default false,
  add column if not exists taux_interet_estime boolean default false,
  add column if not exists taux_assurance_estime boolean default false;
