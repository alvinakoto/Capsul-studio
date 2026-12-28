-- 22. Documents (migration v2_documents, sprint 5) : dépôt en trois temps, confidentialité, renommage et rangement,
-- corbeille, effacement définitif, fil sans nom de fichier, stockage privé, fusion et rattachement, reprise de Notion.
-- Sources : spécification sections 2.5, 5 et 7 (droits et cas négatifs), critères de recette du sprint 5 (section 11),
-- plan validé le 28 décembre 2026 (docs/v2/sprint-5/README.md).
-- Jeu de test : operation_eloise (client_eloise, chargée et référente eloise, enzo en déco, donc intervenant).
-- Quentin n'intervient pas sur ce client ; alvin et lucas sont admins ; attente est inactif.
begin;
set local client_min_messages = warning;
select plan(118);

create or replace function pg_temp.d(n int) returns uuid language sql immutable as $$ select ('1c000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;
-- Une ligne en attente, comme l'écrit le navigateur ; puis son fichier, comme l'écrit le service Storage
create or replace function pg_temp.ligne(n int, p_op text, p_client text, p_categorie text, p_nom text default 'Devis.pdf') returns text language sql as $$
  select tests.executer(format('insert into public.documents (id, client_id, operation_id, categorie, nom, storage_path, type_mime, taille_octets) values (%L, %L, %L, %L, %L, %L, ''application/pdf'', 1000)',
    pg_temp.d(n), tests.id(p_client), case when p_op is not null then tests.id(p_op) end, p_categorie, p_nom, pg_temp.d(n) || '/fichier.pdf')) $$;
create or replace function pg_temp.fichier(n int, p_chemin text default null) returns text language sql as $$
  select tests.executer(format('insert into storage.objects (bucket_id, name, owner, owner_id, metadata) values (''documents'', %L, auth.uid(), auth.uid()::text, ''{"size": 2048, "mimetype": "application/pdf"}'')',
    coalesce(p_chemin, pg_temp.d(n) || '/fichier.pdf'))) $$;
create or replace function pg_temp.confirmer(n int, p_categorie text default null, p_nom text default null, p_confidentiel boolean default null) returns text language sql as $$
  select tests.valeur(format('select public.confirmer_document(%L, %L, %L, %L)', pg_temp.d(n), p_nom, p_categorie, p_confidentiel)) $$;
create or replace function pg_temp.deposer(n int, p_op text, p_client text, p_categorie text, p_nom text default 'Devis.pdf') returns text language sql as $$
  select pg_temp.ligne(n, p_op, p_client, p_categorie, p_nom) || ' ' || pg_temp.fichier(n) || ' ' || pg_temp.confirmer(n) $$;
create or replace function pg_temp.voit(n int) returns text language sql as $$
  select tests.compter(format('select 1 from public.documents where id = %L', pg_temp.d(n))) || ' ' ||
         tests.compter(format('select 1 from storage.objects where bucket_id = ''documents'' and name like %L', pg_temp.d(n) || '/%')) $$;
create or replace function pg_temp.fil(n int) returns text language sql as $$
  select coalesce(tests.valeur(format('select string_agg(evenement, '','' order by id) from public.activites where donnees->>''document_id'' = %L', pg_temp.d(n))), '') $$;

-- 1. Bucket -----------------------------------------------------------------------------------------------------------
select is(tests.valeur($$select public::text || ' ' || file_size_limit || ' ' || cardinality(allowed_mime_types) from storage.buckets where id = 'documents'$$),
  'false 52428800 8', 'Bucket documents : privé, 50 Mo, 8 types de fichiers');
select is(tests.compter($$select 1 from storage.buckets where id = 'documents' and allowed_mime_types && array['text/html', 'image/svg+xml', 'application/zip']$$), '0',
  '… sans page web, SVG ni archive');

-- 2. Dépôt en trois temps -----------------------------------------------------------------------------------------------
select tests.se_connecter('quentin');
select is(pg_temp.ligne(1, 'operation_eloise', 'client_quentin', 'devis', E'  Devis\nplomberie.pdf '), '1', 'Quentin, qui n''intervient pas, dépose un devis sur l''opération d''Eloïse');
select is(tests.valeur(format('select nom || '' | '' || statut || '' | '' || (client_id = tests.id(''client_eloise''))::text || '' | '' || (ajoute_par = auth.uid())::text from public.documents where id = %L', pg_temp.d(1))),
  'Devis plomberie.pdf | televersement | true | true', 'Nom nettoyé, en attente, client lu dans l''opération, auteur posé par la base');
select is(pg_temp.confirmer(1), 'erreur P0001 fichier_absent', 'Rien à confirmer tant que le fichier n''est pas arrivé');
select matches(pg_temp.fichier(1, pg_temp.d(1) || '/autre.pdf'), '^erreur 42501', 'Un fichier ne se dépose qu''au chemin annoncé');
select matches(pg_temp.fichier(1, 'ailleurs/fichier.pdf'), '^erreur 42501', '… jamais ailleurs dans le bucket');
select tests.se_connecter('eloise');
select is(pg_temp.voit(1), '0 0', 'Un envoi en cours n''est visible que de son auteur (la référente ne le voit pas)');
select matches(pg_temp.fichier(1), '^erreur 42501', 'Personne d''autre ne dépose le fichier d''une ligne en attente');
select is(pg_temp.confirmer(1), 'erreur P0001 document_introuvable', '… ni ne la confirme');
select tests.se_connecter('alvin');
select is(pg_temp.voit(1), '0 0', '… pas même un admin');
select tests.se_connecter('quentin');
select is(pg_temp.fichier(1), '1', 'Quentin envoie le fichier au bon chemin');
select is(pg_temp.fil(1), '', 'Rien dans le fil avant la confirmation');
select is(pg_temp.confirmer(1, 'devis', 'Devis plomberie signé.pdf', false), 'true', 'Confirmation : le document est disponible, et Quentin peut le lire');
select is(tests.valeur(format('select nom || '' | '' || statut || '' | '' || taille_octets || '' | '' || type_mime || '' | '' || confidentiel::text from public.documents where id = %L', pg_temp.d(1))),
  'Devis plomberie signé.pdf | disponible | 2048 | application/pdf | false', 'Nom définitif, taille et type relevés dans le stockage');
select is(pg_temp.confirmer(1), 'true', 'Confirmer une seconde fois ne fait rien');
select is(pg_temp.fil(1), 'document_ajoute', 'Un seul événement dans le fil');
select is(pg_temp.deposer(6, 'operation_eloise', 'client_eloise', 'offre', 'Accord.pdf'), '1 1 true', 'Une pièce déposée comme une offre, dont la confirmation n''est jamais revenue');
select is(pg_temp.confirmer(6, 'financement', 'Accord de prêt.pdf'), 'false', 'Rejouée avec le bon type : elle devient confidentielle, et Quentin apprend qu''il ne la verra plus');
select is(pg_temp.confirmer(6, 'devis', null, false), 'false', 'Rejouée encore : le type change…');
select is(pg_temp.voit(6), '0 0', '… et Quentin ne la lit plus');
select tests.revenir();
select is((select nom || ' | ' || categorie || ' | ' || confidentiel::text from public.documents where id = pg_temp.d(6)), 'Accord de prêt.pdf | devis | true', '… jamais la confidentialité');
set local capsul.reprise = 'on';
update public.documents set created_at = now() - interval '25 hours' where id = pg_temp.d(6);
set local capsul.reprise = 'off';
select tests.se_connecter('quentin');
select is(pg_temp.confirmer(6, 'plan', 'Autre.pdf'), 'false', 'Un jour plus tard…');
select tests.revenir();
select is((select nom || ' | ' || categorie from public.documents where id = pg_temp.d(6)), 'Accord de prêt.pdf | devis', '… rejouer ne change plus rien');
select is(pg_temp.fil(6), 'document_ajoute', '… et un seul événement, toujours');
delete from public.activites where donnees->>'document_id' = pg_temp.d(6)::text;
delete from public.documents where id = pg_temp.d(6);
select tests.se_connecter('quentin');
select is(tests.valeur(format('select (donnees::text like ''%%plomberie%%'')::text || '' '' || (donnees->>''categorie'') || '' '' || (auteur_id = auth.uid())::text || '' '' || (operation_id = tests.id(''operation_eloise''))::text from public.activites where donnees->>''document_id'' = %L', pg_temp.d(1))),
  'false devis true true', '… sans le nom du fichier, avec la catégorie, l''auteur et l''opération');
select is(tests.compter($$select 1 from public.notifications where destinataire_id = tests.uid('eloise') and type not in ('mention', 'commentaire', 'taches_etape', 'tache_attribuee', 'etape', 'rejoint')$$), '0', 'Aucune notification pour un document');
select tests.revenir();
select is(tests.compter($$select 1 from public.notifications where created_at = now() and donnees::text like '%document%'$$), '0', '… pour personne');
select tests.se_connecter('enzo');
select is(pg_temp.voit(1), '1 1', 'Toute l''équipe lit un devis et son fichier');

-- Ce que le navigateur ne peut pas forger
select tests.se_connecter('quentin');
select matches(tests.executer(format('insert into public.documents (id, client_id, categorie, nom, storage_path, statut) values (%L, %L, ''devis'', ''x.pdf'', %L, ''disponible'')', pg_temp.d(90), tests.id('client_eloise'), pg_temp.d(90) || '/x.pdf')),
  '^erreur 42501', 'Le statut ne s''écrit pas depuis l''application');
select matches(tests.executer(format('insert into public.documents (id, client_id, categorie, nom, storage_path, ajoute_par) values (%L, %L, ''devis'', ''x.pdf'', %L, tests.uid(''eloise''))', pg_temp.d(90), tests.id('client_eloise'), pg_temp.d(90) || '/x.pdf')),
  '^erreur 42501', '… ni l''auteur');
select matches(tests.executer(format('update public.documents set statut = ''televersement'' where id = %L', pg_temp.d(1))), '^erreur 42501', '… ni en modification');
select matches(tests.executer(format('update public.documents set storage_path = %L where id = %L', pg_temp.d(1) || '/y.pdf', pg_temp.d(1))), '^erreur 42501', 'Le chemin du fichier ne change pas');
select matches(tests.executer(format('delete from public.documents where id = %L', pg_temp.d(1))), '^erreur 42501', 'Personne n''efface une ligne');
select is(tests.executer(format('delete from storage.objects where bucket_id = ''documents'' and name = %L', pg_temp.d(1) || '/fichier.pdf')), '0', '… ni un fichier, depuis le navigateur');
select is(tests.executer(format('update storage.objects set name = %L where bucket_id = ''documents''', pg_temp.d(1) || '/z.pdf')), '0', '… ni ne remplace un fichier');
select matches(tests.executer(format('insert into public.documents (id, client_id, categorie, nom, storage_path) values (%L, %L, ''devis'', ''x.pdf'', %L)', pg_temp.d(90), tests.id('client_eloise'), pg_temp.d(91) || '/x.pdf')),
  '^erreur 23514', 'Le chemin commence par l''identifiant du document');
select matches(tests.executer(format('insert into public.documents (id, client_id, categorie, nom, storage_path) values (%L, %L, ''devis'', ''x.pdf'', %L)', pg_temp.d(90), tests.id('client_eloise'), pg_temp.d(90) || '/../secret.pdf')),
  '^erreur 23514', '… sans remonter ailleurs');
select matches(tests.executer(format('insert into public.documents (id, client_id, categorie, nom, storage_path) values (%L, %L, ''devis'', ''x.pdf'', %L)', pg_temp.d(90), tests.id('client_eloise'), pg_temp.d(90) || '/devis signé.pdf')),
  '^erreur 23514', '… sans accent ni espace');
select matches(tests.executer(format('insert into public.documents (id, client_id, categorie, nom, storage_path, taille_octets) values (%L, %L, ''devis'', ''x.pdf'', %L, 52428801)', pg_temp.d(90), tests.id('client_eloise'), pg_temp.d(90) || '/x.pdf')),
  '^erreur 23514', 'Plus de 50 Mo : refusé');
select is(tests.executer(format('insert into public.documents (id, client_id, categorie, nom, storage_path, taille_octets) values (%L, %L, ''devis'', ''x.pdf'', %L, 52428800)', pg_temp.d(90), tests.id('client_eloise'), pg_temp.d(90) || '/x.pdf')),
  '1', '50 Mo tout juste : accepté');

-- Comptes sans accès
select tests.se_connecter('attente');
select is(pg_temp.voit(1), '0 0', 'Un compte inactif ne lit aucun document ni fichier');
select matches(pg_temp.ligne(91, 'operation_eloise', 'client_eloise', 'devis'), '^erreur 42501', '… n''en dépose pas');
select matches(pg_temp.confirmer(1), '^erreur 42501 acces_refuse', '… et ne confirme rien');
select tests.anonyme();
select matches(tests.compter($$select 1 from public.documents$$), '^erreur 42501', 'Sans compte : aucun droit sur documents');
select is(tests.compter($$select 1 from storage.objects where bucket_id = 'documents'$$), '0', '… ni sur les fichiers du bucket');
select matches(tests.valeur(format('select public.confirmer_document(%L, null, null, null)', pg_temp.d(1))), '^erreur 42501', '… ni sur confirmer_document');

-- 3. Pièces confidentielles ---------------------------------------------------------------------------------------------
select tests.se_connecter('eloise');
select is(pg_temp.deposer(2, 'operation_eloise', 'client_eloise', 'financement', 'Accord de prêt.pdf'), '1 1 true', 'Eloïse dépose un accord de prêt');
select is(pg_temp.deposer(3, 'operation_eloise', 'client_eloise', 'fiche_renseignements', 'Fiche de renseignements.pdf'), '1 1 true', '… et la fiche de renseignements');
select is(tests.valeur(format('select string_agg(categorie || '':'' || confidentiel::text || '':'' || (operation_id is null)::text, '' '' order by categorie) from public.documents where id in (%L, %L)', pg_temp.d(2), pg_temp.d(3))),
  'fiche_renseignements:true:true financement:true:false', 'Confidentielles d''office ; la fiche de renseignements est rangée au niveau du client');
select is(tests.executer(format('update public.documents set confidentiel = false where id = %L', pg_temp.d(2))), '1', 'Vouloir la rendre visible sans changer sa catégorie…');
select is(tests.valeur(format('select confidentiel::text from public.documents where id = %L', pg_temp.d(2))), 'true', '… ne change rien');
select is(pg_temp.voit(2), '1 1', 'La chargée du client la lit');
select tests.se_connecter('lucas');
select is(pg_temp.voit(2) || ' / ' || pg_temp.voit(3), '1 1 / 1 1', 'Les admins aussi');
select tests.se_connecter('enzo');
select is(pg_temp.voit(2) || ' / ' || pg_temp.voit(3), '0 0 / 0 0', 'Enzo intervient sur l''opération, et ne lit ni la ligne ni le fichier');
select is(tests.executer(format('update public.documents set nom = ''x'' where id = %L', pg_temp.d(2))), '0', '… ni ne la modifie');
select is(tests.valeur(format('select donnees->>''categorie'' from public.activites where donnees->>''document_id'' = %L', pg_temp.d(3))), 'fiche_renseignements', 'Le fil dit à tous qu''elle existe, sans son nom');
select tests.se_connecter('quentin');
select is(pg_temp.voit(2) || ' / ' || pg_temp.voit(3), '0 0 / 0 0', 'Un autre chargé ne les lit pas');
select is(tests.executer($$insert into public.operation_membres (operation_id, user_id, role) values (tests.id('operation_eloise'), tests.uid('quentin'), 'suivi')$$), '1', 'Quentin rejoint l''opération');
select is(pg_temp.voit(2) || ' / ' || pg_temp.voit(3), '0 0 / 0 0', '… et ne les lit toujours pas');
select is(tests.executer($$insert into public.operations (client_id, adresse, charge_id, nature) values (tests.id('client_eloise'), '10 rue du Référent', auth.uid(), 'locatif')$$), 'erreur P0001 referent_reserve',
  'Il ne s''ouvre pas les pièces du client en s''y nommant référent d''une nouvelle opération');
select is(tests.executer($$insert into public.operations (client_id, adresse, charge_id, nature, statut, motif_abandon) values (tests.id('client_eloise'), '10 rue du Référent', null, 'locatif', 'abandonnee', 'doublon')$$), '1', 'Ni en deux temps : une opération sans référent…');
select is(tests.executer($$update public.operations set charge_id = auth.uid() where adresse = '10 rue du Référent'$$), 'erreur P0001 referent_reserve', '… où il se désigne ensuite');
select is(tests.executer($$insert into public.operations (client_id, adresse, charge_id, nature) values (tests.id('client_eloise'), '11 rue du Référent', tests.uid('eloise'), 'locatif')$$), '1', 'Intervenant, il crée une opération en nommant la chargée');
select is(pg_temp.deposer(4, 'operation_eloise', 'client_eloise', 'financement', 'RIB.pdf'), '1 1 false', 'Il dépose une pièce de financement : la confirmation dit qu''il ne la verra plus');
select is(pg_temp.voit(4), '0 0', '… en effet');
select tests.revenir();
delete from public.operation_membres where user_id = tests.uid('quentin');
select is(pg_temp.fil(4), 'document_ajoute', '… et le fil garde qui l''a ajoutée');
-- Un référent d'une autre opération du même client
select tests.se_connecter('alvin');
select is(tests.executer($$insert into public.operations (client_id, adresse, charge_id, nature) values (tests.id('client_eloise'), '9 rue du Référent', tests.uid('quentin'), 'locatif')$$), '1', 'Quentin devient référent d''une autre opération du client');
select tests.se_connecter('quentin');
select is(pg_temp.voit(2) || ' / ' || pg_temp.voit(3), '1 1 / 1 1', '… et lit alors les pièces du client');
select tests.revenir();
update public.operations set charge_id = tests.uid('lucas') where adresse = '9 rue du Référent';
delete from public.operation_membres where user_id = tests.uid('quentin');

-- Rendre visible : l'auteur ou un admin
select tests.se_connecter('eloise');
select is(tests.executer(format('update public.documents set categorie = ''compromis'', confidentiel = false where id = %L', pg_temp.d(4))), 'erreur P0001 declassement_reserve',
  'La chargée ne rend pas visible une pièce qu''elle n''a pas ajoutée');
select is(tests.executer(format('update public.documents set categorie = ''compromis'' where id = %L', pg_temp.d(4))), '1', 'Elle en change la catégorie…');
select is(tests.valeur(format('select confidentiel::text from public.documents where id = %L', pg_temp.d(4))), 'true', '… et la pièce reste confidentielle');
select is(tests.executer(format('update public.documents set categorie = ''devis'', confidentiel = false where id = %L', pg_temp.d(2))), '1', 'Elle corrige une pièce qu''elle a elle-même mal rangée');
select tests.se_connecter('alvin');
select is(tests.executer(format('update public.documents set confidentiel = false where id = %L', pg_temp.d(4))), '1', 'Un admin la rend visible');
select tests.se_connecter('enzo');
select is(pg_temp.voit(2) || ' / ' || pg_temp.voit(4), '1 1 / 1 1', 'L''équipe lit les deux');
select is(tests.executer(format('update public.documents set confidentiel = true where id = %L', pg_temp.d(1))), 'erreur 42501 new row violates row-level security policy for table "documents"',
  'Rendre confidentiel ce qu''on ne pourrait plus lire soi-même : refusé');

-- 4. Renommer, ranger -----------------------------------------------------------------------------------------------------
select is(tests.executer(format('update public.documents set nom = ''Devis plomberie.pdf'', categorie = ''facture'' where id = %L', pg_temp.d(1))), '1', 'Enzo, intervenant, renomme et range un document');
select tests.se_connecter('quentin');
select is(tests.executer(format('update public.documents set nom = ''Devis plomberie signé.pdf'', categorie = ''devis'' where id = %L', pg_temp.d(1))), '1', 'Quentin, son auteur, aussi');
select is(tests.executer(format('update public.documents set nom = ''x'' where id = %L', pg_temp.d(2))), '0', '… mais pas le document d''un autre, sur un client où il n''intervient pas');
select is(tests.executer(format('update public.documents set nom = '' '' where id = %L', pg_temp.d(1))), 'erreur 23514 new row for relation "documents" violates check constraint "documents_nom_check"', 'Un nom vide est refusé');
select tests.revenir();
insert into public.operations (id, client_id, adresse, charge_id, nature) values ('1b000000-0000-4000-8000-0000000000aa', tests.id('client_quentin'), '7 rue Voisine', tests.uid('quentin'), 'locatif');
select tests.se_connecter('quentin');
select is(tests.executer(format('update public.documents set operation_id = ''1b000000-0000-4000-8000-0000000000aa'' where id = %L', pg_temp.d(1))), 'erreur P0001 document_client_fige',
  'Un document ne passe pas chez un autre client');
select is(tests.executer(format('update public.documents set operation_id = null where id = %L', pg_temp.d(1))), '1', 'Il peut se ranger au niveau du client…');
select is(tests.executer(format('update public.documents set operation_id = tests.id(''operation_eloise'') where id = %L', pg_temp.d(1))), '1', '… et revenir sur l''opération');
select is(pg_temp.fil(1), 'document_ajoute', 'Renommer et ranger n''écrivent rien dans le fil');

-- 5. Corbeille --------------------------------------------------------------------------------------------------------------
select is(tests.executer(format('update public.documents set supprime_le = ''2020-01-01'' where id = %L', pg_temp.d(2))), '0', 'Quentin ne supprime pas le document d''un autre');
select tests.se_connecter('enzo');
select is(tests.executer(format('update public.documents set supprime_le = ''2020-01-01'' where id = %L', pg_temp.d(1))), '1', 'Enzo, intervenant, met le devis à la corbeille');
select is(tests.valeur(format('select (supprime_le = now())::text || '' '' || (supprime_par = auth.uid())::text from public.documents where id = %L', pg_temp.d(1))), 'true true', 'Date et auteur de la suppression posés par la base');
select is(tests.executer(format('update public.documents set nom = ''x'' where id = %L', pg_temp.d(1))), 'erreur P0001 document_a_la_corbeille', 'À la corbeille, un document ne se modifie plus');
select is(pg_temp.fil(1), 'document_ajoute,document_supprime', 'Le fil dit qu''il a été supprimé');
select tests.se_connecter('quentin');
select is(pg_temp.voit(1), '1 1', 'Son auteur le retrouve à la corbeille');
select tests.se_connecter('eloise');
select is(pg_temp.voit(1), '1 1', '… la chargée du client aussi');
select is(pg_temp.deposer(5, 'operation_eloise', 'client_eloise', 'devis'), '1 1 true', 'Eloïse dépose un autre devis…');
select is(tests.executer(format('update public.documents set supprime_le = now() where id = %L', pg_temp.d(5))), '1', '… et le supprime');
select tests.se_connecter('quentin');
select is(pg_temp.voit(5), '0 0', 'Le reste de l''équipe ne voit plus un document supprimé, ni son fichier');
select tests.se_connecter('enzo');
select is(tests.executer(format('update public.documents set supprime_le = null where id = %L', pg_temp.d(1))), '1', 'Enzo annule aussitôt');
select is(pg_temp.fil(1), 'document_ajoute,document_supprime,document_retabli', '… et un événement prévient les écrans ouverts ailleurs (le fil ne montre ni l''un ni l''autre)');
select is(tests.valeur(format('select coalesce(supprime_par::text, ''personne'') from public.documents where id = %L', pg_temp.d(1))), 'personne', '… ni la ligne');
select is(tests.executer(format('update public.documents set supprime_le = null where id = %L', pg_temp.d(5))), '1', 'Il reprend le devis supprimé par Eloïse');
select is(pg_temp.fil(5), 'document_ajoute,document_supprime,document_retabli', '… et le fil le dit');
select tests.revenir();
select is(tests.compter(format('select 1 from public.activites where donnees->>''document_id'' = %L and donnees ? ''nom''', pg_temp.d(5))), '0', 'Jamais de nom de fichier dans le fil');

-- 6. Effacement définitif -------------------------------------------------------------------------------------------------------
update public.documents set created_at = now() where id = pg_temp.d(1);
select tests.se_connecter('alvin');
select matches(tests.compter($$select * from public.documents_a_purger(10)$$), '^erreur 42501', 'Même un admin n''appelle pas l''effacement');
select matches(tests.valeur($$select public.purger_documents('{}')$$), '^erreur 42501', '… ni la suppression des lignes');
select tests.revenir();
-- La base pose elle-même les dates : on les recule comme si le temps avait passé
set local capsul.reprise = 'on';
update public.documents set created_at = now() - interval '25 hours' where id = pg_temp.d(90);
update public.documents set supprime_le = now() - interval '29 days', supprime_par = tests.uid('eloise') where id = pg_temp.d(4);
update public.documents set supprime_le = now() - interval '31 days', supprime_par = tests.uid('eloise') where id = pg_temp.d(5);
set local capsul.reprise = 'off';
select tests.se_connecter('eloise');
select is(pg_temp.voit(4) || ' / ' || pg_temp.voit(5), '1 1 / 0 0', 'Après 30 jours à la corbeille, un document ne se voit plus, ménage passé ou non');
select is(tests.executer(format('update public.documents set supprime_le = null where id = %L', pg_temp.d(5))), '0', '… et ne se reprend plus : son fichier peut disparaître à tout moment');
select tests.service();
select is(tests.valeur($$select string_agg(right(id::text, 2), ',' order by id) from public.documents_a_purger(10)$$), '05,90', 'À effacer : la corbeille de plus de 30 jours et l''envoi jamais confirmé depuis la veille');
select is(tests.valeur(format('select public.purger_documents(array[%L, %L, %L]::uuid[])', pg_temp.d(90), pg_temp.d(5), pg_temp.d(1))), '1', 'Une ligne ne part que si elle est à effacer et que son fichier a disparu');
select tests.revenir();
select is(tests.valeur(format('select string_agg(right(id::text, 2), '','' order by id) from public.documents where id in (%L, %L, %L)', pg_temp.d(90), pg_temp.d(5), pg_temp.d(1))), '01,05', '… l''envoi abandonné est parti, les deux autres restent');
select private.cron_menage();
select is(tests.compter($$select 1 from private.journal_cron where detail like '/api/cron/menage non appelée%'$$), '1', 'Le ménage de la nuit appelle la route quand il reste un fichier à effacer (ici, sans secret dans Vault)');
set local storage.allow_delete_query = 'true';
delete from storage.objects where bucket_id = 'documents' and name = pg_temp.d(5) || '/fichier.pdf';
select tests.service();
select is(tests.valeur(format('select public.purger_documents(array[%L]::uuid[])', pg_temp.d(5))), '1', 'Fichier disparu : la ligne part');
select tests.revenir();
delete from private.journal_cron;
select private.cron_menage();
select is(tests.compter($$select 1 from private.journal_cron$$), '0', 'Rien à effacer : aucun appel');

-- 7. Rattachement à un autre client, fusion ---------------------------------------------------------------------------------------
select tests.se_connecter('alvin');
select is(tests.executer($$update public.operations set client_id = tests.id('client_sans') where id = tests.id('operation_eloise')$$), '1', 'Un admin rattache l''opération à un autre client');
select is(tests.valeur(format('select (client_id = tests.id(''client_sans''))::text from public.documents where id = %L', pg_temp.d(1))), 'true', '… ses documents suivent');
select is(tests.valeur(format('select (client_id = tests.id(''client_eloise''))::text from public.documents where id = %L', pg_temp.d(3))), 'true', '… la fiche de renseignements reste chez son client');
select is(tests.valeur($$select public.fusionner_clients(tests.id('client_eloise'), tests.id('client_sans'))$$), '', 'Fusion des deux clients');
select is(tests.valeur(format('select (client_id = tests.id(''client_sans''))::text || '' '' || confidentiel::text from public.documents where id = %L', pg_temp.d(3))), 'true true', '… la pièce confidentielle suit, toujours confidentielle');
select is(pg_temp.fil(1), 'document_ajoute,document_supprime,document_retabli', 'Rattacher et fusionner n''ajoutent aucun événement de document');

-- 8. Reprise de Notion ----------------------------------------------------------------------------------------------------------------
select tests.revenir();
set local capsul.reprise = 'on';
insert into public.documents (id, client_id, operation_id, categorie, nom, storage_path, statut, sha256, notion_ref, created_at)
values (pg_temp.d(20), tests.id('client_sans'), tests.id('operation_eloise'), 'financement', 'Repris.pdf', pg_temp.d(20) || '/repris.pdf', 'disponible', 'abc', 'page:devis:0:Repris.pdf', '2025-03-04');
set local capsul.reprise = 'off';
select is(tests.valeur(format('select confidentiel::text || '' '' || (ajoute_par is null)::text || '' '' || created_at::date from public.documents where id = %L', pg_temp.d(20))), 'true true 2025-03-04',
  'Repris de Notion : confidentiel d''office, sans auteur, à sa date');
select is(pg_temp.fil(20), '', '… sans événement');

select * from finish();
rollback;
