-- LinkedIn parmi les origines d'un client (demande d'Alvin, 25 décembre 2026), à part des autres réseaux sociaux.
--
-- Objet : la contrainte clients_origine_check accepte « linkedin ». Rien d'autre ne change : aucune ligne, aucun droit,
-- aucune fonction.
--
-- Effet sur l'application en service : aucun. À appliquer avant de publier l'écran qui la propose : sans elle, choisir
-- LinkedIn est refusé par la base.
--
-- Prérequis : v2_squelette. À appliquer dans une seule transaction (apply_migration le fait). Bornes en tête, comme les
-- autres migrations. Aucune policy ; alter table verrouille un instant public.clients.
--
-- Annulation : supabase/retour_arriere/ (même nom de fichier), sous le nom annulation_origine_linkedin.

set local lock_timeout = '5s';
set local transaction_timeout = '6s';

alter table public.clients drop constraint clients_origine_check;
alter table public.clients add constraint clients_origine_check check (origine in ('site', 'publicite',
  'recommandation_client', 'partenaire', 'linkedin', 'reseaux_sociaux', 'reseau_equipe', 'autre', 'inconnue'));
