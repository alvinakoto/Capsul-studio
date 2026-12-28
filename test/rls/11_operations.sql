-- 11. Opérations (migration v2_operations, sprint 2) : droits de l'option 2 (lecture commune, modification par
-- les intervenants), « Rejoindre », règles des opérations (étape et statut, clôture, motif, client, référent),
-- colonnes figées, effets (référent intervenant, déco par défaut), événements du fil, fiches rattachées en
-- consultation, vues clients_liste et operations_tableau, fusion de clients.
-- Sources : spécification 2.3, 2.6, 2.7, section 3 (étapes et statut) et section 7 (option 2, tests).
-- Jeu de test : operation_eloise (client_eloise, référente eloise, enzo en déco), client_quentin (chargé
-- quentin), client_sans (sans chargé), client_ancien (chargé inactif) ; enzo est le seul compte de fonction deco.
begin;
set local client_min_messages = warning;
select plan(74);

-- 1. Lecture commune ------------------------------------------------------------------------------------------
select tests.se_connecter('quentin');
select is(tests.compter($$select 1 from public.operations where id = tests.id('operation_eloise')$$), '1',
  'Quentin, sans lien avec le client, lit l''opération d''Eloïse');
select is(tests.compter($$select 1 from public.operation_membres where operation_id = tests.id('operation_eloise')$$), '2',
  'Quentin lit ses 2 intervenants');
select ok(tests.compter($$select 1 from public.activites where operation_id = tests.id('operation_eloise')$$)::int >= 1,
  'Quentin lit le fil de l''opération (événement de création)');
select tests.se_connecter('attente');
select matches(tests.compter($$select 1 from public.operations$$), '^(0$|erreur 42501)', 'Un compte inactif ne lit aucune opération');
select matches(tests.compter($$select 1 from public.activites$$), '^(0$|erreur 42501)', 'Un compte inactif ne lit aucun événement');

-- 2. Modification par les intervenants ------------------------------------------------------------------------
select tests.se_connecter('quentin');
select is(tests.executer($$update public.operations set adresse = '5 rue Changée' where id = tests.id('operation_eloise')$$), '0',
  'Quentin, non intervenant, ne modifie pas l''opération d''Eloïse');
select matches(tests.executer($$insert into public.operations (client_id, adresse, charge_id) values (tests.id('client_eloise'), '7 rue Essai', tests.uid('eloise'))$$),
  '^erreur 42501', 'Quentin ne crée pas d''opération pour le client d''Eloïse');
select matches(tests.executer($$insert into public.operation_membres (operation_id, user_id, role) values (tests.id('operation_eloise'), tests.uid('lucas'), 'suivi')$$),
  '^erreur 42501', 'Quentin, non intervenant, n''ajoute pas Lucas');
select is(tests.executer($$insert into public.operations (client_id, adresse, charge_id, nature) values (tests.id('client_sans'), '8 rue Libre', auth.uid(), 'locatif')$$), '1',
  'Quentin crée une opération pour un client sans chargé');
select tests.se_connecter('enzo');
select is(tests.executer($$update public.operations set date_compromis = '2026-11-21' where id = tests.id('operation_eloise')$$), '1',
  'Enzo, déco intervenant, modifie l''opération (option 2)');
select tests.se_connecter('alvin');
select is(tests.executer($$update public.operations set budget_travaux = 15000 where id = tests.id('operation_eloise')$$), '1',
  'Un admin modifie l''opération');
select matches(tests.executer($$insert into public.operation_membres (operation_id, user_id, role) values (tests.id('operation_eloise'), tests.uid('lucas'), 'charge')$$),
  '^erreur 42501', 'Personne, admin compris, n''ajoute un intervenant « charge » à la main');

-- 3. Rejoindre ------------------------------------------------------------------------------------------------
select tests.se_connecter('quentin');
select is(tests.executer($$insert into public.operation_membres (operation_id, user_id, role) values (tests.id('operation_eloise'), auth.uid(), 'suivi')$$), '1',
  'Quentin rejoint l''opération comme intervenant suivi');
