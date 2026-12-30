-- 23. Mails aux clients (migration v2_mails, sprint 5, étape 3) : qui envoie, à qui, avec quelles pièces ; qui lit ; un seul
-- envoi ; résultat noté par la clé de service ; fiches préparées puis gardées ; fil sans objet ni destinataire ; modèles et
-- signature de chacun ; pannes du lundi.
-- Sources : plan validé le 30 décembre 2026 et réponses d'Alvin (docs/v2/sprint-5/README.md, section 10).
-- Jeu de test : client_eloise (chargée eloise ; operation_eloise, référente eloise, enzo en déco, donc intervenant), une
-- adresse mail pour Martin, aucune pour Léa. client_quentin (chargé quentin). alvin et lucas sont admins ; attente est inactif.
begin;
set local client_min_messages = warning;
select plan(137);

create or replace function pg_temp.d(n int) returns uuid language sql immutable as $$ select ('1c000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;
create or replace function pg_temp.cle(n int) returns uuid language sql immutable as $$ select ('1d000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;
create or replace function pg_temp.mail(n int) returns uuid language sql security definer as $$ select id from public.emails where cle_idempotence = pg_temp.cle(n) $$;
-- Un document disponible, ou préparé (en attente) avec son fichier
create or replace function pg_temp.prepare(n int, p_op text, p_client text, p_nom text, p_fiche text default null, p_version text default 'v1') returns text language sql as $$
  select tests.executer(format('insert into public.documents (id, client_id, operation_id, categorie, nom, storage_path, type_mime, taille_octets%s) values (%L, %L, %L, ''fiche_projet'', %L, %L, ''application/pdf'', 1000%s)',
    case when p_fiche is not null then ', fiche_id, fiche_version' else '' end, pg_temp.d(n), tests.id(p_client), case when p_op is not null then tests.id(p_op) end, p_nom, pg_temp.d(n) || '/fichier.pdf',
    case when p_fiche is not null then format(', %L, %L', tests.id(p_fiche), p_version) else '' end)) || ' ' ||
    tests.executer(format('insert into storage.objects (bucket_id, name, owner, owner_id, metadata) values (''documents'', %L, auth.uid(), auth.uid()::text, ''{"size": 2048, "mimetype": "application/pdf"}'')', pg_temp.d(n) || '/fichier.pdf')) $$;
create or replace function pg_temp.disponible(n int, p_op text, p_client text, p_nom text, p_categorie text default 'devis') returns text language sql as $$
  select pg_temp.prepare(n, p_op, p_client, p_nom) || ' ' || tests.valeur(format('select public.confirmer_document(%L, null, %L, false)', pg_temp.d(n), p_categorie)) $$;
-- L'écriture de la route : colonnes permises seulement
create or replace function pg_temp.envoyer(n int, p_client text, p_a text, p_pieces int[] default '{}', p_op text default null, p_copies text default '{}', p_objet text default 'Deux biens pour votre projet', p_corps text default 'Bonjour Martin,') returns text language sql as $$
  select tests.executer(format('insert into public.emails (client_id, operation_id, destinataires, copies, objet, corps, pieces_jointes, cle_idempotence) values (%L, %L, %L, %L, %L, %L, %L, %L)',
    tests.id(p_client), case when p_op is not null then tests.id(p_op) end, p_a, p_copies, p_objet, p_corps, (select coalesce(array_agg(pg_temp.d(p)), '{}') from unnest(p_pieces) as p), pg_temp.cle(n))) $$;
create or replace function pg_temp.noter(n int, p_statut text, p_erreur text default null, p_simule boolean default false, p_reference text default null) returns text language sql as $$
  select tests.valeur(format('select public.noter_envoi_mail(%L, %L, %L, %L, %L)', pg_temp.mail(n), p_statut, p_erreur, p_simule, p_reference)) $$;
create or replace function pg_temp.voit(n int) returns text language sql as $$ select tests.compter(format('select 1 from public.emails where id = %L', pg_temp.mail(n))) $$;
create or replace function pg_temp.fil(n int) returns text language sql as $$
  select coalesce(tests.valeur(format('select string_agg(evenement, '','' order by id) from public.activites where donnees->>''email_id'' = %L', pg_temp.mail(n))), '') $$;

-- 1. Qui envoie, à qui -------------------------------------------------------------------------------------------------
select tests.se_connecter('eloise');
select is(pg_temp.envoyer(1, 'client_eloise', '{martin.exemple@example.com}', p_objet => E'  Deux biens\npour vous '), '1', 'Eloïse écrit à son client');
select is(tests.valeur(format('select concat_ws('' | '', expediteur, (utilisateur_id = auth.uid())::text, sens, statut, objet, simule::text, coalesce(envoye_le::text, ''pas parti'')) from public.emails where id = %L', pg_temp.mail(1))),
  'eloise.test@capsul-france.com | true | sortant | en_cours | Deux biens pour vous | false | pas parti', 'Expéditeur, auteur et statut posés par la base ; objet sur une ligne');
select matches(pg_temp.envoyer(1, 'client_eloise', '{martin.exemple@example.com}'), '^erreur 23505', 'La même clé ne crée pas un second mail (double clic)');
select is(pg_temp.envoyer(2, 'client_eloise', '{inconnu@example.com}'), 'erreur P0001 destinataire_inconnu', 'Un destinataire est une personne du client');
select is(pg_temp.envoyer(2, 'client_eloise', '{martin.exemple@example.com,kevin.testeville@example.com}'), 'erreur P0001 destinataire_inconnu', '… pas celle d''un autre client');
select is(pg_temp.envoyer(2, 'client_eloise', '{Martin.Exemple@example.com}'), 'erreur P0001 destinataire_inconnu', '… écrite comme dans sa fiche, en minuscules');
select matches(pg_temp.envoyer(2, 'client_eloise', '{}'), '^erreur 23514', 'Sans destinataire : refusé');
select is(pg_temp.envoyer(2, 'client_eloise', '{martin.exemple@example.com}', p_copies => '{notaire@etude.fr,quentin@capsul-france.com}'), '1', 'Les copies sont libres');
select is(pg_temp.envoyer(3, 'client_eloise', '{martin.exemple@example.com}', p_copies => '{"notaire@etude.fr, autre@etude.fr"}'), 'erreur P0001 adresse_invalide', '… une adresse à la fois');
select is(pg_temp.envoyer(3, 'client_eloise', '{martin.exemple@example.com}', p_copies => '{notaire}'), 'erreur P0001 adresse_invalide', '… bien écrite');
select is(pg_temp.envoyer(3, 'client_eloise', '{martin.exemple@example.com}', p_copies => '{notaire@etude.fr.}'), 'erreur P0001 adresse_invalide', '… sans point à la fin : Microsoft la refuserait');
select is(pg_temp.envoyer(3, 'client_eloise', '{martin.exemple@example.com}', p_copies => '{"Notaire <notaire@etude.fr>"}'), 'erreur P0001 adresse_invalide', '… sans nom devant');
select matches(pg_temp.envoyer(3, 'client_eloise', '{martin.exemple@example.com}', p_copies => (select array_agg('copie' || g || '@etude.fr')::text from generate_series(1, 10) g)), '^erreur 23514', 'Dix adresses au plus, copies comprises');
select matches(pg_temp.envoyer(3, 'client_eloise', '{martin.exemple@example.com}', p_objet => '  '), '^erreur 23514', 'Un objet est obligatoire');
select matches(pg_temp.envoyer(3, 'client_eloise', '{martin.exemple@example.com}', p_objet => repeat('x', 201)), '^erreur 23514', '… de 200 caractères au plus');
select matches(pg_temp.envoyer(3, 'client_eloise', '{martin.exemple@example.com}', p_corps => repeat('x', 20001)), '^erreur 23514', 'Texte de 20 000 caractères au plus');
select is(pg_temp.envoyer(3, 'client_quentin', '{martin.exemple@example.com}', p_op => 'operation_eloise'), '1', 'Le client est celui de l''opération, quoi que dise la requête');
select is(tests.valeur(format('select (client_id = tests.id(''client_eloise''))::text from public.emails where id = %L', pg_temp.mail(3))), 'true', '… en effet');

select tests.se_connecter('enzo');
select is(pg_temp.envoyer(4, 'client_eloise', '{martin.exemple@example.com}', p_op => 'operation_eloise'), '1', 'Enzo, intervenant, écrit au client');
select tests.se_connecter('quentin');
select matches(pg_temp.envoyer(5, 'client_eloise', '{martin.exemple@example.com}'), '^erreur 42501', 'Quentin, qui n''intervient pas, n''écrit pas au client d''Eloïse depuis Studio');
select is(pg_temp.envoyer(5, 'client_ancien', '{ancien.client@example.com}'), (select case when exists (select 1 from public.contacts where client_id = tests.id('client_ancien') and email = 'ancien.client@example.com') then '1' else 'erreur P0001 destinataire_inconnu' end), 'Client sans chargé actif : ouvert à toute l''équipe, avec les mêmes règles');
select tests.se_connecter('attente');
select matches(pg_temp.envoyer(6, 'client_eloise', '{martin.exemple@example.com}'), '^erreur 42501', 'Un compte inactif n''envoie rien');
select is(pg_temp.voit(1), '0', '… et ne lit rien');
select tests.anonyme();
select matches(tests.compter('select 1 from public.emails'), '^erreur 42501', 'Sans compte : aucun droit');

-- 2. Ce que le navigateur ne peut pas forger ----------------------------------------------------------------------------
select tests.se_connecter('eloise');
select matches(tests.executer(format('insert into public.emails (client_id, destinataires, objet, corps, cle_idempotence, statut) values (%L, ''{martin.exemple@example.com}'', ''x'', ''x'', %L, ''envoye'')', tests.id('client_eloise'), pg_temp.cle(90))), '^erreur 42501', 'Le statut ne s''écrit pas depuis l''application');
select matches(tests.executer(format('insert into public.emails (client_id, destinataires, objet, corps, cle_idempotence, utilisateur_id) values (%L, ''{martin.exemple@example.com}'', ''x'', ''x'', %L, tests.uid(''lucas''))', tests.id('client_eloise'), pg_temp.cle(90))), '^erreur 42501', '… ni l''auteur');
select matches(tests.executer(format('insert into public.emails (client_id, destinataires, objet, corps, cle_idempotence, expediteur) values (%L, ''{martin.exemple@example.com}'', ''x'', ''x'', %L, ''lucas@capsul-france.com'')', tests.id('client_eloise'), pg_temp.cle(90))), '^erreur 42501', '… ni l''expéditeur');
select matches(tests.executer(format('update public.emails set objet = ''autre'' where id = %L', pg_temp.mail(1))), '^erreur 42501', 'Un mail ne se modifie pas');
select matches(tests.executer(format('delete from public.emails where id = %L', pg_temp.mail(1))), '^erreur 42501', '… ni ne s''efface');
select matches(tests.valeur(format('select public.noter_envoi_mail(%L, ''envoye'', null, false, null)', pg_temp.mail(1))), '^erreur 42501', 'Personne ne note un envoi depuis l''application');
select matches(tests.executer(format('update public.documents set email_id = %L', pg_temp.mail(1))), '^erreur 42501', '… ni ne rattache un document à un mail');

-- 3. Pièces jointes -------------------------------------------------------------------------------------------------------
select is(pg_temp.disponible(1, 'operation_eloise', 'client_eloise', 'Devis.pdf'), '1 1 true', 'Un devis au dossier');
select is(pg_temp.disponible(2, 'operation_eloise', 'client_eloise', 'Accord.pdf', 'financement'), '1 1 true', '… et une pièce de financement, confidentielle');
select tests.se_connecter('quentin');
select is(pg_temp.disponible(3, null, 'client_quentin', 'Offre de Quentin.pdf'), '1 1 true', '… et une offre chez un autre client');
select tests.se_connecter('eloise');
select is(pg_temp.envoyer(10, 'client_eloise', '{martin.exemple@example.com}', '{2,1}'), '1', 'Eloïse joint les deux siennes');
select is(tests.valeur(format('select array_to_string(pieces_noms, '','') from public.emails where id = %L', pg_temp.mail(10))), 'Accord.pdf,Devis.pdf', 'Leurs noms restent avec le mail, dans l''ordre');
select is(pg_temp.envoyer(11, 'client_eloise', '{martin.exemple@example.com}', '{3}'), 'erreur P0001 piece_jointe_invalide', 'La pièce d''un autre client ne se joint pas');
select is(pg_temp.envoyer(11, 'client_eloise', '{martin.exemple@example.com}', '{1,99}'), 'erreur P0001 piece_jointe_invalide', '… ni une pièce inconnue');
select is(pg_temp.envoyer(11, 'client_eloise', '{martin.exemple@example.com}', '{1,1}'), 'erreur P0001 piece_jointe_invalide', '… ni deux fois la même');
select tests.se_connecter('enzo');
select is(pg_temp.envoyer(11, 'client_eloise', '{martin.exemple@example.com}', '{2}'), 'erreur P0001 piece_jointe_invalide', 'Enzo ne joint pas une pièce confidentielle qu''il ne peut pas lire');
select is(pg_temp.envoyer(11, 'client_eloise', '{martin.exemple@example.com}', '{1}'), '1', '… mais le devis, oui');
select tests.se_connecter('eloise');
select is(tests.executer(format('update public.documents set supprime_le = now() where id = %L', pg_temp.d(1))), '1', 'Le devis part à la corbeille…');
select is(pg_temp.envoyer(12, 'client_eloise', '{martin.exemple@example.com}', '{1}'), 'erreur P0001 piece_jointe_invalide', '… et ne se joint plus');
select is(tests.executer(format('update public.documents set supprime_le = null where id = %L', pg_temp.d(1))), '1', 'Repris');

-- 4. Fiche préparée, envoyée, gardée ----------------------------------------------------------------------------------------
select tests.revenir();
update public.projects set client_id = tests.id('client_eloise') where id = tests.id('fiche_eloise');
select tests.se_connecter('eloise');
select is(pg_temp.prepare(20, null, 'client_eloise', 'Fiche 14 rue de Courcelles.pdf', 'fiche_eloise'), '1 1', 'Eloïse prépare une fiche de son client');
select matches(pg_temp.prepare(21, null, 'client_eloise', 'Fiche.pdf', 'fiche_quentin'), '^erreur 42501', '… pas la fiche d''un autre client');
select matches(pg_temp.prepare(21, null, 'client_eloise', 'Fiche.pdf', 'fiche_eloise', repeat('v', 2001)), '^erreur 23514', '… ni une version démesurée');
select matches(tests.executer(format('update public.documents set fiche_version = ''v2'' where id = %L', pg_temp.d(20))), '^erreur 42501', 'La version de la fiche ne se corrige pas après coup');
select is(tests.compter(format('select 1 from storage.objects where bucket_id = ''documents'' and name = %L', pg_temp.d(20) || '/fichier.pdf')), '1', 'Elle peut l''ouvrir avant l''envoi');
select tests.se_connecter('lucas');
select is(tests.compter(format('select 1 from public.documents where id = %L', pg_temp.d(20))) || ' ' || tests.compter(format('select 1 from storage.objects where bucket_id = ''documents'' and name = %L', pg_temp.d(20) || '/fichier.pdf')), '0 0', '… elle seule');
select tests.se_connecter('quentin');
select is(tests.executer($$insert into public.operation_membres (operation_id, user_id, role) values (tests.id('operation_eloise'), auth.uid(), 'suivi')$$), '1', 'Quentin rejoint l''opération');
select is(pg_temp.envoyer(20, 'client_eloise', '{martin.exemple@example.com}', '{20}'), 'erreur P0001 piece_jointe_invalide', '… et ne joint pas une fiche préparée par Eloïse');
select tests.se_connecter('eloise');
select is(pg_temp.envoyer(20, 'client_eloise', '{martin.exemple@example.com}', '{20,1}'), '1', 'Eloïse l''envoie, avec le devis');
select is(tests.valeur(format('select concat_ws('' | '', statut, (email_id = %L)::text) from public.documents where id = %L', pg_temp.mail(20), pg_temp.d(20))), 'televersement | true', 'Rattachée au mail, encore en attente');
select is(tests.valeur(format('select coalesce(email_id::text, ''aucun'') from public.documents where id = %L', pg_temp.d(1))), 'aucun', 'Le devis, déjà au dossier, reste ce qu''il est');
select is(pg_temp.fil(20), '', 'Rien dans le fil tant que le mail n''est pas parti');
select is(tests.valeur(format('select string_agg(concat_ws('' '', (fiche_id = tests.id(''fiche_eloise''))::text, fiche_version), '','') from public.documents where email_id = %L', pg_temp.mail(20))), 'true v1', '… mais Eloïse sait quelle version de la fiche il porte');

select tests.service();
select is(pg_temp.noter(20, 'echec', 'delai'), 'echec', 'Microsoft refuse : échec noté');
select tests.se_connecter('eloise');
select is(tests.valeur(format('select public.trancher_envoi_mail(%L, true)', pg_temp.mail(20))), 'echec', '… que personne ne peut dire parti');
select tests.service();
select is(pg_temp.fil(20), '', '… rien dans le fil');
select tests.se_connecter('eloise');
select is(tests.valeur(format('select concat_ws('' | '', statut, erreur) from public.emails where id = %L', pg_temp.mail(20))), 'echec | delai', 'Eloïse lit l''échec');
select is(pg_temp.envoyer(21, 'client_eloise', '{martin.exemple@example.com}', '{20,1}'), '1', 'Nouvel essai, avec les mêmes pièces');
select is(tests.valeur(format('select (email_id = %L)::text from public.documents where id = %L', pg_temp.mail(21), pg_temp.d(20))), 'true', '… la fiche suit');
select tests.service();
select is(pg_temp.noter(21, 'envoye', null, false, 'demande-1'), 'envoye', 'Cette fois il est parti');
select is(pg_temp.noter(21, 'echec', 'trop tard'), 'envoye', 'Un mail parti le reste');
select is(pg_temp.noter(21, 'envoye', null, true, 'autre'), 'envoye', '… et le noter deux fois ne change rien');
select tests.se_connecter('eloise');
select is(tests.valeur(format('select concat_ws('' | '', statut, coalesce(erreur, ''sans erreur''), simule::text, reference_microsoft, (envoye_le is not null)::text) from public.emails where id = %L', pg_temp.mail(21))), 'envoye | sans erreur | false | demande-1 | true', 'Résultat gardé');
select is(tests.valeur(format('select concat_ws('' | '', statut, taille_octets, (fiche_id = tests.id(''fiche_eloise''))::text) from public.documents where id = %L', pg_temp.d(20))), 'disponible | 2048 | true', 'La fiche est gardée au dossier, telle qu''envoyée');
select is(pg_temp.fil(21), 'email_envoye', 'Un seul événement dans le fil');
select is(tests.valeur(format('select concat_ws('' | '', (auteur_id = tests.uid(''eloise''))::text, (client_id = tests.id(''client_eloise''))::text, donnees::text) from public.activites where donnees->>''email_id'' = %L', pg_temp.mail(21))), format('true | true | {"email_id": "%s"}', pg_temp.mail(21)), '… au nom d''Eloïse, sans objet, destinataire ni pièce');
select is(tests.compter(format('select 1 from public.activites where evenement = ''document_ajoute'' and donnees->>''document_id'' = %L', pg_temp.d(20))), '0', '… et pas de « document ajouté » en plus');
select tests.revenir();
select is(tests.compter('select 1 from public.notifications where created_at = now() and type not in (''rejoint'', ''taches_etape'')'), '0', 'Aucune notification pour un mail');
select is(tests.executer(format('delete from public.projects where id = %L', tests.id('fiche_eloise'))), '1', 'La fiche d''analyse est supprimée plus tard…');
select is(tests.valeur(format('select concat_ws('' | '', statut, coalesce(fiche_id::text, ''sans fiche'')) from public.documents where id = %L', pg_temp.d(20))), 'disponible | sans fiche', '… le PDF envoyé reste');

-- 5. Qui lit -----------------------------------------------------------------------------------------------------------------
select tests.se_connecter('alvin');
select is(pg_temp.voit(21), '1', 'Les admins lisent un mail envoyé');
select tests.se_connecter('quentin');
select is(pg_temp.voit(21), '0', 'Quentin, membre de l''opération sans en être référent, ne le lit pas');
select is(pg_temp.fil(21), 'email_envoye', '… il voit seulement qu''un mail est parti');
select tests.se_connecter('enzo');
select is(pg_temp.voit(21), '0', 'Enzo non plus');
select is(pg_temp.voit(4) || pg_temp.voit(11), '11', '… mais lit les siens');
select tests.se_connecter('eloise');
select is(pg_temp.voit(4), '1', 'La chargée lit le mail d''Enzo à son client');
select tests.revenir();
insert into public.operations (client_id, adresse, charge_id, nature) values (tests.id('client_eloise'), '20 rue du Second Référent', tests.uid('quentin'), 'locatif');
select tests.se_connecter('quentin');
select is(pg_temp.voit(21), '1', 'Référent d''une autre opération du client, Quentin le lit');
select tests.revenir();
update public.operations set charge_id = tests.uid('eloise') where adresse = '20 rue du Second Référent';
update public.users set actif = false where id = tests.uid('eloise');
select tests.se_connecter('eloise');
select is(pg_temp.voit(21), '0', 'Un compte désactivé ne lit plus ses propres mails');
select tests.revenir();
update public.users set actif = true where id = tests.uid('eloise');

-- 6. Envoi incertain -----------------------------------------------------------------------------------------------------------
select tests.se_connecter('eloise');
select is(pg_temp.prepare(30, null, 'client_eloise', 'Fiche incertaine.pdf'), '1 1', 'Une fiche préparée');
select is(pg_temp.envoyer(30, 'client_eloise', '{martin.exemple@example.com}', '{30}', p_objet => 'Incertain') || pg_temp.envoyer(31, 'client_eloise', '{martin.exemple@example.com}', p_objet => 'Non parti') || pg_temp.envoyer(32, 'client_eloise', '{martin.exemple@example.com}', p_objet => 'En cours'), '111', 'Trois mails');
select tests.service();
select is(pg_temp.noter(30, 'incertain', 'delai') || ' ' || pg_temp.noter(31, 'incertain', 'coupure'), 'incertain incertain', 'Microsoft n''a pas répondu');
select tests.se_connecter('eloise');
select is(pg_temp.envoyer(34, 'client_eloise', '{martin.exemple@example.com}', '{30}'), 'erreur P0001 piece_jointe_invalide', 'Sa fiche, peut-être partie, n''en suit pas un autre');
select tests.revenir();
set local capsul.reprise = 'on';
update public.documents set created_at = now() - interval '3 days' where id = pg_temp.d(30);
set local capsul.reprise = 'off';
select is(tests.compter(format('select 1 from public.documents_a_purger(1000) as a where a.id = %L', pg_temp.d(30))), '0', 'Ses pièces ne s''effacent pas au bout d''un jour');
select tests.se_connecter('alvin');
select is(tests.valeur(format('select public.trancher_envoi_mail(%L, true)', pg_temp.mail(30))), 'erreur P0001 mail_introuvable', 'Seul l''auteur dit s''il est parti, pas même un admin');
select tests.se_connecter('eloise');
select is(tests.valeur(format('select public.trancher_envoi_mail(%L, true)', pg_temp.mail(30))), 'envoye', 'Eloïse l''a retrouvé dans ses éléments envoyés');
select is(pg_temp.fil(30), 'email_envoye', '… il entre dans le fil');
select is(tests.valeur(format('select statut from public.documents where id = %L', pg_temp.d(30))), 'disponible', '… et sa fiche au dossier');
select is(tests.valeur(format('select public.trancher_envoi_mail(%L, false)', pg_temp.mail(30))), 'envoye', 'Elle ne peut plus dire le contraire');
select is(tests.valeur(format('select public.trancher_envoi_mail(%L, false)', pg_temp.mail(31))), 'incertain', 'L''autre n''y est pas : trop tôt pour le dire, il peut encore y arriver');
select tests.revenir();
update public.emails set created_at = now() - interval '3 minutes' where id = pg_temp.mail(31);
select tests.se_connecter('eloise');
select is(tests.valeur(format('select public.trancher_envoi_mail(%L, false)', pg_temp.mail(31))), 'echec', '… deux minutes plus tard, il n''est pas parti');
select is(pg_temp.fil(31), '', '… rien dans le fil');
select is(tests.valeur(format('select public.trancher_envoi_mail(%L, true)', pg_temp.mail(31))) || ' ' || pg_temp.fil(31), 'envoye email_envoye', 'Il apparaît une minute plus tard dans Outlook : elle se reprend');
select is(tests.valeur(format('select public.trancher_envoi_mail(%L, true)', pg_temp.mail(32))), 'en_cours', 'Un envoi tout juste lancé attend sa réponse');
select tests.revenir();
update public.emails set created_at = now() - interval '3 minutes' where id = pg_temp.mail(32);
select tests.se_connecter('eloise');
select is(tests.valeur(format('select public.trancher_envoi_mail(%L, false)', pg_temp.mail(32))), 'echec', '… sauf si elle n''est jamais venue');
select tests.service();
select is(pg_temp.noter(32, 'envoye', null, true), 'envoye', 'Réponse arrivée après coup : parti, finalement');
select is(tests.valeur(format('select donnees->>''simule'' from public.activites where donnees->>''email_id'' = %L', pg_temp.mail(32))), 'true', 'Un envoi simulé se dit dans le fil');
select is(pg_temp.noter(1, 'perdu'), 'erreur P0001 statut_invalide', 'Statut inconnu : refusé');
select is(tests.valeur(format('select public.noter_envoi_mail(%L, ''envoye'', null, false, null)', pg_temp.cle(99))), 'erreur P0001 mail_introuvable', 'Mail inconnu : refusé');
select matches(tests.executer(format('insert into public.emails (client_id, destinataires, objet, corps, cle_idempotence) values (%L, ''{martin.exemple@example.com}'', ''x'', ''x'', %L)', tests.id('client_eloise'), pg_temp.cle(95))), '^erreur 42501', 'La clé de service n''envoie pas au nom de quelqu''un');

-- Envoi abandonné : la fiche préparée s'efface après 24 heures, comme tout envoi jamais confirmé
select tests.se_connecter('eloise');
select is(pg_temp.prepare(33, null, 'client_eloise', 'Fiche abandonnée.pdf'), '1 1', 'Une fiche préparée, puis la fenêtre fermée');
select tests.revenir();
set local capsul.reprise = 'on';
update public.documents set created_at = now() - interval '25 hours' where id = pg_temp.d(33);
set local capsul.reprise = 'off';
select is(tests.compter(format('select 1 from public.documents_a_purger(1000) as a where a.id = %L', pg_temp.d(33))), '1', 'Le lendemain, elle est à effacer');

-- 7. Limite par heure -----------------------------------------------------------------------------------------------------------
select tests.se_connecter('quentin');
select is((select count(*) from generate_series(200, 229) g where pg_temp.envoyer(g, 'client_quentin', '{kevin.testeville@example.com}') = '1')::int
  + (select count(*) from public.emails where utilisateur_id = tests.uid('quentin') and cle_idempotence < pg_temp.cle(200))::int, 30, 'Trente mails dans l''heure…');
select is(pg_temp.envoyer(230, 'client_quentin', '{kevin.testeville@example.com}'), 'erreur P0001 trop_d_envois', '… pas un de plus');
select tests.revenir();
update public.emails set created_at = now() - interval '61 minutes' where utilisateur_id = tests.uid('quentin');
select tests.se_connecter('quentin');
select is(pg_temp.envoyer(230, 'client_quentin', '{kevin.testeville@example.com}'), '1', 'Une heure plus tard, oui');

-- 8. Pannes du lundi --------------------------------------------------------------------------------------------------------------
select tests.revenir();
delete from public.documents where email_id is not null;
delete from public.emails;
select tests.se_connecter('alvin');
select is(tests.valeur('select mails_clients::text from public.pannes_du_matin()'), '0', 'Aucun mail en panne');
select tests.se_connecter('eloise');
select is(pg_temp.envoyer(40, 'client_eloise', '{martin.exemple@example.com}', p_objet => 'A') || pg_temp.envoyer(41, 'client_eloise', '{martin.exemple@example.com}', p_objet => 'B') || pg_temp.envoyer(42, 'client_eloise', '{martin.exemple@example.com}', p_objet => 'C'), '111', 'Trois mails');
select tests.service();
select is(pg_temp.noter(40, 'echec', 'refus') || pg_temp.noter(41, 'incertain', 'delai'), 'echecincertain', 'Un refus, un incertain, un en cours');
select is(tests.valeur('select mails_clients::text from public.pannes_du_matin()'), '2', 'Deux en panne (la clé de service les compte)');
select tests.revenir();
update public.emails set created_at = now() - interval '11 minutes';
select tests.se_connecter('alvin');
select is(tests.valeur('select mails_clients::text from public.pannes_du_matin()'), '3', 'Trois quand la réponse n''est jamais venue');
select tests.se_connecter('eloise');
select is(pg_temp.envoyer(43, 'client_eloise', '{martin.exemple@example.com}', p_objet => 'A'), '1', 'Eloïse renvoie le premier');
select tests.service();
select is(pg_temp.noter(43, 'envoye'), 'envoye', '… qui part');
select is(tests.valeur('select mails_clients::text from public.pannes_du_matin()'), '2', '… et ne compte plus');
select tests.se_connecter('eloise');
select matches(tests.valeur('select mails_clients::text from public.pannes_du_matin()'), '^erreur 42501', 'Réservé aux admins');

-- 9. Modèles et signature de chacun ----------------------------------------------------------------------------------------------
select tests.se_connecter('eloise');
select is(tests.executer($$insert into public.modeles_mails (base, nom, objet, corps) values ('proposition', 'Proposition de biens', 'Des biens pour vous', 'Bonjour [prénoms],')$$), '1', 'Eloïse garde sa version d''un modèle de base');
select matches(tests.executer($$insert into public.modeles_mails (base, nom, corps) values ('proposition', 'Autre', 'x')$$), '^erreur 23505', '… une seule par modèle de base');
select is(tests.executer($$insert into public.modeles_mails (nom, corps) values ('Visite', 'Bonjour,'), ('Relance', 'Bonjour,')$$), '2', '… et autant de modèles à elle qu''elle veut');
select matches(tests.executer($$insert into public.modeles_mails (base, nom, corps) values ('autre', 'x', 'x')$$), '^erreur 23514', 'Une base inconnue est refusée');
select matches(tests.executer($$insert into public.modeles_mails (nom, corps) values ('x', '  ')$$), '^erreur 23514', 'Un modèle vide aussi');
select matches(tests.executer($$insert into public.modeles_mails (user_id, nom, corps) values (tests.uid('enzo'), 'x', 'x')$$), '^erreur 42501', 'On n''écrit pas le modèle d''un autre');
select is(tests.executer($$insert into public.modeles_mails (user_id, nom, corps) values (tests.uid('eloise'), 'Nommé', 'x')$$), '1', '… ni par mégarde : l''écran dit pour qui il écrit');
select is(tests.executer($$insert into public.signatures_mails (type_mime, contenu, largeur, hauteur) values ('image/png', repeat('A', 400), 520, 140)$$), '1', 'Elle pose sa signature');
select matches(tests.executer($$update public.signatures_mails set contenu = '<svg onload=alert(1)>' || repeat('A', 100)$$), '^erreur 23514', '… une image, rien d''autre');
select tests.se_connecter('lucas');
select is(tests.compter('select 1 from public.modeles_mails') || tests.compter('select 1 from public.signatures_mails'), '00', 'Personne d''autre ne les voit, admins compris');
select is(tests.executer('update public.modeles_mails set corps = ''x''') || tests.executer('delete from public.modeles_mails') || tests.executer('delete from public.signatures_mails'), '000', '… ni n''y touche');
select tests.se_connecter('eloise');
select is(tests.executer($$update public.modeles_mails set corps = 'Bonjour [prénoms], bis' where base = 'proposition'$$), '1', 'Elle corrige le sien');
select matches(tests.executer($$update public.modeles_mails set user_id = tests.uid('enzo') where base = 'proposition'$$), '^erreur 42501', '… sans le donner à un autre');
select is(tests.executer($$delete from public.modeles_mails where base = 'proposition'$$), '1', '… ou revient au texte de base');
select is(tests.executer('delete from public.signatures_mails'), '1', '… et retire sa signature');
select tests.se_connecter('attente');
select matches(tests.executer($$insert into public.modeles_mails (nom, corps) values ('x', 'x')$$), '^erreur 42501', 'Un compte inactif n''en a pas');

-- 10. Fusion de deux clients : les mails suivent, sans rien ajouter au fil -------------------------------------------------------------
select tests.se_connecter('eloise');
select is(pg_temp.envoyer(50, 'client_eloise', '{martin.exemple@example.com}', p_op => 'operation_eloise'), '1', 'Un mail d''opération');
select tests.se_connecter('alvin');
select is(tests.valeur($$select public.fusionner_clients(tests.id('client_eloise'), tests.id('client_sans'))$$), '', 'Le client est fusionné avec un doublon');
select tests.revenir();
select is((select string_agg(distinct (client_id = tests.id('client_sans'))::text, ',') || ' ' || count(*) from public.emails), 'true 5', 'Tous ses mails suivent, ceux de ses opérations compris');
select is(pg_temp.fil(43), 'email_envoye', '… avec leur ligne du fil, une seule fois');

select * from finish();
rollback;
