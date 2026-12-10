-- 01. Comptes : un compte inactif n'a accès à rien, l'inscription et le changement d'adresse de connexion sont
-- réservés au domaine capsul-france.com, users reste en lecture seule depuis l'API, l'annuaire est lisible par
-- l'équipe active, et un compte qui a supprimé une fiche se bannit au lieu de se supprimer.
-- Sources : spécification 2.1 (socle), section 7 (socle commun, point 6, tests), section 11 (recette S1) ;
-- décision du 3 décembre : annuaire = lecture de users élargie à l'équipe active.
-- Comptes inactifs du jeu de test : ancien (ancien collaborateur, propriétaire de données), attente
-- (vient de s'inscrire), externe (adresse gmail créée avant le contrôle du domaine).
begin;
set local client_min_messages = warning;
select plan(103);

-- 1. Un compte inactif ne lit rien, nulle part, pas même ses propres données
select tests.se_connecter('ancien');
select is(tests.compter($$select 1 from public.projects$$), '0', 'Ancien (inactif) ne lit aucune fiche, pas même la sienne');
select is(tests.compter($$select 1 from public.project_images$$), '0', 'Ancien (inactif) ne lit aucune photo de fiche, pas même les siennes');
select is(tests.compter($$select 1 from public.villes$$), '0', 'Ancien (inactif) ne lit aucune ville');
select is(tests.compter($$select 1 from public.clients$$), '0', 'Ancien (inactif) ne lit aucun client, pas même celui dont il est chargé');
select is(tests.compter($$select 1 from public.contacts$$), '0', 'Ancien (inactif) ne lit aucune personne');
select is(tests.compter($$select 1 from public.client_villes$$), '0', 'Ancien (inactif) ne lit aucune ville recherchée');
select is(tests.compter($$select 1 from public.partenaires$$), '0', 'Ancien (inactif) ne lit aucun partenaire');
select is(tests.compter($$select 1 from public.users where id <> auth.uid()$$), '0', 'Ancien (inactif) ne lit aucun autre compte');
select is(tests.compter($$select 1 from storage.objects where bucket_id in ('project-images', 'villes')$$), '0',
  'Ancien (inactif) ne liste aucun fichier des buckets project-images et villes, pas même les siens');

select tests.se_connecter('attente');
select is(tests.compter($$select 1 from public.projects$$), '0', 'Attente (pas encore activé) ne lit aucune fiche');
select is(tests.compter($$select 1 from public.project_images$$), '0', 'Attente ne lit aucune photo de fiche');
select is(tests.compter($$select 1 from public.villes$$), '0', 'Attente ne lit aucune ville');
select is(tests.compter($$select 1 from public.clients$$), '0', 'Attente ne lit aucun client');
select is(tests.compter($$select 1 from public.contacts$$), '0', 'Attente ne lit aucune personne');
select is(tests.compter($$select 1 from public.client_villes$$), '0', 'Attente ne lit aucune ville recherchée');
select is(tests.compter($$select 1 from public.partenaires$$), '0', 'Attente ne lit aucun partenaire');
select is(tests.compter($$select 1 from public.users where id <> auth.uid()$$), '0', 'Attente ne lit aucun autre compte');
select is(tests.compter($$select 1 from storage.objects where bucket_id in ('project-images', 'villes')$$), '0',
  'Attente ne liste aucun fichier des buckets project-images et villes');

select tests.se_connecter('externe');
select is(tests.compter($$select 1 from public.projects$$), '0', 'Externe (adresse gmail, inactif) ne lit aucune fiche');
select is(tests.compter($$select 1 from public.project_images$$), '0', 'Externe ne lit aucune photo de fiche');
select is(tests.compter($$select 1 from public.villes$$), '0', 'Externe ne lit aucune ville');
select is(tests.compter($$select 1 from public.clients$$), '0', 'Externe ne lit aucun client');
select is(tests.compter($$select 1 from public.contacts$$), '0', 'Externe ne lit aucune personne');
select is(tests.compter($$select 1 from public.client_villes$$), '0', 'Externe ne lit aucune ville recherchée');
select is(tests.compter($$select 1 from public.partenaires$$), '0', 'Externe ne lit aucun partenaire');
select is(tests.compter($$select 1 from public.users where id <> auth.uid()$$), '0', 'Externe ne lit aucun autre compte');
select is(tests.compter($$select 1 from storage.objects where bucket_id in ('project-images', 'villes')$$), '0',
  'Externe ne liste aucun fichier des buckets project-images et villes');

-- 2. Un compte inactif lit sa propre ligne de users (écran « Compte en attente d'activation »), et elle seule
select tests.se_connecter('ancien');
select is(tests.compter($$select 1 from public.users where id = auth.uid()$$), '1', 'Ancien (inactif) lit sa propre ligne de users');
select tests.se_connecter('attente');
select is(tests.compter($$select 1 from public.users where id = auth.uid()$$), '1', 'Attente lit sa propre ligne de users');
select tests.se_connecter('externe');
select is(tests.compter($$select 1 from public.users where id = auth.uid()$$), '1', 'Externe lit sa propre ligne de users');

-- 3. Un compte inactif n'écrit rien, pas même sur ses propres données
select tests.se_connecter('ancien');
select is(tests.executer($$update public.projects set notes = 'modifiées' where id = tests.id('fiche_ancien')$$), '0',
  'Ancien (inactif) ne modifie pas sa propre fiche');
select is(tests.executer($$delete from public.projects where id = tests.id('fiche_ancien')$$), '0',
  'Ancien (inactif) ne supprime pas sa propre fiche');
select matches(tests.executer($$insert into public.projects (name, city, charge_id, prix_achat)
                                values ('Fiche Inactif Essai', 'Reims', tests.uid('ancien'), 100000)$$), '^erreur 42501',
  'Ancien (inactif) ne crée pas de fiche à son nom');
select matches(tests.executer($$insert into public.project_images (project_id, storage_path, type)
                                values (tests.id('fiche_ancien'), tests.id('fiche_ancien') || '/main-2-1764760000000.jpg', 'main')$$),
  '^erreur 42501', 'Ancien (inactif) n''ajoute pas de photo à sa propre fiche');
select matches(tests.executer($$insert into storage.objects (bucket_id, name, owner, owner_id)
                                values ('project-images', tests.id('fiche_ancien') || '/main-2-1764760000000.jpg', auth.uid(), auth.uid()::text)$$),
  '^erreur 42501', 'Ancien (inactif) ne dépose pas de fichier dans le dossier de sa propre fiche');
select is(tests.executer($$delete from storage.objects where bucket_id = 'project-images' and name like tests.id('fiche_ancien') || '/%'$$), '0',
  'Ancien (inactif) ne supprime pas les fichiers de sa propre fiche');
select matches(tests.executer($$insert into public.villes (nom, slug) values ('Dijon', 'dijon')$$), '^erreur 42501',
  'Ancien (inactif) n''ajoute pas de ville');
select is(tests.executer($$update public.villes set surnom = 'modifié' where id = tests.id('reims')$$), '0',
  'Ancien (inactif) ne modifie pas de ville');
select matches(tests.executer($$insert into public.clients (nom, date_signature_contrat) values ('Client Inactif Essai', current_date)$$),
  '^erreur 42501', 'Ancien (inactif) ne crée pas de client');
select is(tests.executer($$update public.clients set notes = 'modifiées' where id = tests.id('client_ancien')$$), '0',
  'Ancien (inactif) ne modifie pas le client dont il est encore chargé');
select matches(tests.executer($$insert into public.contacts (client_id, prenom, telephone)
                                values (tests.id('client_ancien'), 'Nouvelle', '+33611000099')$$), '^erreur 42501',
  'Ancien (inactif) n''ajoute pas de personne à son client');
select is(tests.executer($$delete from public.contacts where id = tests.id('contact_ancien')$$), '0',
  'Ancien (inactif) ne supprime pas de personne');
select matches(tests.executer($$insert into public.client_villes (client_id, ville_id) values (tests.id('client_ancien'), tests.id('epernay'))$$),
  '^erreur 42501', 'Ancien (inactif) n''ajoute pas de ville recherchée');
select matches(tests.executer($$insert into public.partenaires (nom) values ('Partenaire Inactif Essai')$$), '^erreur 42501',
  'Ancien (inactif) n''ajoute pas de partenaire');
select is(tests.executer($$update public.partenaires set notes = 'modifiées' where id = tests.id('vanetys')$$), '0',
  'Ancien (inactif) ne modifie pas de partenaire');

select tests.se_connecter('attente');
select matches(tests.executer($$insert into public.clients (nom, date_signature_contrat) values ('Client Attente Essai', current_date)$$),
  '^erreur 42501', 'Attente ne crée pas de client');
select is(tests.executer($$update public.clients set notes = 'prise en main' where id = tests.id('client_sans')$$), '0',
  'Attente ne modifie pas un client sans chargé, pourtant ouvert à tout compte actif');
select matches(tests.executer($$insert into public.partenaires (nom) values ('Partenaire Attente Essai')$$), '^erreur 42501',
  'Attente n''ajoute pas de partenaire');
select matches(tests.executer($$insert into public.villes (nom, slug) values ('Dijon', 'dijon')$$), '^erreur 42501',
  'Attente n''ajoute pas de ville');

select tests.se_connecter('externe');
select matches(tests.executer($$insert into public.clients (nom, date_signature_contrat) values ('Client Externe Essai', current_date)$$),
  '^erreur 42501', 'Externe ne crée pas de client');
select is(tests.executer($$update public.clients set notes = 'prise en main' where id = tests.id('client_sans')$$), '0',
  'Externe ne modifie pas un client sans chargé');
select matches(tests.executer($$insert into storage.objects (bucket_id, name, owner, owner_id)
                                values ('villes', 'reims/photo-1764760000000.jpg', auth.uid(), auth.uid()::text)$$),
  '^erreur 42501', 'Externe ne dépose pas de fichier dans le bucket villes');
select is(tests.executer($$update public.villes set surnom = 'modifié' where id = tests.id('reims')$$), '0',
  'Externe ne modifie pas de ville');

-- 4. Annuaire : chaque membre actif lit tous les comptes (8 dans le jeu de test) ; anon n'en lit aucun
select tests.se_connecter('alvin');
select is(tests.compter($$select 1 from public.users$$), '8', 'Alvin (admin) lit les 8 comptes');
select tests.se_connecter('lucas');
select is(tests.compter($$select 1 from public.users$$), '8', 'Lucas (admin) lit les 8 comptes');
select tests.se_connecter('quentin');
select is(tests.compter($$select 1 from public.users$$), '8', 'Quentin (chargé) lit les 8 comptes');
select tests.se_connecter('eloise');
select is(tests.compter($$select 1 from public.users$$), '8', 'Eloïse (chargée) lit les 8 comptes');
select tests.se_connecter('enzo');
select is(tests.compter($$select 1 from public.users$$), '8', 'Enzo (déco) lit les 8 comptes');
select is(tests.valeur($$select email from public.users where id = tests.uid('eloise')$$), 'eloise.test@capsul-france.com',
  'Enzo lit l''adresse d''Eloïse dans l''annuaire');
select tests.anonyme();
select matches(tests.compter($$select 1 from public.users$$), '^(0$|erreur 42501)', 'anon ne lit aucune ligne de users');

-- 5. Un admin désactivé n'est plus admin. Lucas est désactivé le temps de ces tests, comme depuis le dashboard.
--    Les policies exigent aussi un compte actif : seul l'appel direct de private.is_admin() (exécutable par
--    authenticated, qui l'évalue dans les policies) montre que la fonction elle-même exige le compte actif.
select tests.se_connecter('lucas');
select is(tests.valeur($$select private.is_admin()::text$$), 'true', 'private.is_admin() reconnaît Lucas, admin actif');
select tests.revenir();
select is(tests.executer($$update public.users set actif = false where id = tests.uid('lucas')$$), '1',
  'Préparation : Lucas (admin) est désactivé depuis le dashboard');
select tests.se_connecter('lucas');
select is(tests.valeur($$select private.is_admin()::text$$), 'false', 'private.is_admin() ne reconnaît plus Lucas, admin désactivé');
select is(tests.compter($$select 1 from public.projects$$), '0', 'Lucas, admin désactivé, ne lit plus les fiches de l''équipe');
select is(tests.executer($$delete from public.villes where id = tests.id('epernay')$$), '0',
  'Lucas, admin désactivé, ne supprime plus une ville inutilisée');
select is(tests.executer($$update public.clients set notes = 'par un admin désactivé' where id = tests.id('client_quentin')$$), '0',
  'Lucas, admin désactivé, ne modifie plus le client d''un collègue');
select is(tests.compter($$select 1 from public.users$$), '1', 'Lucas, admin désactivé, ne lit plus que sa propre ligne de users');
select tests.revenir();
select is(tests.executer($$update public.users set actif = true where id = tests.uid('lucas')$$), '1',
  'Préparation : Lucas est réactivé');

-- 6. Personne n'écrit dans users depuis l'API, admins compris : rôle et activation se changent depuis le dashboard
select tests.se_connecter('alvin');
select matches(tests.executer($$insert into public.users (id, full_name, email)
                                values (gen_random_uuid(), 'Compte Pirate', 'pirate.test@capsul-france.com')$$), '^erreur 42501',
  'Alvin (admin) ne crée pas de ligne dans users depuis l''API');
select matches(tests.executer($$update public.users set role = 'admin' where id = tests.uid('quentin')$$), '^(0$|erreur 42501)',
  'Alvin (admin) ne change pas le rôle d''un compte depuis l''API');
select matches(tests.executer($$update public.users set actif = true where id = tests.uid('attente')$$), '^(0$|erreur 42501)',
  'Alvin (admin) n''active pas un compte depuis l''API');
select matches(tests.executer($$delete from public.users where id = tests.uid('attente')$$), '^(0$|erreur 42501)',
  'Alvin (admin) ne supprime pas de compte depuis l''API');
select tests.se_connecter('quentin');
select matches(tests.executer($$update public.users set role = 'admin' where id = auth.uid()$$), '^(0$|erreur 42501)',
  'Quentin ne se donne pas le rôle admin');
select tests.se_connecter('attente');
select matches(tests.executer($$update public.users set actif = true where id = auth.uid()$$), '^(0$|erreur 42501)',
  'Attente ne s''active pas lui-même');
select tests.anonyme();
select matches(tests.executer($$update public.users set role = 'admin'$$), '^(0$|erreur 42501)', 'anon ne modifie aucun compte');
select tests.revenir();
select is(tests.valeur($$select role from public.users where id = tests.uid('quentin')$$), 'charge',
  'Le rôle de Quentin est resté « charge »');
select is(tests.valeur($$select actif::text from public.users where id = tests.uid('attente')$$), 'false',
  'Le compte en attente existe toujours et reste inactif');

-- 7. Inscription : la base n'accepte que le domaine capsul-france.com (contrôle dans handle_new_user, en
--    minuscules, adresse vide comprise). Joué en postgres, qui écrit dans auth.users comme le service Auth.
select matches(tests.executer($$insert into auth.users (id, email, raw_user_meta_data, aud, role)
                                values ('2a000000-0000-4000-8000-000000000001', 'pirate.test@gmail.com',
                                        '{"full_name":"Pirate TEST"}', 'authenticated', 'authenticated')$$),
  '^erreur .*domaine_non_autorise', 'Une inscription avec une adresse gmail est refusée (domaine_non_autorise)');
select is(tests.compter($$select 1 from auth.users where id = '2a000000-0000-4000-8000-000000000001'$$), '0',
  'L''inscription refusée ne laisse aucun compte dans auth.users');
select is(tests.compter($$select 1 from public.users where id = '2a000000-0000-4000-8000-000000000001'$$), '0',
  'L''inscription refusée ne laisse aucune ligne dans users');
select matches(tests.executer($$insert into auth.users (id, email, aud, role)
                                values ('2a000000-0000-4000-8000-000000000002', 'pirate.test@capsul-france.com.example.org',
                                        'authenticated', 'authenticated')$$),
  '^erreur .*domaine_non_autorise', 'Un domaine qui commence par capsul-france.com est refusé');
select matches(tests.executer($$insert into auth.users (id, email, aud, role)
                                values ('2a000000-0000-4000-8000-000000000003', 'pirate.test@faux-capsul-france.com',
                                        'authenticated', 'authenticated')$$),
  '^erreur .*domaine_non_autorise', 'Un domaine qui se termine par capsul-france.com est refusé');
select matches(tests.executer($$insert into auth.users (id, email, aud, role)
                                values ('2a000000-0000-4000-8000-000000000004', null, 'authenticated', 'authenticated')$$),
  '^erreur .*domaine_non_autorise', 'Une inscription sans adresse (par téléphone ou anonyme) est refusée');
select is(tests.executer($$insert into auth.users (id, email, raw_user_meta_data, aud, role)
                           values ('2a000000-0000-4000-8000-000000000005', 'nouvelle.recrue@capsul-france.com',
                                   '{"full_name":"Nouvelle RECRUE"}', 'authenticated', 'authenticated')$$), '1',
  'Une inscription en @capsul-france.com est acceptée');
select is(tests.valeur($$select actif::text || ' ' || role || ' ' || fonctions::text
                          from public.users where id = '2a000000-0000-4000-8000-000000000005'$$), 'false charge {}',
  'Le compte inscrit est créé inactif, chargé et sans fonction');
select is(tests.executer($$insert into auth.users (id, email, aud, role)
                           values ('2a000000-0000-4000-8000-000000000006', 'Autre.Recrue@Capsul-France.com',
                                   'authenticated', 'authenticated')$$), '1',
  'Le domaine est comparé sans tenir compte des majuscules');
-- Une seule arobase, aucune espace, partie locale non vide, pas de sous-domaine (règle private.adresse_autorisee)
select matches(tests.executer($$insert into auth.users (id, email, aud, role)
                                values ('2a000000-0000-4000-8000-000000000007', 'pirate.test@gmail.com@capsul-france.com',
                                        'authenticated', 'authenticated')$$),
  '^erreur .*domaine_non_autorise', 'Une adresse à deux arobases qui finit par @capsul-france.com est refusée');
select matches(tests.executer($$insert into auth.users (id, email, aud, role)
                                values ('2a000000-0000-4000-8000-000000000008', 'pirate test@capsul-france.com',
                                        'authenticated', 'authenticated')$$),
  '^erreur .*domaine_non_autorise', 'Une adresse qui contient une espace est refusée');
select matches(tests.executer($$insert into auth.users (id, email, aud, role)
                                values ('2a000000-0000-4000-8000-000000000009', '@capsul-france.com', 'authenticated', 'authenticated')$$),
  '^erreur .*domaine_non_autorise', 'Une adresse sans partie locale est refusée');
select matches(tests.executer($$insert into auth.users (id, email, aud, role)
                                values ('2a000000-0000-4000-8000-00000000000a', 'pirate.test@sous.capsul-france.com',
                                        'authenticated', 'authenticated')$$),
  '^erreur .*domaine_non_autorise', 'Un sous-domaine de capsul-france.com est refusé');

-- 7 bis. Changement d'adresse de connexion (updateUser, dashboard) : même règle, dès la demande (email_change)
--    et à la confirmation (email) ; une adresse du domaine est recopiée dans users. Le service Auth réécrit
--    souvent toute la ligne : une adresse inchangée, même hors domaine (compte externe plus ancien), passe.
select matches(tests.executer($$update auth.users set email = 'quentin.perso.test@gmail.com' where id = tests.uid('quentin')$$),
  '^erreur .*domaine_non_autorise', 'Un compte du domaine ne change pas son adresse de connexion pour une adresse gmail');
select matches(tests.executer($$update auth.users set email_change = 'quentin.perso.test@gmail.com' where id = tests.uid('quentin')$$),
  '^erreur .*domaine_non_autorise', 'Une demande de changement vers une adresse gmail est refusée dès la demande (email_change)');
select is(tests.executer($$update auth.users set email = 'quentin.nouveau.test@capsul-france.com' where id = tests.uid('quentin')$$), '1',
  'Un changement d''adresse dans le domaine est accepté');
select is(tests.valeur($$select email from public.users where id = tests.uid('quentin')$$), 'quentin.nouveau.test@capsul-france.com',
  'La nouvelle adresse de connexion est recopiée dans users (annuaire, activation)');
select is(tests.executer($$update auth.users set email_change = '', last_sign_in_at = now() where id = tests.uid('quentin')$$), '1',
  'Une demande de changement d''adresse se vide sans contrôle (confirmation ou annulation)');
select is(tests.executer($$update auth.users set email = email, last_sign_in_at = now() where id = tests.uid('externe')$$), '1',
  'Une réécriture de la ligne sans changement d''adresse passe, même pour un compte externe plus ancien');

-- 7 ter. Un compte se désactive et se bannit, il ne se supprime pas (effet écrit dans l'en-tête du socle) : un compte
--    qui a supprimé une fiche garde une ligne dans private.fiches_supprimees (clé RESTRICT vers users), et la
--    suppression douce du service Auth (adresse remplacée par un condensat) est refusée par le contrôle du domaine.
--    Joué en postgres, qui écrit dans auth.users comme le service Auth.
select is(tests.executer($$insert into auth.users (id, email, raw_user_meta_data, aud, role)
                           values ('2a000000-0000-4000-8000-00000000000b', 'stagiaire.test@capsul-france.com',
                                   '{"full_name":"Stagiaire TEST"}', 'authenticated', 'authenticated')$$), '1',
  'Préparation : un stagiaire s''inscrit');
select is(tests.executer($$update public.users set actif = true where id = '2a000000-0000-4000-8000-00000000000b'$$), '1',
  'Préparation : le compte du stagiaire est activé depuis le dashboard');
select tests.se_connecter_uid('2a000000-0000-4000-8000-00000000000b');
select is(tests.executer($$insert into public.projects (id, name, city, charge_id, prix_achat)
                           values ('2c000000-0000-4000-8000-0000000000b1', 'Fiche du stagiaire', 'Reims', auth.uid(), 1)$$), '1',
  'Préparation : le stagiaire crée une fiche');
select is(tests.executer($$delete from public.projects where id = '2c000000-0000-4000-8000-0000000000b1'$$), '1',
  'Préparation : le stagiaire supprime sa fiche, il n''en a plus aucune');
select tests.revenir();
select matches(tests.executer($$delete from auth.users where id = '2a000000-0000-4000-8000-00000000000b'$$), '^erreur 23503',
  'Un compte qui a supprimé une fiche ne se supprime plus (clé RESTRICT de private.fiches_supprimees) : il se bannit');
select matches(tests.executer($$update auth.users set email = 'Qm9ndXNoYXNoMTIzNDU2Nzg5MGFiY2RlZmdoaWprbG1ub3A'
                                where id = tests.uid('attente')$$),
  '^erreur .*domaine_non_autorise', 'La suppression douce du service Auth (adresse remplacée par un condensat) est refusée');

-- 8. Fonctions : seuls les 6 codes prévus, même depuis le dashboard
select matches(tests.executer($$update public.users set fonctions = '{charge,pirate}' where id = tests.uid('quentin')$$), '^erreur 23514',
  'La colonne fonctions refuse un code hors de la liste (charge, deco, travaux, gestion, direction, partenariats)');

select * from finish();
rollback;