select is(tests.executer($$update public.operations set adresse = '5 rue de la Recette, bât. B' where id = tests.id('operation_eloise')$$), '1',
  'Intervenant, Quentin modifie l''opération');
select matches(tests.executer($$update public.operations set charge_id = auth.uid() where id = tests.id('operation_eloise')$$),
  '^erreur P0001 reattribution_reservee', 'Intervenant, Quentin ne se fait pas référent à la place d''Eloïse');
select is(tests.executer($$delete from public.operation_membres where operation_id = tests.id('operation_eloise') and user_id = tests.uid('eloise')$$), '0',
  'L''intervenant « charge » (la référente) ne se retire pas');
select is(tests.executer($$delete from public.operation_membres where operation_id = tests.id('operation_eloise') and user_id = auth.uid()$$), '1',
  'Quentin quitte l''opération');
select tests.revenir();
select is(tests.valeur($$select string_agg(evenement || ':' || (donnees->>'role'), ',' order by id) from public.activites
                         where operation_id = tests.id('operation_eloise') and evenement in ('membre_ajoute', 'membre_retire')
                           and auteur_id = tests.uid('quentin')$$), 'membre_ajoute:suivi,membre_retire:suivi',
  'Fil : Quentin a rejoint puis quitté (membre_ajoute, membre_retire)');

-- 4. Règles des opérations ------------------------------------------------------------------------------------
select tests.se_connecter('eloise');
select is(tests.executer($$update public.operations set etape = 'terminee' where id = tests.id('operation_eloise')$$), '1',
  'Eloïse passe son opération en Terminée');
select tests.revenir();
select is(tests.valeur($$select statut || ' ' || (date_cloture = private.aujourdhui())::text from public.operations where id = tests.id('operation_eloise')$$),
  'terminee true', 'Terminée : statut terminée et date de clôture du jour, posés par la base');
select tests.se_connecter('eloise');
select is(tests.executer($$update public.operations set etape = 'travaux' where id = tests.id('operation_eloise')$$), '1',
  'Eloïse revient à Travaux');
select tests.revenir();
select is(tests.valeur($$select statut || ' ' || coalesce(date_cloture::text, 'vide') from public.operations where id = tests.id('operation_eloise')$$),
  'en_cours vide', 'Sortir de Terminée remet en cours et vide la date de clôture');
select tests.se_connecter('eloise');
select matches(tests.executer($$update public.operations set statut = 'abandonnee', motif_abandon = 'archive_notion' where id = tests.id('operation_eloise')$$),
  '^erreur P0001 motif_reserve_reprise', 'Le motif « archivé dans Notion » est réservé à la reprise');
select matches(tests.executer($$update public.operations set statut = 'abandonnee' where id = tests.id('operation_eloise')$$),
  '^erreur 23514', 'Abandonner demande un motif');
select is(tests.executer($$update public.operations set statut = 'abandonnee', motif_abandon = 'doublon', date_cloture = '2001-01-01' where id = tests.id('operation_eloise')$$), '1',
  'Eloïse abandonne l''opération (motif doublon)');
select tests.revenir();
select is(tests.valeur($$select (date_cloture = private.aujourdhui())::text from public.operations where id = tests.id('operation_eloise')$$), 'true',
  'Abandon : date de clôture posée par la base, pas celle envoyée');
select tests.se_connecter('eloise');
select is(tests.executer($$update public.operations set statut = 'en_cours' where id = tests.id('operation_eloise')$$), '1',
  'Eloïse reprend l''opération');
select tests.revenir();
select is(tests.valeur($$select coalesce(motif_abandon, 'vide') || ' ' || coalesce(date_cloture::text, 'vide') from public.operations where id = tests.id('operation_eloise')$$),
  'vide vide', 'Reprise : motif et date de clôture vidés');
