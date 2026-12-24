-- Tâches (sprint 4, spécification docs/v2/phase-1.md, sections 2.4, 2.6, 2.7, 3 et 7 ; calendrier 2.9 ; plan validé
-- par Alvin le 23 décembre 2026, docs/v2/sprint-4/README.md).
--
-- Objet :
--   1. les 46 modèles de tâches validés par Lucas, avec des identifiants fixes : les mêmes sur la recette et en
--      production, ce qui permet de copier les tâches de l'une à l'autre (bascule) ;
--   2. création des tâches par la base (private.generer_taches), dans la transaction du changement d'étape :
--      - à la création d'une opération, celles de l'étape de départ ; à chaque avancée, celles de toutes les étapes
--        franchies ; rien en reculant, rien pour une opération créée terminée ou abandonnée ;
--      - filtres : nature, achat comptant, client interne. Jamais de doublon (index uniques) ;
--      - responsable par défaut : le référent, la déco, l'intervenant travaux (à défaut le référent), la gestion ;
--        personne quand il n'y en a pas un seul : « à attribuer » ;
--      - à la création d'un client, ses deux tâches (documents, première sélection) ;
--   3. échéances calculées d'après la date de l'étape ou une date de référence, et recalculées quand cette date
--      bouge, sauf si quelqu'un a changé l'échéance (echeance_auto) ;
--   4. les tâches suivent les personnes : nouveau référent, nouveau chargé du client, déco ou responsable travaux
--      ajouté ou retiré ;
--   5. à l'abandon, les tâches ouvertes passent « sans objet » sans auteur (traitee_par vide) ; rouvrir l'opération
--      les rouvre. Même chose pour les tâches types d'un client passé OFF ou Terminé. Pendant un import (reprise),
--      les tâches existantes suivent de la même façon leur dossier (personnes, abandon, dates), sans prévenir
--      personne ; aucune tâche n'est créée ;
--   6. dossiers déjà ouverts (repris de Notion) : rien ne se crée tout seul. public.modeles_etape(p_op) montre la
--      liste de l'étape en cours, public.preparer_taches_etape(p_op, p_faites) l'enregistre, avec ce qui est déjà
--      fait ; une échéance déjà passée devient « dans 7 jours ». operations_tableau dit quelles opérations n'ont
--      encore aucune tâche pour leur étape, alors que la liste en prévoit (taches_a_preparer). L'import n'ajoute pas
--      de déco : elle rejoint un dossier repris avec ses premières tâches, sauf si quelqu'un l'en a retirée ;
--   7. notifications : une seule par personne pour des tâches créées ou reçues en lot (taches_etape), une par tâche
--      confiée par quelqu'un d'autre (tache_attribuee), avec mail rapide. Une tâche traitée ou confiée à un autre
--      efface sa notification encore non lue ;
--   8. droits (option 2) : tout compte actif lit les tâches et en crée sur un dossier qu'il voit ; une tâche se
--      modifie par son responsable, son auteur, les intervenants du client et les admins ; une tâche issue d'un
--      modèle ne se supprime pas. Les modèles se lisent par l'équipe et se modifient par les admins ;
--   9. temps réel sur taches.
-- Hors de cette migration : rappels et mail du matin (v2_rappels).
--
-- Réglage interne capsul.taches, local à la transaction, posé par ces fonctions seulement : « generation » (pas une
-- notification par tâche), « recalcul » (l'échéance reste automatique), « abandon » (fermée sans auteur).
--
-- Effet sur l'application en service : aucun. Les tables du suivi sont vides en production et les écrans sont
-- derrière SUIVI_ACTIF. c_operations_apres, c_membres_apres et c_clients_apres sont remplacées par leur version
-- précédente complétée ; operations_tableau gagne une colonne en fin de liste.
--
-- Prérequis : v2_fil_notifications. À appliquer dans une seule transaction (apply_migration le fait). Bornes en
-- tête, comme les autres migrations : 5 s pour chaque attente d'un verrou, 6 s pour toute la migration. Les create
-- policy de postgres verrouillent aussi auth, storage et realtime (supautils 3.4.0). En cas d'attente, la migration
-- s'annule sans rien changer et se relance. Appliquer en heure creuse.
--
-- Annulation : supabase/retour_arriere/ (même nom de fichier), sous le nom annulation_taches.

set local lock_timeout = '5s';
set local transaction_timeout = '6s';

-- 0. Prérequis -----------------------------------------------------------------------------------------------

do $$
begin
  if pg_catalog.to_regprocedure('private.notifier(uuid[], text, uuid, uuid, uuid, bigint, jsonb, text, text, text)') is null
     or pg_catalog.to_regprocedure('private.client_de_operation()') is null
     or pg_catalog.to_regprocedure('private.clients_apres()') is null then
    raise exception 'v2_taches annulée : prérequis absents (v2_operations et v2_fil_notifications). Rien n''a été changé.';
  end if;
end $$;

-- 1. Modèles de tâches ---------------------------------------------------------------------------------------

-- ordre : le numéro de la spécification (section 3). Une ligne déjà présente (migration rejouée après son
-- annulation) garde ce que les admins y ont changé.
insert into public.modeles_taches
  (id, code, etape, ordre, titre, aide, role_cible, echeance_ref, echeance_jours, natures, sauf_comptant, sauf_interne, role_partenaire)
values
  -- Création du client (à partir de la signature du contrat)
  ('7ac4e000-0000-4000-8000-000000000001', 'client.fiche_renseignements', 'client', 1,
   'Récupérer la fiche de renseignements et les documents', null,
   'charge', 'date_etape', 7, '{locatif,rp,marchand}', false, true, null),
  ('7ac4e000-0000-4000-8000-000000000002', 'client.premiere_selection', 'client', 2,
   'Envoyer une première sélection de biens par mail', null,
   'charge', 'date_etape', 14, '{locatif,rp,marchand}', false, true, null),
  -- Sous offre
  ('7ac4e000-0000-4000-8000-000000000003', 'sous_offre.points_essentiels', 'sous_offre', 3,
   'Contrôler les 5 points essentiels au compromis',
   E'1. Prêt : la condition de prêt reprend le plan écrit du courtier (montant, durée, taux maximal hors assurance, délai).\n'
   || E'2. Exploitation : la copropriété et la mairie permettent l’exploitation prévue (permis de louer, règlement, changement d’usage, taille des chambres).\n'
   || E'3. Travaux et DPE : le DPE réel est vérifié, la classe visée est estimée par un diagnostiqueur, les autres diagnostics sont chiffrés.\n'
   || E'4. Copropriété : les travaux déjà votés restent au vendeur ; nos travaux sur les parties communes ou l’aspect extérieur passent en assemblée.\n'
   || E'5. Occupation : le bien est libre au jour de l’acte, ou un congé valable est déjà donné.\n'
   || 'À J+2, tout est demandé et ce qui est arrivé est vérifié.',
   'charge', 'date_etape', 2, '{locatif,rp,marchand}', false, false, null),
  ('7ac4e000-0000-4000-8000-000000000004', 'sous_offre.offre_signee', 'sous_offre', 4,
   'Déposer l’offre signée par le client', null,
   'charge', 'date_etape', 1, '{locatif,rp,marchand}', false, false, null),
  -- Offre validée
  ('7ac4e000-0000-4000-8000-000000000005', 'offre_validee.offre_contresignee', 'offre_validee', 5,
   'Déposer l’offre contresignée', null,
   'charge', 'date_etape', 1, '{locatif,rp,marchand}', false, false, null),
  ('7ac4e000-0000-4000-8000-000000000006', 'offre_validee.groupe_whatsapp', 'offre_validee', 6,
   'Créer le groupe WhatsApp et coller le lien d’invitation',
   'Dans le groupe : le chargé, la déco, Lucas et le client. Le lien se colle dans les liens de l’opération.',
   'charge', 'date_etape', 1, '{locatif,rp,marchand}', false, false, null),
  ('7ac4e000-0000-4000-8000-000000000007', 'offre_validee.dossier_notaire', 'offre_validee', 7,
   'Transmettre à l’agent ou au vendeur la CNI, le plan de financement et les coordonnées du notaire', null,
   'charge', 'date_etape', 3, '{locatif,rp,marchand}', false, false, null),
  ('7ac4e000-0000-4000-8000-000000000008', 'offre_validee.devis_travaux', 'offre_validee', 8,
   'Faire établir le devis travaux sur Obat d’après le cahier des charges du client', null,
   'charge', 'date_etape', 7, '{locatif,rp,marchand}', false, false, null),
  ('7ac4e000-0000-4000-8000-000000000009', 'offre_validee.cahier_des_charges', 'offre_validee', 9,
   'Vérifier le cahier des charges avant l’artisan', null,
   'travaux', 'date_etape', 9, '{locatif,rp,marchand}', false, false, null),
  ('7ac4e000-0000-4000-8000-000000000010', 'offre_validee.devis_ameublement', 'offre_validee', 10,
   'Devis ameublement, offre LLD ou LCD', null,
   'deco', 'date_etape', 10, '{locatif,rp}', false, false, null),
  ('7ac4e000-0000-4000-8000-000000000011', 'offre_validee.financement_meubles', 'offre_validee', 11,
   'Valider le financement des meubles avec le client', null,
   'charge', 'date_etape', 10, '{locatif,rp}', false, false, null),
  ('7ac4e000-0000-4000-8000-000000000012', 'offre_validee.retroplanning', 'offre_validee', 12,
   'Placer le chantier dans le rétroplanning', null,
   'travaux', 'date_etape', 10, '{locatif,rp,marchand}', false, false, null),
  ('7ac4e000-0000-4000-8000-000000000013', 'offre_validee.projet_compromis', 'offre_validee', 13,
   'Étudier le projet de compromis avec le client', null,
   'charge', 'date_etape', 12, '{locatif,rp,marchand}', false, false, null),
  ('7ac4e000-0000-4000-8000-000000000014', 'offre_validee.signature', 'offre_validee', 14,
   'Organiser la signature, en présence ou par procuration', null,
   'charge', 'date_etape', 12, '{locatif,rp,marchand}', false, false, null),
  ('7ac4e000-0000-4000-8000-000000000015', 'offre_validee.budgets', 'offre_validee', 15,
   'Bloquer les budgets avec le client, le courtier, le décorateur, les artisans et le notaire', null,
   'charge', 'date_etape', 14, '{locatif,rp,marchand}', false, false, null),
  -- Compromis
  ('7ac4e000-0000-4000-8000-000000000016', 'compromis.date_demarrage', 'compromis', 16,
   'Rappeler la date de démarrage à l’entreprise de rénovation', null,
   'charge', 'date_etape', 3, '{locatif,rp,marchand}', false, false, null),
  ('7ac4e000-0000-4000-8000-000000000017', 'compromis.retroplanning', 'compromis', 17,
   'Reporter les dates du compromis, de la condition de prêt et de l’acte prévu dans le rétroplanning chantier', null,
   'travaux', 'date_etape', 3, '{locatif,rp,marchand}', false, false, null),
  ('7ac4e000-0000-4000-8000-000000000018', 'compromis.financement', 'compromis', 18,
   'Lancer le dossier de financement, avec le courtier partenaire ou la banque du client', null,
   'charge', 'date_etape', 3, '{locatif,rp,marchand}', true, false, 'courtier'),
  ('7ac4e000-0000-4000-8000-000000000019', 'compromis.assurance_pret', 'compromis', 19,
   'Mise en relation avec le partenaire assurance de prêt', null,
   'charge', 'date_etape', 7, '{locatif,rp,marchand}', true, false, 'assurance_emprunteur'),
  ('7ac4e000-0000-4000-8000-000000000020', 'compromis.prise_de_cotes', 'compromis', 20,
   'Prise de cotes ou visite virtuelle hors Reims', null,
   'deco', 'date_etape', 14, '{locatif,rp,marchand}', false, false, null),
  ('7ac4e000-0000-4000-8000-000000000021', 'compromis.reglement_devis', 'compromis', 21,
   'Faire régler le devis ameublement pour lancer les 3D', null,
   'deco', 'date_etape', 21, '{locatif,rp}', false, false, null),
  ('7ac4e000-0000-4000-8000-000000000022', 'compromis.acompte_travaux', 'compromis', 22,
   'Envoyer la 1re facture d’acompte travaux sur Obat', null,
   'travaux', 'date_etape', 21, '{locatif,rp,marchand}', false, false, null),
  ('7ac4e000-0000-4000-8000-000000000023', 'compromis.devis_signes', 'compromis', 23,
   'Collecter les 2 devis signés',
   'Après le délai de réflexion de 10 jours qui suit l’offre de prêt. Achat comptant : 11 jours après le compromis.',
   'charge', 'date_accord_pret', 11, '{locatif,rp,marchand}', false, false, null),
  -- Acte authentique
  ('7ac4e000-0000-4000-8000-000000000024', 'acte_authentique.cles', 'acte_authentique', 24,
   'Récupérer les clés et faire un double', null,
   'charge', 'date_etape', 2, '{locatif,rp,marchand}', false, false, null),
  ('7ac4e000-0000-4000-8000-000000000025', 'acte_authentique.refacturer_cles', 'acte_authentique', 25,
   'Refacturer le double des clés', null,
   'gestion', 'date_etape', 7, '{locatif,rp,marchand}', false, false, null),
  ('7ac4e000-0000-4000-8000-000000000026', 'acte_authentique.electricite', 'acte_authentique', 26,
   'Ouvrir l’électricité, numéro PRM', null,
   'charge', 'date_etape', 3, '{locatif,rp,marchand}', false, false, null),
  ('7ac4e000-0000-4000-8000-000000000027', 'acte_authentique.demarrage', 'acte_authentique', 27,
   'Confirmer la date précise de démarrage, acompte reçu', null,
   'travaux', 'date_etape', 3, '{locatif,rp,marchand}', false, false, null),
  -- Travaux
  ('7ac4e000-0000-4000-8000-000000000028', 'travaux.retro_commission', 'travaux', 28,
   'Facture de rétro-commission à l’entreprise de rénovation',
   'Le montant se reporte ensuite sur l’opération, dans « Financement et honoraires ».',
   'gestion', 'date_etape', 7, '{locatif,rp,marchand}', false, false, null),
  ('7ac4e000-0000-4000-8000-000000000029', 'travaux.suivi_de_chantier', 'travaux', 29,
   'Facture de suivi de chantier au client', null,
   'gestion', 'date_etape', 7, '{locatif,rp,marchand}', false, false, null),
  ('7ac4e000-0000-4000-8000-000000000030', 'travaux.liste_materiaux', 'travaux', 30,
   'Envoyer la liste de matériaux aux artisans', null,
   'deco', 'date_etape', 3, '{locatif,rp,marchand}', false, false, null),
  ('7ac4e000-0000-4000-8000-000000000031', 'travaux.trois_d', 'travaux', 31,
   'Réaliser les 3D si le devis ameublement est réglé', null,
   'deco', 'date_etape', 14, '{locatif,rp}', false, false, null),
  ('7ac4e000-0000-4000-8000-000000000032', 'travaux.finitions', 'travaux', 32,
   'Vérifier les finitions', null,
   'travaux', 'date_fin_travaux_prevue', -2, '{locatif,rp,marchand}', false, false, null),
  ('7ac4e000-0000-4000-8000-000000000033', 'travaux.dernier_acompte', 'travaux', 33,
   'Déclencher le dernier acompte, chantier terminé seulement', null,
   'travaux', 'date_fin_travaux_prevue', 0, '{locatif,rp,marchand}', false, false, null),
  ('7ac4e000-0000-4000-8000-000000000034', 'travaux.mise_en_vente', 'travaux', 34,
   'Mettre le bien en vente', null,
   'charge', 'date_fin_travaux_prevue', 7, '{marchand}', false, false, null),
  -- Décoration (locatif et RP)
  ('7ac4e000-0000-4000-8000-000000000035', 'decoration.moodboard', 'decoration', 35,
   'Moodboard', null,
   'deco', 'date_etape', 7, '{locatif,rp}', false, false, null),
  ('7ac4e000-0000-4000-8000-000000000036', 'decoration.liste_shopping', 'decoration', 36,
   'Liste shopping', null,
   'deco', 'date_etape', 14, '{locatif,rp}', false, false, null),
  ('7ac4e000-0000-4000-8000-000000000037', 'decoration.commandes', 'decoration', 37,
   'Passer les commandes après règlement', null,
   'deco', 'date_etape', 21, '{locatif,rp}', false, false, null),
  ('7ac4e000-0000-4000-8000-000000000038', 'decoration.livraisons', 'decoration', 38,
   'Planifier les livraisons et les monteurs', null,
   'deco', 'date_etape', 24, '{locatif,rp}', false, false, null),
  ('7ac4e000-0000-4000-8000-000000000039', 'decoration.menage', 'decoration', 39,
   'Organiser le ménage', null,
   'deco', 'date_livraison_prevue', -1, '{locatif,rp}', false, false, null),
  ('7ac4e000-0000-4000-8000-000000000040', 'decoration.reglement_total', 'decoration', 40,
   'Vérifier le règlement total, facture de complément si besoin', null,
   'gestion', 'date_livraison_prevue', 0, '{locatif,rp}', false, false, null),
  ('7ac4e000-0000-4000-8000-000000000041', 'decoration.informer_client', 'decoration', 41,
   'Vérifier que le ménage est passé, puis informer le client de la livraison', null,
   'charge', 'date_livraison_prevue', 0, '{locatif,rp}', false, false, null),
  -- Terminée
  ('7ac4e000-0000-4000-8000-000000000042', 'terminee.gestion_locative', 'terminee', 42,
   'Passation à l’agence partenaire de gestion locative', null,
   'charge', 'date_etape', 7, '{locatif}', false, false, 'gestion_locative'),
  ('7ac4e000-0000-4000-8000-000000000043', 'terminee.satisfaction', 'terminee', 43,
   'Envoyer puis analyser le questionnaire de satisfaction', null,
   'charge', 'date_etape', 7, '{locatif,rp,marchand}', false, true, null),
  ('7ac4e000-0000-4000-8000-000000000044', 'terminee.avis_google', 'terminee', 44,
   'Avis Google, recommandation, envie de réinvestir', null,
   'charge', 'date_etape', 30, '{locatif,rp,marchand}', false, true, null),
  ('7ac4e000-0000-4000-8000-000000000045', 'terminee.partenaires', 'terminee', 45,
   'Proposer les partenaires assurance et expert-comptable', null,
   'charge', 'date_etape', 30, '{locatif}', false, false, 'expert_comptable'),
  ('7ac4e000-0000-4000-8000-000000000046', 'terminee.photos', 'terminee', 46,
   'Photos et contenu réseaux sociaux', null,
   'deco', 'date_etape', 14, '{locatif,rp,marchand}', false, false, null)
on conflict (code) do nothing;

-- 2. Dates et responsables ------------------------------------------------------------------------------------

-- Date à laquelle une étape a été franchie, si elle est saisie.
create or replace function private.date_etape(o public.operations, e text) returns date
language sql stable set search_path = '' as $$
  select case e when 'offre_validee' then o.date_offre_validee when 'compromis' then o.date_compromis
                when 'acte_authentique' then o.date_acte when 'travaux' then o.date_debut_travaux
                when 'decoration' then o.date_fin_travaux when 'terminee' then coalesce(o.date_livraison, o.date_revente) end
$$;
comment on function private.date_etape(public.operations, text) is 'Date saisie d''une étape d''opération (vide si elle ne l''est pas).';

-- Date de référence d'une échéance. date_etape : la date de l'étape, sinon le jour du passage. Achat comptant :
-- le compromis tient lieu d'accord de prêt. Vide : l'échéance se calculera quand la date sera saisie.
create or replace function private.date_ref(o public.operations, ref text, e text) returns date
language sql stable set search_path = '' as $$
  select case ref
    when 'date_etape' then coalesce(private.date_etape(o, e), private.aujourdhui())
    when 'date_compromis' then o.date_compromis
    when 'date_limite_pret' then o.date_limite_pret
    when 'date_accord_pret' then case when o.financement_mode = 'comptant' then o.date_compromis else o.date_accord_pret end
    when 'date_acte' then o.date_acte
    when 'date_debut_travaux' then o.date_debut_travaux
    when 'date_fin_travaux_prevue' then o.date_fin_travaux_prevue
    when 'date_livraison_prevue' then o.date_livraison_prevue end
$$;
comment on function private.date_ref(public.operations, text, text) is
  'Date de référence de l''échéance d''une tâche ; vide tant que la date n''est pas saisie.';

-- Responsable d'un rôle sur une opération : un compte actif, et un seul candidat ; sinon vide (« à attribuer »).
create or replace function private.responsable_par_defaut(p_op uuid, p_role text) returns uuid
language sql stable security definer set search_path = '' as $$
  select u.id
    from public.users u
   where u.actif and u.id = case p_role
     when 'charge' then (select o.charge_id from public.operations o where o.id = p_op)
     when 'gestion' then (select (pg_catalog.array_agg(g.id))[1] from public.users g
                           where g.actif and 'gestion' = any (g.fonctions) having pg_catalog.count(*) = 1)
     else coalesce((select (pg_catalog.array_agg(m.user_id))[1]
                      from public.operation_membres m
                      join public.users mu on mu.id = m.user_id and mu.actif
                     where m.operation_id = p_op and m.role = p_role having pg_catalog.count(*) = 1),
                   case when p_role = 'travaux' then (select o.charge_id from public.operations o where o.id = p_op) end)
   end
$$;
comment on function private.responsable_par_defaut(uuid, text) is
  'Responsable d''une tâche selon son rôle : référent, déco, travaux (à défaut le référent) ou gestion. Vide : à attribuer.';

-- Modèles d'une opération pour les étapes de rang p_rang_de (exclu) à p_rang_a (compris). Une seule sélection, pour
-- la création automatique et pour la préparation d'un dossier déjà ouvert.
create or replace function private.modeles_applicables(p_op uuid, p_rang_de int, p_rang_a int)
returns setof public.modeles_taches
language sql stable security definer set search_path = '' as $$
  select m.*
    from public.operations o
    join public.clients c on c.id = o.client_id
    join public.modeles_taches m on m.actif and m.etape <> 'client' and o.nature = any (m.natures)
     and private.rang_etape(m.etape) > p_rang_de and private.rang_etape(m.etape) <= p_rang_a
     and not (m.sauf_comptant and coalesce(o.financement_mode, '') = 'comptant')
     and not (m.sauf_interne and c.type_client = 'interne')
   where o.id = p_op
   order by m.ordre
$$;
comment on function private.modeles_applicables(uuid, int, int) is
  'Modèles de tâches d''une opération entre deux étapes : nature, achat comptant, client interne.';

-- Dossier repris de Notion sans déco (l'import n'en ajoute pas) : la déco par défaut des opérations neuves, qui le
-- rejoint avec ses premières tâches. Vide si le dossier a une déco, ou si quelqu'un l'en a retirée.
create or replace function private.deco_a_ajouter(p_op uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select d.id
    from public.operations o
   cross join lateral (select (pg_catalog.array_agg(u.id))[1] as id from public.users u
                        where u.actif and 'deco' = any (u.fonctions) having pg_catalog.count(*) = 1) as d
   where o.id = p_op and o.notion_id is not null and o.nature in ('locatif', 'rp')
     and not exists (select 1 from public.operation_membres m
                      where m.operation_id = o.id and (m.role = 'deco' or m.user_id = d.id))
     and not exists (select 1 from public.activites a
                      where a.operation_id = o.id and a.evenement = 'membre_retire' and a.donnees->>'role' = 'deco')
$$;
comment on function private.deco_a_ajouter(uuid) is
  'Déco par défaut à ajouter à une opération reprise de Notion qui n''en a pas ; vide sinon, ou si elle en a été retirée.';

-- 3. Gardes (b_, before) --------------------------------------------------------------------------------------

create or replace function private.taches_avant() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_interne text := coalesce(pg_catalog.current_setting('capsul.taches', true), '');
begin
  if private.en_reprise() then
    return new;
  end if;
  -- Compte connecté mais inactif : la RLS refusera l'écriture (comme pour les opérations)
  if auth.uid() is not null and not private.est_membre_actif() then
    return new;
  end if;
  if new.assigne_id is not null and (tg_op = 'INSERT' or new.assigne_id is distinct from old.assigne_id)
     and not private.compte_actif(new.assigne_id) then
    raise exception 'compte_inactif';
  end if;
  if tg_op = 'INSERT' then
    if new.modele_id is null then   -- tâche libre : aucun calcul ne suit son échéance
      new.echeance_ref := null;
      new.echeance_jours := null;
      new.echeance_auto := false;
    end if;
  elsif new.echeance is distinct from old.echeance and v_interne <> 'recalcul' then
    new.echeance_auto := false;     -- changée par quelqu'un : plus jamais recalculée
  end if;
  -- Faite ou sans objet : qui et quand, posés par la base. Fermée par un abandon : personne.
  if new.statut = 'a_faire' then
    new.traitee_le := null;
    new.traitee_par := null;
  elsif tg_op = 'INSERT' or new.statut is distinct from old.statut then
    new.traitee_le := pg_catalog.now();
    new.traitee_par := case when v_interne = 'abandon' then null else auth.uid() end;
  else
    new.traitee_le := old.traitee_le;
    new.traitee_par := old.traitee_par;
  end if;
  return new;
end
$$;
comment on function private.taches_avant() is
  'Trigger b_taches_avant : responsable actif, échéance changée à la main, date et auteur du traitement.';

create trigger a_client before insert or update of operation_id on public.taches
  for each row execute function private.client_de_operation();
create trigger b_audit before insert or update on public.taches
  for each row execute function private.horodater();
create trigger b_taches_avant before insert or update on public.taches
  for each row execute function private.taches_avant();
create trigger b_audit before insert or update on public.modeles_taches
  for each row execute function private.horodater();

-- 4. Notifications des tâches (c_, after) ---------------------------------------------------------------------

-- Tâches créées ou reçues en lot : une notification par personne, avec leur nombre (p_assignes : un identifiant
-- par tâche). Chaque lot a sa clé : rien ne le crée deux fois, et deux lots d'une même transaction se voient.
create or replace function private.notifier_taches(p_client uuid, p_op uuid, p_assignes uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r record;
begin
  for r in select a.id, pg_catalog.count(*) as nb from pg_catalog.unnest(p_assignes) as a(id)
            where a.id is not null group by a.id loop
    perform private.notifier(array[r.id], 'taches_etape', p_client, p_op, null, null,
      pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object('nb', r.nb, 'auteur', auth.uid())),
      case when p_op is not null then '/operations/' || p_op || '?onglet=a-faire' else '/clients/' || p_client end,
      'rapide', 'taches_etape:' || pg_catalog.gen_random_uuid());
  end loop;
end
$$;
comment on function private.notifier_taches(uuid, uuid, uuid[]) is
  'Tâches créées ou reçues en lot : une notification par personne, avec leur nombre.';

create or replace function private.taches_apres() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if private.en_reprise() then
    return null;
  end if;
  -- « En faire une tâche » : le fil du dossier le dit
  if tg_op = 'INSERT' and new.activite_source_id is not null then
    perform private.ecrire_evenement(new.client_id, new.operation_id, 'tache_creee',
      pg_catalog.jsonb_build_object('tache_id', new.id, 'titre', new.titre, 'assigne', new.assigne_id));
  end if;
  -- Traitée, ou confiée à quelqu'un d'autre : la notification encore non lue n'a plus d'objet, aucun mail ne part
  if tg_op = 'UPDATE' and (new.statut <> 'a_faire' or new.assigne_id is distinct from old.assigne_id) then
    delete from public.notifications n
     where n.tache_id = new.id and n.lue_le is null and n.email_envoye_le is null;
  end if;
  -- Confiée par quelqu'un d'autre (notifier écarte l'auteur) ; en lot, notifier_taches s'en charge
  if new.statut = 'a_faire' and new.assigne_id is not null
     and (tg_op = 'INSERT' or new.assigne_id is distinct from old.assigne_id)
     and coalesce(pg_catalog.current_setting('capsul.taches', true), '') <> 'generation' then
    perform private.notifier(array[new.assigne_id], 'tache_attribuee', new.client_id, new.operation_id, new.id, null,
      pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object('auteur', auth.uid(), 'titre', new.titre)),
      case when new.operation_id is not null then '/operations/' || new.operation_id
           else '/clients/' || new.client_id end || '?tache=' || new.id,
      'rapide', 'tache_attribuee:' || new.id || ':' || pg_catalog.pg_current_xact_id()::text);
  end if;
  return null;
end
$$;
comment on function private.taches_apres() is
  'Trigger c_taches_apres : événement tache_creee, notification d''attribution, notification devenue sans objet effacée.';

create trigger c_taches_apres after insert or update on public.taches
  for each row execute function private.taches_apres();

-- 5. Création, recalcul, attribution --------------------------------------------------------------------------

create or replace function private.generer_taches(p_op uuid, p_rang_de int, p_rang_a int) returns void
language plpgsql security definer set search_path = '' as $$
declare
  o public.operations;
  v_assignes uuid[];
begin
  if private.en_reprise() then
    return;
  end if;
  select * into o from public.operations where id = p_op;
  if not found or o.statut = 'abandonnee' then
    return;
  end if;
  if exists (select 1 from private.modeles_applicables(o.id, p_rang_de, p_rang_a) as m where m.role_cible = 'deco') then
    insert into public.operation_membres (operation_id, user_id, role)
    select o.id, d.id, 'deco' from private.deco_a_ajouter(o.id) as d(id) where d.id is not null;
  end if;
  perform pg_catalog.set_config('capsul.taches', 'generation', true);
  with nouvelles as (
    insert into public.taches (client_id, operation_id, modele_id, etape, titre, description, role_cible, assigne_id,
                               echeance_ref, echeance_jours, echeance, ordre)
    select o.client_id, o.id, m.id, m.etape, m.titre, m.aide, m.role_cible,
           private.responsable_par_defaut(o.id, m.role_cible), m.echeance_ref, m.echeance_jours,
           private.date_ref(o, m.echeance_ref, m.etape) + m.echeance_jours, m.ordre
      from private.modeles_applicables(o.id, p_rang_de, p_rang_a) as m
    on conflict (operation_id, modele_id) where operation_id is not null and modele_id is not null do nothing
    returning assigne_id)
  select pg_catalog.array_agg(n.assigne_id) into v_assignes from nouvelles n;
  perform pg_catalog.set_config('capsul.taches', '', true);
  perform private.notifier_taches(o.client_id, o.id, v_assignes);
end
$$;
comment on function private.generer_taches(uuid, int, int) is
  'Crée les tâches des étapes de rang p_rang_de (exclu) à p_rang_a (compris), sans doublon, avec une notification par personne.';

-- Tâches d'un client qui vient de signer (étape « client » des modèles)
create or replace function private.generer_taches_client(p_client uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  c public.clients;
  v_assignes uuid[];
begin
  if private.en_reprise() then
    return;
  end if;
  select * into c from public.clients where id = p_client;
  if not found or c.stade <> 'client' or c.statut in ('off', 'termine') then
    return;
  end if;
  perform pg_catalog.set_config('capsul.taches', 'generation', true);
  with nouvelles as (
    insert into public.taches (client_id, modele_id, etape, titre, description, role_cible, assigne_id,
                               echeance_ref, echeance_jours, echeance, ordre)
    select c.id, m.id, m.etape, m.titre, m.aide, m.role_cible,
           case when m.role_cible = 'charge' and private.compte_actif(c.charge_id) then c.charge_id end,
           m.echeance_ref, m.echeance_jours,
           coalesce(c.date_signature_contrat, private.aujourdhui()) + m.echeance_jours, m.ordre
      from public.modeles_taches m
     where m.actif and m.etape = 'client' and not (m.sauf_interne and c.type_client = 'interne')
    on conflict (client_id, modele_id) where operation_id is null and modele_id is not null do nothing
    returning assigne_id)
  select pg_catalog.array_agg(n.assigne_id) into v_assignes from nouvelles n;
  perform pg_catalog.set_config('capsul.taches', '', true);
  perform private.notifier_taches(c.id, null, v_assignes);
end
$$;
comment on function private.generer_taches_client(uuid) is
  'Crée les tâches d''un client à la signature (documents, première sélection), sans doublon.';

-- Une date de l'opération a changé : seules les tâches ouvertes dont la date de référence a bougé sont recalculées,
-- sauf celles dont quelqu'un a changé l'échéance.
create or replace function private.recalculer_echeances(p_avant public.operations, p_apres public.operations) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_catalog.set_config('capsul.taches', 'recalcul', true);
  update public.taches t
     set echeance = private.date_ref(p_apres, t.echeance_ref, t.etape) + t.echeance_jours
   where t.operation_id = p_apres.id and t.statut = 'a_faire' and t.echeance_auto and t.echeance_ref is not null
     and private.date_ref(p_apres, t.echeance_ref, t.etape) is distinct from private.date_ref(p_avant, t.echeance_ref, t.etape);
  perform pg_catalog.set_config('capsul.taches', '', true);
end
$$;
comment on function private.recalculer_echeances(public.operations, public.operations) is
  'Recalcule les échéances automatiques dont la date de référence a changé.';

-- Une personne arrive ou part : les tâches ouvertes de ces rôles qu'avait p_ancien (vide : « à attribuer ») vont au
-- responsable par défaut, avec une seule notification. Tourne aussi pendant la reprise (sans notification).
create or replace function private.reattribuer_taches(p_op uuid, p_roles text[], p_ancien uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_role text;
  v_nouveau uuid;
  v_nb int;
  v_assignes uuid[] := '{}';
begin
  perform pg_catalog.set_config('capsul.taches', 'generation', true);
  foreach v_role in array p_roles loop
    v_nouveau := private.responsable_par_defaut(p_op, v_role);
    continue when v_nouveau is not distinct from p_ancien;
    update public.taches set assigne_id = v_nouveau
     where operation_id = p_op and role_cible = v_role and statut = 'a_faire' and assigne_id is not distinct from p_ancien;
    get diagnostics v_nb = row_count;
    if v_nouveau is not null then
      v_assignes := v_assignes || pg_catalog.array_fill(v_nouveau, array[v_nb]);
    end if;
  end loop;
  perform pg_catalog.set_config('capsul.taches', '', true);
  if pg_catalog.cardinality(v_assignes) > 0 then
    perform private.notifier_taches((select o.client_id from public.operations o where o.id = p_op), p_op, v_assignes);
  end if;
end
$$;
comment on function private.reattribuer_taches(uuid, text[], uuid) is
  'Donne au responsable par défaut les tâches ouvertes de ces rôles qu''avait une personne (ou personne).';

-- 6. Effets des opérations, des intervenants et des clients ---------------------------------------------------

-- Version de v2_fil_notifications, à l'identique, plus les tâches (étapes 1, 1 bis et 6).
create or replace function private.operations_apres() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_deco uuid;
  v_modifs jsonb;
begin
  -- 1. Le référent est toujours intervenant « charge » ; l'ancien passe « suivi » (avant l'insertion, pour
  --    l'index unique) et ses tâches ouvertes de référent passent au nouveau. Aussi pendant la reprise.
  if tg_op = 'UPDATE' and old.charge_id is not null and new.charge_id is distinct from old.charge_id then
    update public.operation_membres set role = 'suivi'
     where operation_id = new.id and user_id = old.charge_id and role = 'charge';
  end if;
  if new.charge_id is not null and (tg_op = 'INSERT' or new.charge_id is distinct from old.charge_id) then
    insert into public.operation_membres (operation_id, user_id, role)
    values (new.id, new.charge_id, 'charge')
    on conflict (operation_id, user_id) do update set role = 'charge';
  end if;
  if tg_op = 'UPDATE' and new.charge_id is not null and new.charge_id is distinct from old.charge_id then
    perform private.reattribuer_taches(new.id, array['charge', 'travaux'], old.charge_id);
  end if;

  -- 1 bis. Les tâches existantes suivent l'opération, pendant la reprise aussi (un dossier mis à jour depuis Notion) :
  --    à l'abandon, les tâches ouvertes passent « sans objet », sans auteur, et rouvrir l'opération les rouvre ;
  --    les échéances dont la date de référence a bougé sont recalculées.
  if tg_op = 'UPDATE' then
    if new.statut = 'abandonnee' and old.statut <> 'abandonnee' then
      perform pg_catalog.set_config('capsul.taches', 'abandon', true);
      update public.taches set statut = 'sans_objet', traitee_le = pg_catalog.now(), traitee_par = null
       where operation_id = new.id and statut = 'a_faire';
      perform pg_catalog.set_config('capsul.taches', '', true);
    elsif old.statut = 'abandonnee' and new.statut <> 'abandonnee' then
      update public.taches set statut = 'a_faire', traitee_le = null
       where operation_id = new.id and statut = 'sans_objet' and traitee_par is null;
    end if;
    perform private.recalculer_echeances(old, new);
  end if;

  -- 2. Reprise : ni déco ajoutée d'office, ni événement, ni nouvelle tâche
  if private.en_reprise() then
    return null;
  end if;

  if tg_op = 'INSERT' then
    -- 3. Déco par défaut : le seul compte actif de fonction deco, pour une opération locative ou RP
    if new.nature in ('locatif', 'rp') then
      select (pg_catalog.array_agg(u.id))[1] into v_deco
        from public.users u
       where u.actif and 'deco' = any (u.fonctions)
      having pg_catalog.count(*) = 1;
      if v_deco is not null and v_deco is distinct from new.charge_id then
        insert into public.operation_membres (operation_id, user_id, role)
        values (new.id, v_deco, 'deco')
        on conflict (operation_id, user_id) do nothing;
      end if;
    end if;
    -- 4. Événement de création
    perform private.ecrire_evenement(new.client_id, new.id, 'operation_creee',
      pg_catalog.jsonb_build_object('etape', new.etape, 'statut', new.statut, 'charge', new.charge_id));
    -- 6. Tâches de l'étape de départ (rien pour une opération créée déjà fermée)
    if new.statut in ('en_cours', 'standby') then
      perform private.generer_taches(new.id, private.rang_etape(new.etape) - 1, private.rang_etape(new.etape));
    end if;
    return null;
  end if;

  -- 4. Événements : étape, statut (avec le motif), référent, puis une seule ligne pour le reste
  if new.etape is distinct from old.etape then
    perform private.ecrire_evenement(new.client_id, new.id, 'etape',
      pg_catalog.jsonb_build_object('etape', pg_catalog.jsonb_build_array(old.etape, new.etape)));
  end if;
  if new.statut is distinct from old.statut then
    perform private.ecrire_evenement(new.client_id, new.id, 'statut',
      pg_catalog.jsonb_build_object('statut', pg_catalog.jsonb_build_array(old.statut, new.statut),
                                    'motif', new.motif_abandon));
  end if;
  if new.charge_id is distinct from old.charge_id then
    perform private.ecrire_evenement(new.client_id, new.id, 'charge',
      pg_catalog.jsonb_build_object('charge', pg_catalog.jsonb_build_array(old.charge_id, new.charge_id)));
  end if;
  select pg_catalog.jsonb_object_agg(n.key, pg_catalog.jsonb_build_array(o.value, n.value))
    into v_modifs
    from pg_catalog.jsonb_each(pg_catalog.to_jsonb(new)) as n
    join pg_catalog.jsonb_each(pg_catalog.to_jsonb(old)) as o on o.key = n.key
   where n.key = any (array[
           'client_id', 'fiche_id', 'adresse', 'ville_id', 'ville_autre', 'type_bien', 'nature', 'exploitations',
           'projet_supp', 'financement_mode',
           'date_offre_validee', 'date_compromis_prevue', 'date_compromis', 'date_limite_pret', 'date_accord_pret',
           'date_acte_prevue', 'date_acte', 'date_debut_travaux', 'date_fin_travaux_prevue', 'date_fin_travaux',
           'date_livraison_prevue', 'date_livraison', 'date_revente',
           'prix_affiche', 'prix_achat', 'budget_travaux', 'budget_decoration', 'honoraires_achat_factures',
           'honoraires_travaux_factures', 'retro_commission_travaux', 'commission_courtier', 'montant_pret',
           'prix_revente'])
     and n.value is distinct from o.value;
  if v_modifs is not null then
    perform private.ecrire_evenement(new.client_id, new.id, 'modification', v_modifs);
  end if;

  -- 5. Étape ou statut changé : le référent et la déco sont prévenus (notifier écarte l'auteur du changement).
  --    Une notification par enregistrement et par personne, même si l'étape et le statut changent ensemble : la
  --    clé reprend l'identifiant du dernier événement que cet enregistrement vient d'écrire (currval, propre à la
  --    session), unique pour chaque changement.
  if new.etape is distinct from old.etape or new.statut is distinct from old.statut then
    perform private.notifier(
      array[new.charge_id] || array(select m.user_id from public.operation_membres m
                                     where m.operation_id = new.id and m.role = 'deco'),
      'etape', new.client_id, new.id, null, null,
      pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
        'auteur', auth.uid(),
        'etape', case when new.etape is distinct from old.etape
                      then pg_catalog.jsonb_build_array(old.etape, new.etape) end,
        'statut', case when new.statut is distinct from old.statut
                       then pg_catalog.jsonb_build_array(old.statut, new.statut) end,
        'motif', case when new.statut is distinct from old.statut then new.motif_abandon end)),
      '/operations/' || new.id, 'aucun', 'etape:' || pg_catalog.currval('public.activites_id_seq'));
  end if;

  -- 6. Avancée : les tâches de toutes les étapes franchies, étapes sautées comprises ; rien en reculant
  if private.rang_etape(new.etape) > private.rang_etape(old.etape) then
    perform private.generer_taches(new.id, private.rang_etape(old.etape), private.rang_etape(new.etape));
  end if;
  return null;
end
$$;
comment on function private.operations_apres() is
  'Trigger c_operations_apres : référent intervenant charge, déco par défaut, événements, notification d''étape, tâches (création, abandon, échéances).';

-- Version de v2_fil_notifications, à l'identique, plus les tâches qui suivent la déco et le responsable travaux.
create or replace function private.membres_apres() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_client uuid;
  v_referent uuid;
begin
  select o.client_id, o.charge_id into v_client, v_referent
    from public.operations o where o.id = case when tg_op = 'DELETE' then old.operation_id else new.operation_id end;
  -- Les tâches de la déco et des travaux suivent la personne, pendant la reprise aussi. Quelqu'un arrive : elles
  -- l'attendaient, « à attribuer » ou chez le référent pour les travaux. Quelqu'un part : au responsable par défaut.
  if v_client is not null and tg_op = 'INSERT' and new.role in ('deco', 'travaux') then
    perform private.reattribuer_taches(new.operation_id, array[new.role], case when new.role = 'travaux' then v_referent end);
  elsif v_client is not null and tg_op = 'DELETE' and old.role in ('deco', 'travaux') then
    perform private.reattribuer_taches(old.operation_id, array[old.role], old.user_id);
  end if;

  if private.en_reprise() then
    return null;
  end if;
  if tg_op = 'INSERT' then
    -- Le référent est posé par c_operations_apres : son ajout automatique n'écrit rien
    if new.role = 'charge' then
      return null;
    end if;
    if v_client is not null then
      perform private.ecrire_evenement(v_client, new.operation_id, 'membre_ajoute',
        pg_catalog.jsonb_build_object('user_id', new.user_id, 'role', new.role));
      -- Quelqu'un rejoint l'opération (ou y est ajouté) : le référent est prévenu. Pas pour la déco ajoutée
      -- d'office à la création de l'opération (ajout fait par un trigger). Clé : l'événement membre_ajoute qui
      -- vient d'être écrit (currval, propre à la session).
      if pg_catalog.pg_trigger_depth() = 1 then
        perform private.notifier(array[v_referent], 'rejoint', v_client, new.operation_id, null, null,
          pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object('user_id', new.user_id, 'role', new.role,
                                                                     'auteur', auth.uid())),
          '/operations/' || new.operation_id, 'aucun', 'rejoint:' || pg_catalog.currval('public.activites_id_seq'));
      end if;
    end if;
  elsif v_client is not null then   -- opération disparue : rien à écrire
    perform private.ecrire_evenement(v_client, old.operation_id, 'membre_retire',
      pg_catalog.jsonb_build_object('user_id', old.user_id, 'role', old.role));
  end if;
  return null;
end
$$;
comment on function private.membres_apres() is
  'Trigger c_membres_apres : événements membre_ajoute et membre_retire (pas pour le référent posé par trigger), notification rejoint au référent, tâches de la déco et des travaux.';

-- Version de v2_operations, à l'identique, plus les tâches du client.
create or replace function private.clients_apres() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_nb int;
begin
  -- Les tâches du client le suivent, pendant la reprise aussi (notifier s'y tait)
  if tg_op = 'UPDATE' then
    -- Chargé changé : ses tâches ouvertes de chargé aussi (creer_client : elles attendaient leur chargé)
    if new.charge_id is distinct from old.charge_id then
      perform pg_catalog.set_config('capsul.taches', 'generation', true);
      update public.taches set assigne_id = case when private.compte_actif(new.charge_id) then new.charge_id end
       where client_id = new.id and operation_id is null and role_cible = 'charge' and statut = 'a_faire'
         and assigne_id is not distinct from old.charge_id;
      get diagnostics v_nb = row_count;
      perform pg_catalog.set_config('capsul.taches', '', true);
      if new.charge_id is not null and v_nb > 0 then
        perform private.notifier_taches(new.id, null, pg_catalog.array_fill(new.charge_id, array[v_nb]));
      end if;
    end if;
    -- Client passé OFF ou Terminé : ses tâches types n'ont plus d'objet ; de retour, elles se rouvrent
    if new.statut in ('off', 'termine') and old.statut not in ('off', 'termine') then
      perform pg_catalog.set_config('capsul.taches', 'abandon', true);
      update public.taches set statut = 'sans_objet', traitee_le = pg_catalog.now(), traitee_par = null
       where client_id = new.id and operation_id is null and modele_id is not null and statut = 'a_faire';
      perform pg_catalog.set_config('capsul.taches', '', true);
    elsif old.statut in ('off', 'termine') and new.statut not in ('off', 'termine') then
      update public.taches set statut = 'a_faire', traitee_le = null
       where client_id = new.id and operation_id is null and modele_id is not null and statut = 'sans_objet' and traitee_par is null;
    end if;
    -- Date de signature changée : les échéances automatiques suivent
    if new.date_signature_contrat is distinct from old.date_signature_contrat then
      perform pg_catalog.set_config('capsul.taches', 'recalcul', true);
      update public.taches set echeance = coalesce(new.date_signature_contrat, private.aujourdhui()) + echeance_jours
       where client_id = new.id and operation_id is null and statut = 'a_faire' and echeance_auto and echeance_ref = 'date_etape';
      perform pg_catalog.set_config('capsul.taches', '', true);
    end if;
  end if;

  if private.en_reprise() then
    return null;
  end if;
  if tg_op = 'INSERT' then
    perform private.ecrire_evenement(new.id, null, 'client_cree',
      pg_catalog.jsonb_build_object('statut', new.statut, 'charge', new.charge_id));
    perform private.generer_taches_client(new.id);
    return null;
  end if;
  if new.statut is distinct from old.statut then
    perform private.ecrire_evenement(new.id, null, 'statut_client',
      pg_catalog.jsonb_build_object('statut', pg_catalog.jsonb_build_array(old.statut, new.statut)));
  end if;
  if new.charge_id is distinct from old.charge_id then
    if old.charge_id is null and old.created_at = pg_catalog.now() then
      -- Chargé posé dans la transaction qui crée le client (creer_client pose le chargé en dernier) : il
      -- complète l'événement de création plutôt que d'en écrire un second
      update public.activites set donnees = donnees || pg_catalog.jsonb_build_object('charge', new.charge_id)
       where client_id = new.id and evenement = 'client_cree';
    else
      perform private.ecrire_evenement(new.id, null, 'client_charge',
        pg_catalog.jsonb_build_object('charge', pg_catalog.jsonb_build_array(old.charge_id, new.charge_id)));
    end if;
  end if;
  -- Prospect devenu client (Phase 2)
  if new.stade = 'client' and old.stade <> 'client' then
    perform private.generer_taches_client(new.id);
  end if;
  return null;
end
$$;
comment on function private.clients_apres() is
  'Trigger c_clients_apres : événements client_cree, statut_client et client_charge (hors reprise), tâches du client.';

-- 7. Dossiers déjà ouverts --------------------------------------------------------------------------------------

create or replace function public.modeles_etape(p_op uuid)
returns table (modele_id uuid, titre text, aide text, role_cible text, assigne_id uuid, echeance date)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  o public.operations;
begin
  select * into o from public.operations where id = p_op;
  if o.id is null or not private.peut_voir_client(o.client_id) then
    raise exception 'acces_refuse' using errcode = '42501';
  end if;
  return query
  select m.id, m.titre, m.aide, m.role_cible,
         coalesce(private.responsable_par_defaut(o.id, m.role_cible), case when m.role_cible = 'deco' then private.deco_a_ajouter(o.id) end),
         private.date_ref(o, m.echeance_ref, m.etape) + m.echeance_jours
    from private.modeles_applicables(o.id, private.rang_etape(o.etape) - 1, private.rang_etape(o.etape)) as m;
end
$$;
comment on function public.modeles_etape(uuid) is
  'Tâches que l''étape en cours d''une opération créerait : à montrer avant preparer_taches_etape.';

-- Rend le nombre de tâches qui restent à faire. Possible une fois par étape : tant que l'étape en cours n'a aucune
-- tâche issue d'un modèle.
create or replace function public.preparer_taches_etape(p_op uuid, p_faites uuid[]) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  o public.operations;
  v_assignes uuid[];
  v_nb integer;
begin
  if p_op is null or not private.peut_modifier_operation(p_op) then
    raise exception 'acces_refuse' using errcode = '42501';
  end if;
  select * into o from public.operations where id = p_op for update;   -- deux appuis à la fois : un seul prépare
  if not found then
    raise exception 'operation_introuvable';
  end if;
  if o.statut not in ('en_cours', 'standby') then
    raise exception 'operation_fermee';
  end if;
  if exists (select 1 from public.taches t where t.operation_id = o.id and t.modele_id is not null and t.etape = o.etape) then
    raise exception 'taches_deja_preparees';
  end if;
  if exists (select 1 from private.modeles_applicables(o.id, private.rang_etape(o.etape) - 1, private.rang_etape(o.etape)) as m
              where m.role_cible = 'deco' and m.id <> all (coalesce(p_faites, '{}'))) then
    insert into public.operation_membres (operation_id, user_id, role)
    select o.id, d.id, 'deco' from private.deco_a_ajouter(o.id) as d(id) where d.id is not null;
  end if;
  perform pg_catalog.set_config('capsul.taches', 'generation', true);
  with nouvelles as (
    insert into public.taches (client_id, operation_id, modele_id, etape, titre, description, role_cible, assigne_id,
                               echeance_ref, echeance_jours, echeance, echeance_auto, statut, ordre)
    select o.client_id, o.id, m.id, m.etape, m.titre, m.aide, m.role_cible,
           private.responsable_par_defaut(o.id, m.role_cible), m.echeance_ref, m.echeance_jours,
           case when x.repoussee then private.aujourdhui() + 7 else x.echeance end, not x.repoussee,
           case when x.faite then 'faite' else 'a_faire' end, m.ordre
      from private.modeles_applicables(o.id, private.rang_etape(o.etape) - 1, private.rang_etape(o.etape)) as m
     cross join lateral (select private.date_ref(o, m.echeance_ref, m.etape) + m.echeance_jours as echeance,
                                m.id = any (coalesce(p_faites, '{}')) as faite) as d
     cross join lateral (select d.echeance, d.faite,
                                not d.faite and coalesce(d.echeance < private.aujourdhui(), false) as repoussee) as x
    on conflict (operation_id, modele_id) where operation_id is not null and modele_id is not null do nothing
    returning assigne_id, statut)
  select pg_catalog.array_agg(n.assigne_id) filter (where n.statut = 'a_faire'),
         pg_catalog.count(*) filter (where n.statut = 'a_faire')
    into v_assignes, v_nb
    from nouvelles n;
  perform pg_catalog.set_config('capsul.taches', '', true);
  perform private.notifier_taches(o.client_id, o.id, v_assignes);
  return v_nb;
end
$$;
comment on function public.preparer_taches_etape(uuid, uuid[]) is
  'Dossier déjà ouvert : crée les tâches de l''étape en cours, celles de p_faites déjà faites ; une échéance passée devient dans 7 jours.';

-- 8. Vue des opérations ----------------------------------------------------------------------------------------

-- Version de v2_compromis_prevu, à l'identique, plus taches_a_preparer en fin de liste.
create or replace view public.operations_tableau with (security_invoker = true) as
select o.id, o.client_id, c.nom as client_nom, o.adresse, o.ville_id, coalesce(v.nom, o.ville_autre) as ville_nom,
       o.type_bien, o.nature, o.exploitations, o.projet_supp, o.etape, o.statut, o.motif_abandon, o.charge_id,
       o.date_offre_validee, o.date_compromis, o.date_limite_pret, o.date_accord_pret, o.date_acte_prevue, o.date_acte,
       o.date_fin_travaux_prevue, o.date_livraison_prevue, o.date_cloture, o.notion_id is not null as reprise_notion,
       t.prochaine_echeance, coalesce(t.ouvertes, 0) as taches_ouvertes, coalesce(t.en_retard, 0) as taches_en_retard,
       greatest(a.derniere, t.derniere_traitee) as derniere_activite,
       o.created_at, o.updated_at, o.date_compromis_prevue,
       o.statut in ('en_cours', 'standby') and not coalesce(t.etape_preparee, false)
         and exists (select 1 from public.modeles_taches m
                      where m.actif and m.etape = o.etape and o.nature = any (m.natures)) as taches_a_preparer
  from public.operations o
  join public.clients c on c.id = o.client_id
  left join public.villes v on v.id = o.ville_id
  left join lateral (
    select pg_catalog.min(x.echeance) filter (where x.statut = 'a_faire') as prochaine_echeance,
           pg_catalog.count(*) filter (where x.statut = 'a_faire') as ouvertes,
           pg_catalog.count(*) filter (where x.statut = 'a_faire' and x.echeance < private.aujourdhui()
                                         and o.statut <> 'standby') as en_retard,
           pg_catalog.max(x.traitee_le) as derniere_traitee,
           pg_catalog.bool_or(x.modele_id is not null and x.etape = o.etape) as etape_preparee
      from public.taches x
     where x.operation_id = o.id) as t on true
  left join lateral (
    select pg_catalog.max(y.created_at) as derniere
      from public.activites y
     where y.operation_id = o.id) as a on true;
comment on view public.operations_tableau is
  'Opérations avec le client, la ville, les tâches ouvertes et en retard (hors standby), la dernière activité et les étapes dont la liste reste à préparer (taches_a_preparer).';
revoke all on public.operations_tableau from public, anon, authenticated, service_role;
grant select on public.operations_tableau to authenticated, service_role;

-- 9. Droits (option 2, section 7) ------------------------------------------------------------------------------

create policy taches_lire on public.taches for select to authenticated
  using (private.peut_voir_client(client_id));
create policy taches_creer on public.taches for insert to authenticated with check (
  private.peut_voir_client(client_id) and modele_id is null and statut = 'a_faire'
  and (activite_source_id is null or exists (select 1 from public.activites a
        where a.id = activite_source_id and a.type = 'commentaire' and a.client_id = taches.client_id)));
create policy taches_modifier on public.taches for update to authenticated
  using ((select private.est_membre_actif())
         and (assigne_id = (select auth.uid()) or created_by = (select auth.uid()) or private.peut_modifier_client(client_id)))
  with check (private.peut_voir_client(client_id));
create policy taches_supprimer on public.taches for delete to authenticated
  using ((select private.est_membre_actif()) and modele_id is null
         and (created_by = (select auth.uid()) or (select private.is_admin())));
-- Colonnes : client, opération, modèle, étape, rôle, référence d'échéance et commentaire source ne changent plus ;
-- qui a traité la tâche, et quand, sont posés par la base.
revoke insert, update on public.taches from authenticated;
grant insert (client_id, operation_id, titre, description, assigne_id, echeance, activite_source_id) on public.taches to authenticated;
grant update (titre, description, assigne_id, echeance, statut) on public.taches to authenticated;

create policy modeles_taches_lire on public.modeles_taches for select to authenticated
  using ((select private.est_membre_actif()));
create policy modeles_taches_creer on public.modeles_taches for insert to authenticated
  with check ((select private.is_admin()));
create policy modeles_taches_modifier on public.modeles_taches for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
-- Aucune policy de suppression : un modèle se désactive.

-- 10. Temps réel -----------------------------------------------------------------------------------------------

do $$
begin
  if not exists (select 1 from pg_catalog.pg_publication where pubname = 'supabase_realtime') then
    raise exception 'v2_taches annulée : la publication supabase_realtime n''existe pas. Rien n''a été changé.';
  end if;
  if not exists (select 1 from pg_catalog.pg_publication_tables
                  where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'taches') then
    alter publication supabase_realtime add table public.taches;
  end if;
end $$;

-- 11. Droits d'exécution ----------------------------------------------------------------------------------------

revoke execute on function private.date_etape(public.operations, text), private.date_ref(public.operations, text, text),
  private.responsable_par_defaut(uuid, text), private.modeles_applicables(uuid, int, int), private.deco_a_ajouter(uuid),
  private.taches_avant(),
  private.taches_apres(), private.notifier_taches(uuid, uuid, uuid[]), private.generer_taches(uuid, int, int),
  private.generer_taches_client(uuid), private.recalculer_echeances(public.operations, public.operations),
  private.reattribuer_taches(uuid, text[], uuid), private.operations_apres(), private.membres_apres(), private.clients_apres()
  from public, anon, authenticated;
revoke execute on function public.modeles_etape(uuid), public.preparer_taches_etape(uuid, uuid[]) from public, anon;
grant execute on function public.modeles_etape(uuid), public.preparer_taches_etape(uuid, uuid[]) to authenticated, service_role;

-- 12. Contrôle final --------------------------------------------------------------------------------------------

do $$
declare
  v_manquants text;
begin
  select pg_catalog.string_agg(x.objet, ', ' order by x.objet)
    into v_manquants
    from (
      select pg_catalog.format('policy %s', p) as objet
        from pg_catalog.unnest(array['taches_lire', 'taches_creer', 'taches_modifier', 'taches_supprimer',
                                     'modeles_taches_lire', 'modeles_taches_creer', 'modeles_taches_modifier']) as p
       where not exists (select 1 from pg_catalog.pg_policies where schemaname = 'public' and policyname = p)
      union all
      select pg_catalog.format('trigger %s', t)
        from pg_catalog.unnest(array['taches.a_client', 'taches.b_audit', 'taches.b_taches_avant', 'taches.c_taches_apres',
                                     'modeles_taches.b_audit']) as t
       where not exists (select 1 from pg_catalog.pg_trigger g
                          where g.tgrelid = pg_catalog.to_regclass('public.' || pg_catalog.split_part(t, '.', 1))
                            and g.tgname = pg_catalog.split_part(t, '.', 2) and not g.tgisinternal)
      union all
      select 'les 46 modèles de tâches'
       where (select pg_catalog.count(*) from public.modeles_taches where id::text like '7ac4e000-0000-4000-8000-0000000000%') <> 46
      union all
      select 'taches dans la publication supabase_realtime'
       where not exists (select 1 from pg_catalog.pg_publication_tables
                          where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'taches')
      union all
      select 'modification d''une colonne réservée de taches par authenticated'
       where pg_catalog.has_table_privilege('authenticated', 'public.taches', 'update')
          or pg_catalog.has_column_privilege('authenticated', 'public.taches', 'modele_id', 'update')
          or pg_catalog.has_column_privilege('authenticated', 'public.taches', 'client_id', 'update')
          or pg_catalog.has_column_privilege('authenticated', 'public.taches', 'modele_id', 'insert')
          or not pg_catalog.has_column_privilege('authenticated', 'public.taches', 'statut', 'update')
      union all
      select 'lecture de operations_tableau par anon, ou vue sans security_invoker'
       where pg_catalog.has_table_privilege('anon', 'public.operations_tableau', 'select')
          or not exists (select 1 from pg_catalog.pg_class c
                          where c.oid = 'public.operations_tableau'::pg_catalog.regclass
                            and 'security_invoker=true' = any (coalesce(c.reloptions, '{}')))
      union all
      select pg_catalog.format('exécution de %s par anon', f)
        from pg_catalog.unnest(array['public.modeles_etape(uuid)', 'public.preparer_taches_etape(uuid, uuid[])']) as f
       where pg_catalog.has_function_privilege('anon', f, 'execute')
      union all
      select 'exécution de private.generer_taches par authenticated'
       where pg_catalog.has_function_privilege('authenticated', 'private.generer_taches(uuid, int, int)', 'execute')
    ) as x;
  if v_manquants is not null then
    raise exception 'v2_taches annulée : contrôle final en échec (%). Rien n''a été changé.', v_manquants;
  end if;
end $$;
