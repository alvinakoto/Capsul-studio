-- 04. Partenaires : lecture, ajout, modification et désactivation par l'équipe active, comme les villes ;
-- aucune suppression, admins compris (point 8 de la section 7, réponse par défaut retenue le 3 décembre).
-- Nom unique sans tenir compte de la casse ni des accents (index sur private.normaliser(nom)).
-- Sources : spécification 2.2, 2.6 (b_audit), section 7 (point 8, socle commun), principe 12.
-- Jeu de test : VANETYS (courtier) et QLOWER (expert-comptable).
begin;
set local client_min_messages = warning;
select plan(23);

-- 1. Lecture par l'équipe active
select tests.se_connecter('eloise');
select is(tests.compter($$select 1 from public.partenaires$$), '2', 'Eloïse lit les 2 partenaires');
select tests.se_connecter('enzo');
select is(tests.compter($$select 1 from public.partenaires$$), '2', 'Enzo (déco) lit les 2 partenaires');
select tests.se_connecter('alvin');
select is(tests.compter($$select 1 from public.partenaires$$), '2', 'Alvin (admin) lit les 2 partenaires');

-- 2. Ajout et modification par l'équipe active, auteur posé par la base
select tests.se_connecter('quentin');
select is(tests.executer($$insert into public.partenaires (nom, categories, lien_convention, created_by)
                           values ('Cabinet Essai Patrimoine', '{cgp}', 'https://example.com/conventions/cabinet-essai', tests.uid('eloise'))$$), '1',
  'Quentin ajoute un partenaire');
select tests.revenir();
select is(tests.valeur($$select created_by::text from public.partenaires where nom = 'Cabinet Essai Patrimoine'$$), tests.uid('quentin')::text,
  'L''auteur du partenaire est le compte connecté, pas la valeur envoyée');
select tests.se_connecter('enzo');
select is(tests.executer($$update public.partenaires set notes = 'Interlocuteur principal : agence de Reims' where id = tests.id('vanetys')$$), '1',
  'Enzo modifie un partenaire');
select tests.se_connecter('eloise');
select is(tests.executer($$update public.partenaires set actif = false where id = tests.id('qlower')$$), '1',
  'Eloïse désactive un partenaire');
select tests.se_connecter('quentin');
select is(tests.executer($$update public.partenaires set notes = 'audit', updated_by = tests.uid('alvin'), updated_at = '2001-01-01'
                           where id = tests.id('vanetys')$$), '1',
  'Quentin modifie un partenaire en envoyant un auteur et une date de modification forgés');
select tests.revenir();
select is(tests.valeur($$select (updated_by = tests.uid('quentin') and updated_at = now())::text
                          from public.partenaires where id = tests.id('vanetys')$$), 'true',
  'updated_by et updated_at d''un partenaire modifié sont posés par la base, pas par l''appelant');

-- 3. Aucune suppression, admins compris : un partenaire se désactive
select tests.se_connecter('alvin');
select matches(tests.executer($$delete from public.partenaires where id = tests.id('vanetys')$$), '^(0$|erreur 42501)',
  'Alvin (admin) ne supprime pas de partenaire');
select tests.se_connecter('quentin');
select matches(tests.executer($$delete from public.partenaires where id = tests.id('qlower')$$), '^(0$|erreur 42501)',
  'Quentin ne supprime pas de partenaire');
select tests.revenir();
select is(tests.compter($$select 1 from public.partenaires where id in (tests.id('vanetys'), tests.id('qlower'))$$), '2',
  'VANETYS et QLOWER existent toujours');

-- 4. Comptes inactifs et anon : rien
select tests.se_connecter('ancien');
select is(tests.compter($$select 1 from public.partenaires$$), '0', 'Ancien (inactif) ne lit aucun partenaire');
select matches(tests.executer($$insert into public.partenaires (nom) values ('Partenaire Ancien Essai')$$), '^erreur 42501',
  'Ancien (inactif) n''ajoute pas de partenaire');
select is(tests.executer($$update public.partenaires set actif = false where id = tests.id('vanetys')$$), '0',
  'Ancien (inactif) ne désactive pas de partenaire');
select tests.anonyme();
select matches(tests.compter($$select 1 from public.partenaires$$), '^(0$|erreur 42501)', 'anon ne lit aucun partenaire');
select matches(tests.executer($$insert into public.partenaires (nom) values ('Partenaire Anonyme')$$), '^erreur 42501',
  'anon n''ajoute pas de partenaire');
select matches(tests.executer($$update public.partenaires set actif = false$$), '^(0$|erreur 42501)', 'anon ne modifie aucun partenaire');

-- 5. Nom unique sans tenir compte de la casse ni des accents
select tests.se_connecter('eloise');
select matches(tests.executer($$insert into public.partenaires (nom) values ('vanetys')$$), '^erreur 23505',
  '« vanetys » est refusé : VANETYS existe déjà');
select matches(tests.executer($$insert into public.partenaires (nom) values ('VÂNETYS')$$), '^erreur 23505',
  '« VÂNETYS » est refusé : VANETYS existe déjà');
select matches(tests.executer($$insert into public.partenaires (nom) values ('Qlöwer')$$), '^erreur 23505',
  '« Qlöwer » est refusé : QLOWER existe déjà');

-- 6. Contraintes : convention en lien https (Microsoft 365, jamais le fichier), catégories de la liste
select matches(tests.executer($$insert into public.partenaires (nom, lien_convention) values ('Partenaire Lien Essai', 'http://example.com/convention')$$),
  '^erreur 23514', 'Un lien de convention qui n''est pas en https est refusé');
select matches(tests.executer($$insert into public.partenaires (nom, categories) values ('Partenaire Catégorie Essai', '{banque}')$$),
  '^erreur 23514', 'Une catégorie hors de la liste est refusée');

select * from finish();
rollback;