select tests.se_connecter('eloise');
select matches(tests.executer($$update public.operations set client_id = tests.id('client_quentin') where id = tests.id('operation_eloise')$$),
  '^erreur P0001 changement_client_reserve', 'Un non-admin ne rattache pas une opération à un autre client');
select matches(tests.executer($$update public.operations set charge_id = tests.uid('ancien') where id = tests.id('operation_eloise')$$),
  '^erreur P0001 compte_inactif', 'Un compte inactif ne devient pas référent');
select matches(tests.executer($$update public.operations set charge_id = null where id = tests.id('operation_eloise')$$),
  '^erreur 23514', 'Une opération en cours sans référent est refusée');
select is(tests.executer($$update public.operations set notion_id = 'forge', import_notion = '{"x":1}', charge_historique = 'Forgé',
                           created_by = tests.uid('alvin'), created_at = '2001-01-01' where id = tests.id('operation_eloise')$$), '1',
  'Eloïse envoie des colonnes de reprise et d''audit forgées');
select tests.revenir();
select is(tests.valeur($$select (notion_id is null and import_notion is null and charge_historique is null
                                 and created_at > '2026-01-01')::text from public.operations where id = tests.id('operation_eloise')$$), 'true',
  'Colonnes de reprise et d''audit inchangées (figées par la base)');

-- 5. Référent : passer la main, tâches « chargé » qui suivent -------------------------------------------------
insert into public.taches (client_id, operation_id, titre, role_cible, assigne_id)
values (tests.id('client_eloise'), tests.id('operation_eloise'), 'Tâche chargé d''essai', 'charge', tests.uid('eloise'));
select tests.se_connecter('eloise');
select is(tests.executer($$update public.operations set charge_id = tests.uid('quentin') where id = tests.id('operation_eloise')$$), '1',
  'Eloïse passe la main à Quentin');
select tests.revenir();
select is(tests.valeur($$select string_agg(user_id::text || ':' || role, ',' order by role, user_id) from public.operation_membres
                         where operation_id = tests.id('operation_eloise') and user_id in (tests.uid('eloise'), tests.uid('quentin'))$$),
  tests.uid('quentin') || ':charge,' || tests.uid('eloise') || ':suivi',
  'Quentin devient intervenant « charge », Eloïse passe « suivi »');
select is(tests.valeur($$select assigne_id::text from public.taches where titre = 'Tâche chargé d''essai'$$), tests.uid('quentin')::text,
  'La tâche « chargé » ouverte d''Eloïse passe à Quentin');
select is(tests.valeur($$select donnees::text from public.activites where operation_id = tests.id('operation_eloise') and evenement = 'charge'
                         order by id desc limit 1$$),
  pg_catalog.jsonb_build_object('charge', pg_catalog.jsonb_build_array(tests.uid('eloise'), tests.uid('quentin')))::text,
  'Fil : changement de référent avec l''avant et l''après');

-- 6. Événements : auteur, avant et après ----------------------------------------------------------------------
select tests.se_connecter('quentin');
select is(tests.executer($$update public.operations set date_acte_prevue = '2027-01-15', prix_achat = 141000, adresse = '5 rue de la Recette'
                           where id = tests.id('operation_eloise')$$), '1',
  'Quentin, référent, change une date, un montant et l''adresse');
select tests.revenir();
select is(tests.valeur($$select (select string_agg(k, ',' order by k) from jsonb_object_keys(donnees) as k) || ' ' || auteur_id::text
                         from public.activites where operation_id = tests.id('operation_eloise') and evenement = 'modification'
                         order by id desc limit 1$$),
  'adresse,date_acte_prevue,prix_achat ' || tests.uid('quentin'),
  'Une seule ligne « modification » pour les trois champs, avec son auteur');
select is(tests.valeur($$select donnees->'prix_achat'->>1 from public.activites where operation_id = tests.id('operation_eloise')
                         and evenement = 'modification' order by id desc limit 1$$), '141000.00',
  'La ligne garde la nouvelle valeur, au format de la colonne (et l''ancienne en premier)');
