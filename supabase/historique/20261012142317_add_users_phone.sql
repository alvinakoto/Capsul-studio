-- Migration historique, archivée le 3 décembre 2026. Remplacée par supabase/migrations/20261203100000_schema_initial.sql : ne jamais la rejouer.
-- Données personnelles retirées de cette copie : chaque adresse électronique est remplacée par <adresse retirée>
-- et chaque numéro de téléphone par <téléphone retiré>. Les mises à jour visaient, dans l'ordre, les deux comptes
-- d'Alvin, puis Florian, Eloïse, Jules, Lucas et Quentin. Le reste du texte est identique à l'original.

alter table public.users add column if not exists phone text;

update public.users set phone = '<téléphone retiré>' where email in ('<adresse retirée>', '<adresse retirée>');
update public.users set phone = '<téléphone retiré>' where email = '<adresse retirée>';
update public.users set phone = '<téléphone retiré>' where email = '<adresse retirée>';
update public.users set phone = '<téléphone retiré>' where email = '<adresse retirée>';
update public.users set phone = '<téléphone retiré>' where email = '<adresse retirée>';
update public.users set phone = '<téléphone retiré>' where email = '<adresse retirée>';
