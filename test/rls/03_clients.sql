-- 03. Clients, personnes et villes recherchées, droits de l'option 2 (décision du 3 décembre) :
-- lecture par toute l'équipe active ; modification par le chargé du client, les intervenants de l'une de ses
-- opérations et les admins, ou par tout membre actif tant que le client n'a pas de chargé actif ; aucune
-- suppression de client, admins compris. Changement de chargé : par la personne en place ou par un admin
-- (point 2), jamais vers un compte inactif. Colonnes d'audit, dates des personnes et colonnes de la reprise
-- posées par la base. Une personne ou une ville recherchée ne passe pas vers un client qu'on ne peut pas modifier.
-- Sources : spécification 2.2, 2.6 (b_audit, b_clients_avant, b_figer_reprise ; b_dates sur contacts), section 7
-- (option 2, points 2 et 7, tests), section 11 (recette S1).
-- Jeu de test : client_eloise (chargée eloise ; enzo, déco de son opération, en est intervenant), client_sans
-- (sans chargé, repris de Notion), client_ancien (chargé inactif), client_quentin (chargé quentin).
begin;
set local client_min_messages = warning;
select plan(94);

-- 1. Lecture commune : chaque membre actif lit tous les clients (4), personnes (5) et villes recherchées (4)
select tests.se_connecter('alvin');
select is(tests.compter($$select 1 from public.clients$$), '4', 'Alvin (admin) lit les 4 clients');
select is(tests.compter($$select 1 from public.contacts$$), '5', 'Alvin (admin) lit les 5 personnes');
select is(tests.compter($$select 1 from public.client_villes$$), '4', 'Alvin (admin) lit les 4 villes recherchées');
select tests.se_connecter('lucas');
select is(tests.compter($$select 1 from public.clients$$), '4', 'Lucas (admin) lit les 4 clients');
select is(tests.compter($$select 1 from public.contacts$$), '5', 'Lucas (admin) lit les 5 personnes');
select is(tests.compter($$select 1 from public.client_villes$$), '4', 'Lucas (admin) lit les 4 villes recherchées');
select tests.se_connecter('quentin');
select is(tests.compter($$select 1 from public.clients$$), '4', 'Quentin lit les 4 clients, pas seulement le sien');
select is(tests.compter($$select 1 from public.contacts$$), '5', 'Quentin lit les 5 personnes');
select is(tests.compter($$select 1 from public.client_villes$$), '4', 'Quentin lit les 4 villes recherchées');
select tests.se_connecter('eloise');
select is(tests.compter($$select 1 from public.clients$$), '4', 'Eloïse lit les 4 clients');
select is(tests.compter($$select 1 from public.contacts$$), '5', 'Eloïse lit les 5 personnes');
select is(tests.compter($$select 1 from public.client_villes$$), '4', 'Eloïse lit les 4 villes recherchées');
select tests.se_connecter('enzo');
select is(tests.compter($$select 1 from public.clients$$), '4', 'Enzo (déco) lit les 4 clients');
select is(tests.compter($$select 1 from public.contacts$$), '5', 'Enzo (déco) lit les 5 personnes');
select is(tests.compter($$select 1 from public.client_villes$$), '4', 'Enzo (déco) lit les 4 villes recherchées');
select tests.anonyme();
select matches(tests.compter($$select 1 from public.clients$$), '^(0$|erreur 42501)', 'anon ne lit aucun client');
select matches(tests.compter($$select 1 from public.contacts$$), '^(0$|erreur 42501)', 'anon ne lit aucune personne');
select matches(tests.compter($$select 1 from public.client_villes$$), '^(0$|erreur 42501)', 'anon ne lit aucune ville recherchée');

-- 2. Modification d'un client
select tests.se_connecter('eloise');
select is(tests.executer($$update public.clients set notes = 'par Eloïse' where id = tests.id('client_eloise')$$), '1',
  'Eloïse modifie le client dont elle est chargée');