select is(tests.valeur($$select string_agg(donnees->'etape'->>0 || '>' || (donnees->'etape'->>1), ',' order by id) from public.activites
                         where operation_id = tests.id('operation_eloise') and evenement = 'etape'$$),
  'compromis>terminee,terminee>travaux', 'Fil : étapes avec l''avant et l''après, dans l''ordre');
select is(tests.valeur($$select string_agg(donnees->'statut'->>1 || ':' || coalesce(donnees->>'motif', '-'), ',' order by id) from public.activites
                         where operation_id = tests.id('operation_eloise') and evenement = 'statut'$$),
  'terminee:-,en_cours:-,abandonnee:doublon,en_cours:-', 'Fil : statuts, avec le motif de l''abandon');
select is(tests.compter($$select 1 from public.activites where operation_id = tests.id('operation_eloise') and evenement = 'membre_ajoute'
                          and donnees->>'role' = 'charge'$$), '0',
  'Le référent posé par trigger n''écrit pas d''événement membre_ajoute');

-- 7. Création : référent intervenant, déco par défaut, événement --------------------------------------------
select is(tests.valeur($$select string_agg(m.role, ',' order by m.role) from public.operation_membres m
                         join public.operations o on o.id = m.operation_id where o.adresse = '8 rue Libre'$$), 'charge,deco',
  'Opération locative créée par Quentin : Quentin référent et Enzo, seule déco, intervenant');
select is(tests.valeur($$select auteur_id::text || ' ' || (donnees->>'etape') from public.activites a join public.operations o on o.id = a.operation_id
                         where o.adresse = '8 rue Libre' and a.evenement = 'operation_creee'$$), tests.uid('quentin') || ' sous_offre',
  'Fil : création de l''opération par Quentin, à Sous offre');
select tests.se_connecter('quentin');
select is(tests.executer($$insert into public.operations (client_id, adresse, charge_id, nature) values (tests.id('client_quentin'), '9 rue Revente', auth.uid(), 'marchand')$$), '1',
  'Quentin crée un achat-revente');
select tests.revenir();
select is(tests.valeur($$select string_agg(m.role, ',') from public.operation_membres m join public.operations o on o.id = m.operation_id
                         where o.adresse = '9 rue Revente'$$), 'charge',
  'Achat-revente : pas de déco ajoutée d''office');
set local capsul.reprise = 'on';
insert into public.operations (client_id, adresse, charge_id, etape, statut, motif_abandon, notion_id)
values (tests.id('client_sans'), '10 rue Reprise', tests.uid('eloise'), 'compromis', 'abandonnee', 'archive_notion', 'notion-op-essai');
set local capsul.reprise = 'off';
select is(tests.valeur($$select (select string_agg(m.role, ',') from public.operation_membres m where m.operation_id = o.id) || ' '
                                || (select count(*) from public.activites a where a.operation_id = o.id)::text || ' ' || o.motif_abandon
                         from public.operations o where o.notion_id = 'notion-op-essai'$$), 'charge 0 archive_notion',
  'Reprise : référent intervenant, ni déco ni événement, motif archive_notion accepté');

-- 8. Partenaires d'opération ----------------------------------------------------------------------------------
select tests.se_connecter('eloise');
select matches(tests.executer($$insert into public.operation_partenaires (operation_id, partenaire_id, role) values (tests.id('operation_eloise'), tests.id('vanetys'), 'courtier')$$),
  '^1$', 'Eloïse, intervenante (suivi), ajoute VANETYS comme courtier');
select tests.se_connecter('lucas');
select is(tests.compter($$select 1 from public.operation_partenaires where operation_id = tests.id('operation_eloise')$$), '1',
  'Lucas lit les partenaires de l''opération');
