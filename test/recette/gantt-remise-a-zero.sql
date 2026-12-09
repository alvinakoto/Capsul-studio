-- Remise à zéro des opérations de test du Gantt, sur la branche Supabase de recette (jamais en production).
-- À lancer avant chaque passage des scripts de recette du Gantt (Playwright, hors dépôt) : gantt.js recule la
-- limite de prêt de « 14 rue de Vesle », la fin des travaux de « 3 rue de Talleyrand » et l'acte de
-- « 8 boulevard Carnot » ; gantt-etape.js fait passer Talleyrand en Décoration.
-- Valeurs d'origine lues dans le fil (activites, première valeur de chaque date) pour Vesle, Lois et Noyon :
-- jamais recalculées à partir du jour, sinon la dérive testée (+10 j sur la livraison de Vesle) grossit d'un
-- jour par jour. Suivent la date du jour : l'acte de Carnot (dépassé de 5 jours), les dates prévues de
-- Talleyrand et la limite de prêt de Vesle (toujours à venir).
-- Écrit comme l'app : en tant que Quentin pour ses opérations, Alvin (admin) pour les autres, triggers et fil
-- compris. Chaque passage ajoute donc des lignes « modification » au fil de ces opérations.
do $$
declare
  q uuid := '3a000000-0000-4000-8000-000000000004';
  admin uuid := '3a000000-0000-4000-8000-000000000001';
  d date := (now() at time zone 'Europe/Paris')::date;
begin
  perform set_config('role', 'authenticated', true);
  -- Opérations de Quentin
  perform set_config('request.jwt.claims', json_build_object('sub', q, 'role', 'authenticated')::text, true);
  -- 14 rue de Vesle : dates de création (dérive de +10 j sur la livraison, voulue) ; limite de prêt toujours
  -- à venir (J+6, le 15 décembre au 9 décembre), le test de confirmation la recule de 5 jours
  update public.operations set date_acte_prevue = '2027-01-29', date_debut_travaux = '2027-02-13',
    date_fin_travaux_prevue = '2027-04-14', date_livraison_prevue = '2027-05-14', date_limite_pret = d + 6
   where adresse = '14 rue de Vesle' and charge_id = q;
  -- 3 rue de Talleyrand : en Travaux, fin prévue à J+25 (gantt-etape.js la fait passer en Décoration)
  update public.operations set etape = 'travaux', date_fin_travaux = null,
    date_fin_travaux_prevue = d + 25, date_livraison_prevue = d + 55
   where adresse = '3 rue de Talleyrand' and charge_id = q;
  -- 8 boulevard Carnot : acte prévu dépassé de 5 jours
  update public.operations set date_acte_prevue = d - 5, date_debut_travaux = d + 20, date_fin_travaux_prevue = d + 80,
    date_livraison_prevue = d + 100 where adresse = '8 boulevard Carnot' and charge_id = q;
  -- Autres opérations, comme admin
  perform set_config('request.jwt.claims', json_build_object('sub', admin, 'role', 'authenticated')::text, true);
  -- 3 rue des Lois : travaux commencés avant l'acte prévu (chevauchement), dates de création
  update public.operations set date_acte_prevue = '2027-02-13', date_debut_travaux = '2027-02-09',
    date_fin_travaux_prevue = '2027-05-04', date_livraison_prevue = '2027-06-03'
   where adresse = '3 rue des Lois';
  -- 38 rue de Noyon : en Offre validée, compromis prévu au 17 décembre (ce que le passage en Compromis avait posé, retiré)
  update public.operations set etape = 'offre_validee', date_compromis = null, date_acte_prevue = null, date_limite_pret = null
   where adresse = '38 rue de Noyon' and etape = 'compromis';
end $$;
select adresse, etape, date_compromis_prevue, date_compromis, date_limite_pret, date_acte_prevue, date_debut_travaux, date_fin_travaux_prevue, date_fin_travaux, date_livraison_prevue
from public.operations where adresse in ('14 rue de Vesle', '3 rue de Talleyrand', '8 boulevard Carnot', '3 rue des Lois', '38 rue de Noyon') order by adresse;