select tests.se_connecter('enzo');
select is(tests.executer($$update public.clients set notes = 'par Enzo' where id = tests.id('client_eloise')$$), '1',
  'Enzo, intervenant d''une opération de client_eloise, modifie ce client');
select tests.se_connecter('quentin');
select is(tests.executer($$update public.clients set notes = 'par Quentin' where id = tests.id('client_eloise')$$), '0',
  'Quentin, ni chargé ni intervenant, ne modifie pas client_eloise');
select tests.revenir();
select is(tests.valeur($$select notes from public.clients where id = tests.id('client_eloise')$$), 'par Enzo',
  'client_eloise garde la dernière modification autorisée');
select tests.se_connecter('quentin');
select is(tests.executer($$update public.clients set notes = 'par Quentin' where id = tests.id('client_sans')$$), '1',
  'Quentin modifie un client sans chargé');
select tests.se_connecter('enzo');
select is(tests.executer($$update public.clients set notes = 'par Enzo' where id = tests.id('client_sans')$$), '1',
  'Enzo modifie un client sans chargé');
select is(tests.executer($$update public.clients set notes = 'par Enzo' where id = tests.id('client_quentin')$$), '0',
  'Enzo, intervenant chez client_eloise seulement, ne modifie pas le client de Quentin');
select tests.se_connecter('eloise');
select is(tests.executer($$update public.clients set notes = 'par Eloïse' where id = tests.id('client_ancien')$$), '1',
  'Eloïse modifie un client dont le chargé a quitté l''équipe (compte inactif)');
select is(tests.executer($$update public.clients set notes = 'par Eloïse' where id = tests.id('client_quentin')$$), '0',
  'Eloïse ne modifie pas le client de Quentin');
select tests.se_connecter('quentin');
select is(tests.executer($$update public.clients set notes = 'par Quentin' where id = tests.id('client_quentin')$$), '1',
  'Quentin modifie le client dont il est chargé');
select tests.se_connecter('alvin');
select is(tests.executer($$update public.clients set notes = 'par Alvin' where id = tests.id('client_quentin')$$), '1',
  'Alvin (admin) modifie le client de Quentin');
select tests.se_connecter('lucas');
select is(tests.executer($$update public.clients set notes = 'par Lucas' where id = tests.id('client_eloise')$$), '1',
  'Lucas (admin) modifie le client d''Eloïse');

-- 3. Personne ne supprime un client, admins compris (point 7)
select tests.se_connecter('alvin');
select matches(tests.executer($$delete from public.clients where id = tests.id('client_sans')$$), '^(0$|erreur 42501)',
  'Alvin (admin) ne supprime pas un client');
select tests.se_connecter('quentin');
select matches(tests.executer($$delete from public.clients where id = tests.id('client_quentin')$$), '^(0$|erreur 42501)',
  'Quentin ne supprime pas le client dont il est chargé');
select tests.se_connecter('eloise');
select matches(tests.executer($$delete from public.clients where id = tests.id('client_eloise')$$), '^(0$|erreur 42501)',
  'Eloïse ne supprime pas le client dont elle est chargée');
select tests.revenir();
select is(tests.compter($$select 1 from public.clients$$), '4', 'Les 4 clients existent toujours');

-- 4. Personnes : ajout, modification et suppression par qui peut modifier le client
select tests.se_connecter('enzo');
select is(tests.executer($$insert into public.contacts (client_id, prenom, nom, telephone)
                           values (tests.id('client_eloise'), 'Nina', 'Exemple', '+33611000010')$$), '1',
  'Enzo (intervenant) ajoute une personne à client_eloise');
select is(tests.executer($$update public.contacts set nom = 'Exemple-Durand' where id = tests.id('contact_eloise')$$), '1',
  'Enzo (intervenant) modifie une personne de client_eloise');
select is(tests.executer($$delete from public.contacts where id = tests.id('contact_eloise_2')$$), '1',
  'Enzo (intervenant) supprime une personne de client_eloise');
