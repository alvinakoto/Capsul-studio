-- 06. Squelette : les tables des opérations, des tâches, du fil, des documents, des notifications et des mails
-- existent dès le sprint 1, RLS activée et sans policy, donc fermées à tous les comptes, admins compris, et sans
-- aucun droit pour anon. Leurs policies arrivent aux sprints 2 à 5 (tableau 2.9), table par table :
--   - sprint 2 (v2_operations) : operations, operation_membres et operation_partenaires ouvertes en lecture et en
--     écriture, activites en lecture (droits testés dans 11_operations.sql) ;
--   - sprint 3 (v2_fil_notifications) : activites ouverte aux commentaires, notifications en lecture de ses propres
--     lignes (droits testés dans 15_fil_notifications.sql) ;
--   - sprint 4 (v2_taches) : taches ouverte à l'équipe, modeles_taches en lecture, et en écriture aux admins (droits
--     testés dans 18_taches.sql) ;
--   - sprint 5 (v2_documents) : documents ouverte à l'équipe, pièces confidentielles à part (droits testés dans
--     22_documents.sql).
--   Ce fichier garde les autres tables fermées, et anon sans aucun droit sur toutes.
-- Sources : spécification 2.3 à 2.5, conventions de la section 2 (« Ordre », « Chaque nouvelle table »), 2.9.
-- Jeu de test : operation_eloise (client_eloise, référente eloise) et ses 2 intervenants existent déjà.
begin;
set local client_min_messages = warning;
select plan(27);

-- Une insertion plausible par table, jouée sous chaque compte (auth.uid() = le compte connecté)
-- lecture_ouverte, ecriture_ouverte : tables ouvertes par un sprint suivant (testées ailleurs pour les comptes)
create temporary table insertions (rang int, t text, requete text, lecture_ouverte boolean default false,
                                   ecriture_ouverte boolean default false) on commit drop;
insert into insertions (rang, t, requete) values
  (1, 'operations',
      $$insert into public.operations (client_id, adresse, charge_id) values (tests.id('client_eloise'), '1 rue Fermée', auth.uid())$$),
  (2, 'operation_membres',
      $$insert into public.operation_membres (operation_id, user_id, role) values (tests.id('operation_eloise'), tests.uid('quentin'), 'suivi')$$),
  (3, 'operation_partenaires',
      $$insert into public.operation_partenaires (operation_id, partenaire_id, role) values (tests.id('operation_eloise'), tests.id('vanetys'), 'courtier')$$),
  (4, 'modeles_taches',
      $$insert into public.modeles_taches (code, etape, ordre, titre, role_cible) values ('essai.ferme', 'compromis', 99, 'Tâche type d''essai', 'charge')$$),
  (5, 'activites',
      $$insert into public.activites (client_id, type, auteur_id, contenu) values (tests.id('client_eloise'), 'commentaire', auth.uid(), 'Commentaire d''essai')$$),
  (6, 'taches',
      $$insert into public.taches (client_id, titre) values (tests.id('client_eloise'), 'Tâche libre d''essai')$$),
  (7, 'documents',
      $$insert into public.documents (id, client_id, categorie, nom, storage_path)
        values ('1c000000-0000-4000-8000-000000000001', tests.id('client_eloise'), 'devis', 'devis.pdf', '1c000000-0000-4000-8000-000000000001/devis.pdf')$$),
  (8, 'notifications',
      $$insert into public.notifications (destinataire_id, type, lien, cle_dedup) values (auth.uid(), 'mention', '/clients', 'essai:ferme')$$),
  (9, 'emails',
      $$insert into public.emails (client_id, utilisateur_id, expediteur, destinataires, objet, corps, cle_idempotence)
        values (tests.id('client_eloise'), auth.uid(), 'eloise.test@capsul-france.com', '{martin.exemple@example.com}', 'Objet', 'Corps', gen_random_uuid())$$);
update insertions set lecture_ouverte = true, ecriture_ouverte = true where t in ('operations', 'operation_membres', 'operation_partenaires');
update insertions set lecture_ouverte = true, ecriture_ouverte = true where t = 'activites';
update insertions set lecture_ouverte = true where t = 'notifications';
update insertions set lecture_ouverte = true, ecriture_ouverte = true where t in ('taches', 'modeles_taches');
update insertions set lecture_ouverte = true, ecriture_ouverte = true where t = 'documents';
grant select on insertions to authenticated, anon;

-- 1. Un membre actif, référente de l'opération du jeu de test, ne lit rien et n'insère rien dans les tables
--    encore fermées
select tests.se_connecter('eloise');
select matches(tests.compter('select 1 from public.' || t), '^(0$|erreur 42501)', 'Eloïse ne lit rien dans ' || t || ' (encore fermée)')
  from insertions where not lecture_ouverte order by rang;
select matches(tests.executer(requete), '^erreur 42501', 'Eloïse n''insère rien dans ' || t || ' (encore fermée)')
  from insertions where not ecriture_ouverte order by rang;

-- 2. Un admin non plus
select tests.se_connecter('alvin');
select matches(tests.compter('select 1 from public.' || t), '^(0$|erreur 42501)', 'Alvin (admin) ne lit rien dans ' || t || ' (encore fermée)')
  from insertions where not lecture_ouverte order by rang;
select matches(tests.executer(requete), '^erreur 42501', 'Alvin (admin) n''insère rien dans ' || t || ' (encore fermée)')
  from insertions where not ecriture_ouverte order by rang;
select matches(tests.executer($$delete from public.operations where id = tests.id('operation_eloise')$$), '^(0$|erreur 42501)',
  'Alvin (admin) ne supprime pas d''opération');
select matches(tests.executer($$update public.operation_membres set role = 'suivi' where operation_id = tests.id('operation_eloise')$$),
  '^(0$|erreur 42501)', 'Alvin (admin) ne modifie pas le rôle d''un intervenant (posé par trigger ou à l''ajout)');

-- 3. anon n'a aucun droit sur ces tables : permission refusée, pas seulement un résultat vide
select tests.anonyme();
select matches(tests.compter('select 1 from public.' || t), '^erreur 42501', 'anon n''a pas le droit de lire ' || t)
  from insertions order by rang;
select matches(tests.executer(requete), '^erreur 42501', 'anon n''a pas le droit d''insérer dans ' || t)
  from insertions order by rang;

-- 4. Rien n'a bougé
select tests.revenir();
select is(tests.compter($$select 1 from public.operations o join public.operation_membres m on m.operation_id = o.id
                           where o.id = tests.id('operation_eloise')$$), '2',
  'L''opération du jeu de test et ses 2 intervenants sont intacts');

select * from finish();
rollback;