select tests.revenir();
select is(tests.valeur($$select (donnees->>'role') || ' ' || auteur_id::text from public.activites where evenement = 'partenaire_ajoute'$$),
  'courtier ' || tests.uid('eloise'), 'Fil : partenaire ajouté, avec son auteur');

-- 9. Fiches rattachées : consultation seulement --------------------------------------------------------------
select tests.se_connecter('quentin');
select is(tests.executer($$update public.projects set client_id = tests.id('client_quentin') where id = tests.id('fiche_quentin')$$), '1',
  'Quentin rattache sa fiche à son client');
select is(tests.executer($$update public.projects set client_id = tests.id('client_quentin') where id = tests.id('fiche_quentin')$$), '1',
  'Quentin réécrit le même client');
select tests.revenir();
select is(tests.compter($$select 1 from public.activites where evenement = 'fiche_liee' and donnees->>'fiche_id' = tests.id('fiche_quentin')::text$$), '1',
  'Fil : un seul événement fiche_liee (réécrire le même client ne rattache rien)');
select tests.se_connecter('eloise');
select is(tests.compter($$select 1 from public.projects where id = tests.id('fiche_quentin')$$), '1',
  'Eloïse lit la fiche rattachée de Quentin');
select is(tests.compter($$select 1 from public.project_images where project_id = tests.id('fiche_quentin')$$), '1',
  'Eloïse lit ses photos');
select is(tests.executer($$update public.projects set prix_achat = 1 where id = tests.id('fiche_quentin')$$), '0',
  'Eloïse ne modifie pas la fiche rattachée de Quentin');
select matches(tests.executer($$insert into public.project_images (project_id, storage_path, public_url, nom_fichier, ordre, type)
                                values (tests.id('fiche_quentin'), tests.id('fiche_quentin') || '/x.jpg', 'http://x/x.jpg', 'x.jpg', 9, 'secondary')$$),
  '^erreur 42501', 'Eloïse n''ajoute pas de photo à la fiche rattachée de Quentin');
select tests.se_connecter('quentin');
select is(tests.compter($$select 1 from public.projects where id = tests.id('fiche_eloise')$$), '0',
  'Une fiche non rattachée reste privée à son auteur');

-- 10. Vues ----------------------------------------------------------------------------------------------------
select tests.se_connecter('lucas');
select is(tests.valeur($$select string_agg(nom || ':' || statut_affiche || ':' || a_attribuer::text, ',' order by nom) from public.clients_liste$$),
  'Bernard Ancien:libre:true,Kévin de Testeville:sous_offre:false,Martin Exemple:sous_projet:false,Mathilde et Paul:sous_offre:true',
  'clients_liste : statut affiché déduit des opérations, clients à attribuer (sans chargé ou chargé inactif)');
select is(tests.valeur($$select client_nom || ' ' || ville_nom || ' ' || (derniere_activite is not null)::text || ' '
                                || (taches_ouvertes > 0 and taches_ouvertes = (select count(*) from public.taches t
                                     where t.operation_id = o.id and t.statut = 'a_faire'))::text
                         from public.operations_tableau o where id = tests.id('operation_eloise')$$),
  'Martin Exemple Reims true true', 'operations_tableau : client, ville et dernière activité ; tâches ouvertes comptées sous la RLS du lecteur');
select tests.anonyme();
select matches(tests.compter($$select 1 from public.clients_liste$$), '^erreur 42501', 'anon ne lit pas clients_liste');
select tests.se_connecter('attente');
select matches(tests.compter($$select 1 from public.operations_tableau$$), '^(0$|erreur 42501)', 'Un compte inactif ne lit rien dans operations_tableau');