-- Dates d'une personne posées par la base (b_dates) : created_at à l'insertion puis figé, updated_at à chaque écriture
select is(tests.executer($$update public.contacts set created_at = '2001-01-01', updated_at = '2001-01-01', prenom = prenom
                           where id = tests.id('contact_eloise')$$), '1',
  'Enzo modifie une personne de client_eloise en envoyant des dates forgées');
select tests.revenir();
select is(tests.valeur($$select (created_at > '2026-01-01' and created_at < now() and updated_at = now())::text
                          from public.contacts where id = tests.id('contact_eloise')$$), 'true',
  'La date de création d''une personne ne change pas, et updated_at prend l''heure de la modification');
select tests.se_connecter('enzo');
select is(tests.executer($$insert into public.contacts (client_id, prenom, created_at, updated_at)
                           values (tests.id('client_eloise'), 'Datée', '2030-01-01', '2030-01-01')$$), '1',
  'Enzo ajoute une personne en envoyant des dates forgées');
select tests.revenir();
select is(tests.valeur($$select (created_at = now() and updated_at = now())::text from public.contacts
                          where client_id = tests.id('client_eloise') and prenom = 'Datée'$$), 'true',
  'created_at et updated_at d''une nouvelle personne sont l''heure du serveur, pas les dates envoyées');