-- 11. Fusion de deux clients ----------------------------------------------------------------------------------
select tests.revenir();
insert into public.contacts (id, client_id, prenom, nom, email, telephone)
values ('6f000000-0000-4000-8000-000000000001', tests.id('client_sans'), null, 'Doublon', 'kevin.testeville@example.com', '+33622000000');
-- Pages Notion de la reprise : le client source et sa personne en double
insert into reprise.notion_brut (base, page_id, titre, proprietes, cree_le, modifie_le, empreinte) values
  ('clients_recherche', '6f000000-0000-4000-8000-0000000000a1', 'Mathilde et Paul', '{}', now(), now(), repeat('a', 64)),
  ('clients_capsul', '6f000000-0000-4000-8000-0000000000a2', 'Kévin de Testeville', '{}', now(), now(), repeat('b', 64));
insert into reprise.correspondances (base, page_id, rang, table_cible, cible_id, empreinte) values
  ('clients_recherche', '6f000000-0000-4000-8000-0000000000a1', 0, 'clients', tests.id('client_sans')::text, repeat('c', 64)),
  ('clients_recherche', '6f000000-0000-4000-8000-0000000000a1', 1, 'contacts', '6f000000-0000-4000-8000-000000000001', repeat('d', 64)),
  ('clients_capsul', '6f000000-0000-4000-8000-0000000000a2', 0, 'clients', tests.id('client_quentin')::text, repeat('e', 64));
select tests.se_connecter('quentin');
select matches(tests.executer($$select public.fusionner_clients(tests.id('client_sans'), tests.id('client_quentin'))$$),
  '^erreur 42501', 'Un non-admin ne fusionne pas deux clients');
select tests.se_connecter('alvin');
select matches(tests.executer($$select public.fusionner_clients(tests.id('client_quentin'), tests.id('client_quentin'))$$),
  '^erreur P0001 fusion_invalide', 'Fusionner un client avec lui-même est refusé');
select is(tests.executer($$select public.fusionner_clients(tests.id('client_sans'), tests.id('client_quentin'))$$), '1',
  'Un admin fusionne « Mathilde et Paul » dans « Kévin de Testeville »');
select tests.revenir();
select is(tests.compter($$select 1 from public.clients where id = tests.id('client_sans')$$), '0', 'Le client source a disparu');
select is(tests.valeur($$select count(*)::text || ' ' || count(*) filter (where est_principal)::text from public.contacts
                         where client_id = tests.id('client_quentin')$$), '2 1',
  'Personnes réunies, une seule principale ; le doublon par mail est fusionné');
select is(tests.valeur($$select coalesce(nom, '?') || ' ' || coalesce(telephone, '?') from public.contacts where email = 'kevin.testeville@example.com'$$),
  'de Testeville +33611000004', 'Le doublon par mail ne remplace aucun champ déjà rempli');
select is(tests.valeur($$select string_agg(v.nom, ',' order by v.nom) from public.client_villes cv join public.villes v on v.id = cv.ville_id
                         where cv.client_id = tests.id('client_quentin')$$), 'Reims,Troyes', 'Villes recherchées réunies');
select is(tests.compter($$select 1 from public.operations where client_id = tests.id('client_quentin')$$), '3',
  'Les opérations de la source passent sur la cible (reprise comprise)');
select is(tests.valeur($$select donnees->'fusion'->>'source_nom' from public.activites where client_id = tests.id('client_quentin')
                         and evenement = 'modification' and operation_id is null$$), 'Mathilde et Paul',
  'Fil : la fusion est tracée sur la cible');
select is(tests.valeur($$select string_agg(base || ':' || table_cible || ':' || (cible_id = tests.id('client_quentin')::text)::text, ',' order by base, rang)
                         from reprise.correspondances where table_cible = 'clients'$$),
  'clients_capsul:clients:true,clients_recherche:clients:true',
  'Reprise : les deux pages Notion désignent désormais le client gardé');
select is(tests.valeur($$select (cible_id = (select id::text from public.contacts where email = 'kevin.testeville@example.com'))::text
                         from reprise.correspondances where table_cible = 'contacts'$$), 'true',
  'Reprise : la page de la personne en double désigne la personne gardée');

select * from finish();
rollback;