-- Déplacer une personne vers un client qu'on ne peut pas modifier : refusé par le with check de contacts_modifier
-- (personnes non principales, pour que l'index contacts_un_principal ne réponde pas à la place de la RLS)
select tests.se_connecter('enzo');
select matches(tests.executer($$update public.contacts set client_id = tests.id('client_quentin')
                                where client_id = tests.id('client_eloise') and prenom = 'Nina'$$), '^erreur 42501',
  'Enzo (intervenant chez client_eloise) ne déplace pas une personne de client_eloise vers client_quentin');
select tests.se_connecter('quentin');
select matches(tests.executer($$insert into public.contacts (client_id, prenom, telephone)
                                values (tests.id('client_eloise'), 'Intrus', '+33611000011')$$), '^erreur 42501',
  'Quentin (non intervenant) n''ajoute pas de personne à client_eloise');
select is(tests.executer($$update public.contacts set nom = 'Intrus' where id = tests.id('contact_eloise')$$), '0',
  'Quentin (non intervenant) ne modifie pas une personne de client_eloise');
select is(tests.executer($$delete from public.contacts where id = tests.id('contact_eloise')$$), '0',
  'Quentin (non intervenant) ne supprime pas une personne de client_eloise');
select is(tests.executer($$insert into public.contacts (client_id, prenom, telephone)
                           values (tests.id('client_sans'), 'Paul', '+33611000012')$$), '1',
  'Quentin ajoute une personne à un client sans chargé');
select matches(tests.executer($$update public.contacts set client_id = tests.id('client_eloise'), est_principal = false
                                where id = tests.id('contact_sans')$$), '^erreur 42501',
  'Quentin ne déplace pas une personne d''un client sans chargé vers client_eloise');
select is(tests.executer($$insert into public.contacts (client_id, prenom) values (tests.id('client_quentin'), 'Inès')$$), '1',
  'Quentin ajoute une personne à son client');
select matches(tests.executer($$update public.contacts set client_id = tests.id('client_eloise')
                                where client_id = tests.id('client_quentin') and prenom = 'Inès'$$), '^erreur 42501',
  'Quentin ne déplace pas une personne de son client vers client_eloise');

-- 5. Villes recherchées
select tests.se_connecter('quentin');
select matches(tests.executer($$insert into public.client_villes (client_id, ville_id) values (tests.id('client_eloise'), tests.id('epernay'))$$),
  '^erreur 42501', 'Quentin (non intervenant) n''ajoute pas de ville recherchée à client_eloise');
select is(tests.executer($$delete from public.client_villes where client_id = tests.id('client_eloise') and ville_id = tests.id('reims')$$), '0',
  'Quentin (non intervenant) ne retire pas de ville recherchée à client_eloise');
select is(tests.executer($$update public.client_villes set ville_id = tests.id('epernay')
                           where client_id = tests.id('client_eloise') and ville_id = tests.id('reims')$$), '0',
  'Quentin (non intervenant) ne change pas une ville recherchée de client_eloise');
select matches(tests.executer($$update public.client_villes set client_id = tests.id('client_eloise'), ville_id = tests.id('epernay')
                                where client_id = tests.id('client_sans') and ville_id = tests.id('reims')$$), '^erreur 42501',
  'Quentin ne déplace pas une ville recherchée d''un client sans chargé vers client_eloise');
select tests.se_connecter('enzo');
select is(tests.executer($$insert into public.client_villes (client_id, ville_id) values (tests.id('client_eloise'), tests.id('epernay'))$$), '1',
  'Enzo (intervenant) ajoute une ville recherchée à client_eloise');
select is(tests.executer($$delete from public.client_villes where client_id = tests.id('client_eloise') and ville_id = tests.id('troyes')$$), '1',
  'Enzo (intervenant) retire une ville recherchée de client_eloise');
select is(tests.executer($$update public.client_villes set ville_id = tests.id('troyes')
                           where client_id = tests.id('client_eloise') and ville_id = tests.id('reims')$$), '1',
  'Enzo (intervenant) change une ville recherchée de client_eloise');

-- 6. Contraintes des personnes, imposées par la base
select tests.se_connecter('eloise');
select matches(tests.executer($$insert into public.contacts (client_id, prenom, telephone, est_principal)
                                values (tests.id('client_eloise'), 'Second', '+33611000013', true)$$), '^erreur 23505',
  'Un deuxième contact principal sur le même client est refusé');
select matches(tests.executer($$insert into public.contacts (client_id, prenom, email)
                                values (tests.id('client_eloise'), 'Majuscules', 'Martin.Exemple2@Example.com')$$), '^erreur 23514',
  'Une adresse avec des majuscules est refusée (les adresses sont en minuscules)');
select matches(tests.executer($$insert into public.contacts (client_id, prenom, email)
                                values (tests.id('client_eloise'), 'Invalide', 'martin.exemple@exemple')$$), '^erreur 23514',
  'Une adresse invalide est refusée');
select matches(tests.executer($$insert into public.contacts (client_id, prenom, telephone)
                                values (tests.id('client_eloise'), 'National', '0611000014')$$), '^erreur 23514',
  'Un numéro au format national (06...) est refusé : E.164 obligatoire');
select matches(tests.executer($$insert into public.contacts (client_id, prenom, telephone)
                                values (tests.id('client_eloise'), 'Espaces', '+33 6 11 00 00 15')$$), '^erreur 23514',
  'Un numéro avec des espaces est refusé : E.164 obligatoire');
select matches(tests.executer($$insert into public.contacts (client_id, email)
                                values (tests.id('client_eloise'), 'sans.nom@example.com')$$), '^erreur 23514',
  'Une personne sans prénom ni nom est refusée');
select matches(tests.executer($$insert into public.clients (origine, nom) values ('site', 'Client Sans Date Essai')$$), '^erreur 23514',
  'Un client signé sans date de signature du contrat est refusé');
select matches(tests.executer($$insert into public.clients (nom, date_signature_contrat, origine)
                                values ('Client Partenaire Essai', current_date, 'partenaire')$$), '^erreur 23514',
  'Un client d''origine « partenaire » sans partenaire apporteur est refusé');

-- 7. Colonnes d'audit posées par la base, et colonnes de la reprise figées
select tests.se_connecter('quentin');
select is(tests.executer($$insert into public.clients (origine, nom, date_signature_contrat, created_by, created_at, updated_by, updated_at)
                           values ('site', 'Client Audit Essai', current_date, tests.uid('eloise'), '2030-01-01', tests.uid('eloise'), '2030-01-01')$$), '1',
  'Quentin crée un client en envoyant un auteur et des dates forgés');
select tests.revenir();
select is(tests.valeur($$select created_by::text from public.clients where nom = 'Client Audit Essai'$$), tests.uid('quentin')::text,
  'created_by est le compte qui crée le client, pas la valeur envoyée');
select is(tests.valeur($$select (created_at between now() and clock_timestamp())::text from public.clients where nom = 'Client Audit Essai'$$), 'true',
  'created_at est l''heure du serveur, pas le 1er janvier 2030 envoyé');
select is(tests.valeur($$select (updated_by = tests.uid('quentin') and updated_at between now() and clock_timestamp())::text
                          from public.clients where nom = 'Client Audit Essai'$$), 'true',
  'updated_by et updated_at sont posés par la base');
select tests.se_connecter('eloise');
select matches(tests.executer($$update public.clients set created_by = tests.uid('eloise'), created_at = '2001-01-01'
                                where nom = 'Client Audit Essai'$$), '^(1$|erreur 42501)',
  'Eloïse tente de réécrire l''auteur et la date de création d''un client sans chargé');
select tests.revenir();
select is(tests.valeur($$select (created_by = tests.uid('quentin') and created_at between now() and clock_timestamp())::text
                          from public.clients where nom = 'Client Audit Essai'$$), 'true',
  'L''auteur et la date de création ne changent pas après une modification');
select tests.se_connecter('eloise');
select is(tests.executer($$update public.clients set notes = 'audit', updated_by = tests.uid('alvin'), updated_at = '2001-01-01'
                           where id = tests.id('client_eloise')$$), '1',
  'Eloïse modifie son client en envoyant un auteur et une date de modification forgés');
select tests.revenir();
select is(tests.valeur($$select (updated_by = tests.uid('eloise') and updated_at = now())::text
                          from public.clients where id = tests.id('client_eloise')$$), 'true',
  'updated_by et updated_at d''une modification sont posés par la base, pas par l''appelant');
select tests.se_connecter('quentin');
select matches(tests.executer($$insert into public.clients (origine, nom, date_signature_contrat, notion_id, import_notion)
                                values ('site', 'Client Notion Essai', current_date, 'notion-forge', '{"forge": true}')$$), '^(1$|erreur 42501)',
  'Quentin tente de créer un client avec notion_id et import_notion');
select tests.revenir();
select is(tests.compter($$select 1 from public.clients where nom = 'Client Notion Essai' and (notion_id is not null or import_notion is not null)$$), '0',
  'notion_id et import_notion ne se posent pas depuis l''API');
select tests.se_connecter('quentin');
select matches(tests.executer($$update public.clients set notion_id = 'notion-autre', import_notion = null where id = tests.id('client_sans')$$),
  '^(1$|erreur 42501)', 'Quentin tente de modifier notion_id et import_notion d''un client repris');
select tests.revenir();
select is(tests.valeur($$select notion_id || ' ' || import_notion::text from public.clients where id = tests.id('client_sans')$$),
  'notion-test-client-sans {"source": "test"}', 'notion_id et import_notion d''un client repris ne changent pas depuis l''API');

-- 8. Changement de chargé (point 2) : par la personne en place ou par un admin ; par tout membre actif si la
--    personne en place n'a plus de compte actif ; jamais vers un compte inactif.
select tests.se_connecter('quentin');
select matches(tests.executer($$update public.clients set charge_id = auth.uid() where id = tests.id('client_eloise')$$),
  '^(0$|erreur .*reattribution_reservee)', 'Quentin ne se donne pas client_eloise, dont la chargée est active');
select tests.se_connecter('enzo');
select matches(tests.executer($$update public.clients set charge_id = auth.uid() where id = tests.id('client_eloise')$$),
  '^erreur .*reattribution_reservee', 'Enzo, intervenant, ne remplace pas Eloïse, chargée active (reattribution_reservee)');
select tests.revenir();
select is(tests.valeur($$select charge_id::text from public.clients where id = tests.id('client_eloise')$$), tests.uid('eloise')::text,
  'client_eloise a toujours Eloïse pour chargée');
select tests.se_connecter('quentin');
select matches(tests.executer($$update public.clients set charge_id = tests.uid('ancien') where id = tests.id('client_quentin')$$),
  '^erreur .*compte_inactif', 'Quentin ne passe pas son client à un compte inactif (compte_inactif)');
select tests.se_connecter('alvin');
select matches(tests.executer($$update public.clients set charge_id = tests.uid('attente') where id = tests.id('client_sans')$$),
  '^erreur .*compte_inactif', 'Alvin (admin) n''attribue pas un client à un compte inactif (compte_inactif)');
select tests.se_connecter('quentin');
select matches(tests.executer($$insert into public.clients (origine, nom, date_signature_contrat, charge_id)
                                values ('site', 'Client Inactif Essai', current_date, tests.uid('ancien'))$$), '^erreur .*compte_inactif',
  'Un client ne se crée pas avec un chargé inactif (compte_inactif)');
select tests.se_connecter('eloise');
select is(tests.executer($$update public.clients set charge_id = tests.uid('quentin') where id = tests.id('client_eloise')$$), '1',
  'Eloïse passe la main à Quentin pour client_eloise');
select tests.revenir();
select is(tests.valeur($$select charge_id::text from public.clients where id = tests.id('client_eloise')$$), tests.uid('quentin')::text,
  'client_eloise a désormais Quentin pour chargé');
select tests.se_connecter('alvin');
select is(tests.executer($$update public.clients set charge_id = tests.uid('eloise') where id = tests.id('client_quentin')$$), '1',
  'Alvin (admin) réattribue le client de Quentin à Eloïse');
select tests.se_connecter('quentin');
select is(tests.executer($$update public.clients set charge_id = auth.uid() where id = tests.id('client_ancien')$$), '1',
  'Quentin reprend le client d''un chargé parti (compte inactif)');
select tests.se_connecter('eloise');
select is(tests.executer($$update public.clients set charge_id = auth.uid() where id = tests.id('client_sans')$$), '1',
  'Eloïse s''attribue un client sans chargé');
select matches(tests.executer($$update public.clients set charge_id = auth.uid() where id = tests.id('client_ancien')$$),
  '^(0$|erreur .*reattribution_reservee)', 'Eloïse ne reprend pas client_ancien à Quentin, désormais chargé actif');

-- 9. Origine « inconnue » réservée à la reprise (décision d'Alvin, 4 décembre 2026) : refusée à la création et
--    quand on y revient ; un client repris la garde tant qu'on ne la change pas.
select tests.se_connecter('quentin');
select matches(tests.executer($$insert into public.clients (nom, date_signature_contrat) values ('Client Sans Origine Essai', current_date)$$),
  '^erreur .*origine_obligatoire', 'Un client ne se crée pas sans origine (origine_obligatoire)');
select matches(tests.executer($$insert into public.clients (origine, nom, date_signature_contrat) values ('inconnue', 'Client Origine Inconnue Essai', current_date)$$),
  '^erreur .*origine_obligatoire', 'Un client ne se crée pas avec l''origine « inconnue » (origine_obligatoire)');
select matches(tests.executer($$update public.clients set origine = 'inconnue' where id = tests.id('client_eloise')$$),
  '^erreur .*origine_obligatoire', 'Un client ne revient pas à l''origine « inconnue »');
select tests.revenir();
set local capsul.reprise = 'on';
select is(tests.executer($$update public.clients set origine = 'inconnue' where id = tests.id('client_sans')$$), '1',
  'Préparation : la reprise pose l''origine « inconnue » sur client_sans');
set local capsul.reprise = 'off';
select tests.se_connecter('eloise');
select is(tests.executer($$update public.clients set budget = 90000 where id = tests.id('client_sans')$$), '1',
  'Un client repris d''origine « inconnue » se modifie sans qu''on change son origine');
select is(tests.executer($$update public.clients set origine = 'site' where id = tests.id('client_sans')$$), '1',
  'Son origine se précise ensuite');
select tests.revenir();

select * from finish();
rollback;
