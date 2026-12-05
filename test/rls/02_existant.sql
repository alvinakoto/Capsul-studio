-- 02. Non-régression de l'existant : fiches, photos des fiches, bucket project-images, villes et bucket villes,
-- tels que l'application les utilise aujourd'hui, avec le durcissement du sprint 1.
-- Sources : spécification 2.1 (durcissement de l'existant), 2.8 (ce que l'existant reçoit), section 7 (tests),
-- section 11 (R3, R4, recette S1) ; chemins Storage de lib/supabase/storage.ts et lib/supabase/villes.ts.
-- Fiches non rattachées à un client : privées à leur propriétaire, lisibles et modifiables par les admins.
begin;
set local client_min_messages = warning;
select plan(92);

-- 1. Fiches (projects)
select tests.se_connecter('quentin');
select is(tests.compter($$select 1 from public.projects where id = tests.id('fiche_quentin')$$), '1', 'Quentin lit sa fiche');
select is(tests.compter($$select 1 from public.projects$$), '1', 'Quentin ne lit que ses propres fiches');
select is(tests.executer($$update public.projects set notes = 'relue par Quentin' where id = tests.id('fiche_quentin')$$), '1',
  'Quentin modifie sa fiche');
select tests.se_connecter('eloise');
select is(tests.compter($$select 1 from public.projects where id = tests.id('fiche_eloise')$$), '1', 'Eloïse lit sa fiche');
select is(tests.compter($$select 1 from public.projects where id = tests.id('fiche_quentin')$$), '0', 'Eloïse ne lit pas la fiche de Quentin');
select is(tests.executer($$update public.projects set notes = 'par Eloïse' where id = tests.id('fiche_quentin')$$), '0',
  'Eloïse ne modifie pas la fiche de Quentin');
select is(tests.executer($$delete from public.projects where id = tests.id('fiche_quentin')$$), '0', 'Eloïse ne supprime pas la fiche de Quentin');
select matches(tests.executer($$insert into public.projects (name, city, charge_id, prix_achat)
                                values ('Fiche pour un collègue', 'Reims', tests.uid('quentin'), 100000)$$), '^erreur 42501',
  'Eloïse ne crée pas de fiche au nom de Quentin');
-- Upsert (insert ... on conflict) : un trigger before insert passe avant la détection du conflit. Le propriétaire
-- de la fiche ou un admin l'enregistre ainsi, même si son dossier contient des photos ; pour tout autre appelant,
-- le dossier reste contrôlé par b_projects_avant (dossier_occupe), même quand une fiche porte cet identifiant.
select tests.se_connecter('quentin');
select is(tests.executer($$insert into public.projects (id, name, city, charge_id, prix_achat, notes)
                           values (tests.id('fiche_quentin'), '10 rue du Test', 'Reims', auth.uid(), 150000, 'upsert par Quentin')
                           on conflict (id) do update set notes = excluded.notes$$), '1',
  'Quentin enregistre sa fiche par un upsert, alors que son dossier contient des photos');
select tests.se_connecter('alvin');
select is(tests.executer($$insert into public.projects (id, name, city, charge_id, prix_achat, notes)
                           values (tests.id('fiche_eloise'), '20 avenue de l''Essai', 'Troyes', tests.uid('eloise'), 98000, 'upsert par Alvin')
                           on conflict (id) do update set notes = excluded.notes$$), '1',
  'Alvin (admin) enregistre la fiche d''Eloïse par un upsert, alors que son dossier contient une photo');
select tests.se_connecter('eloise');
select matches(tests.executer($$insert into public.projects (id, name, city, charge_id, prix_achat, notes)
                                values (tests.id('fiche_quentin'), 'Capture', 'Reims', auth.uid(), 1, 'par Eloïse')
                                on conflict (id) do update set notes = excluded.notes$$), '^erreur P0001 dossier_occupe',
  'Eloïse n''enregistre pas la fiche de Quentin par un upsert : pour elle, le dossier reste contrôlé (dossier_occupe)');
-- Un compte inactif reçoit le refus de la RLS (42501), jamais dossier_occupe : il ne liste pas le bucket et n'apprend
-- pas ainsi quels dossiers contiennent des photos (b_projects_avant passe avant la RLS).
select tests.se_connecter('ancien');
select matches(tests.executer($$insert into public.projects (id, name, city, charge_id, prix_achat)
                                values (tests.id('fiche_quentin'), 'Sonde', 'Reims', auth.uid(), 1)$$), '^erreur 42501',
  'Ancien (inactif) reçoit 42501, pas dossier_occupe, sous l''identifiant d''une fiche dont le dossier contient des photos');
select tests.se_connecter('alvin');
select is(tests.compter($$select 1 from public.projects$$), '4', 'Alvin (admin) lit les 4 fiches de l''équipe');
select is(tests.executer($$update public.projects set notes = 'relue par Alvin' where id = tests.id('fiche_eloise')$$), '1',
  'Alvin (admin) modifie la fiche d''Eloïse');
select tests.se_connecter('lucas');
select is(tests.compter($$select 1 from public.projects$$), '4', 'Lucas (admin) lit les 4 fiches de l''équipe');
select tests.se_connecter('quentin');
select is(tests.executer($$insert into public.projects (id, name, city, charge_id, prix_achat)
                           values ('2c000000-0000-4000-8000-000000000002', 'Nouvelle fiche de Quentin', 'Reims', tests.uid('quentin'), 120000)$$), '1',
  'Quentin crée une fiche à son nom');
select is(tests.executer($$update public.projects set client_id = tests.id('client_quentin') where id = '2c000000-0000-4000-8000-000000000002'$$), '1',
  'Quentin rattache sa nouvelle fiche à un client (projects.client_id)');
select matches(tests.executer($$update public.projects set client_id = '0f000000-0000-4000-8000-0000000000ff'
                                where id = '2c000000-0000-4000-8000-000000000002'$$), '^erreur 23503',
  'Une fiche ne se rattache pas à un client inexistant');
select tests.anonyme();
select matches(tests.compter($$select 1 from public.projects$$), '^(0$|erreur 42501)', 'anon ne lit aucune fiche');
select matches(tests.executer($$insert into public.projects (name, city, charge_id, prix_achat)
                                values ('Fiche anonyme', 'Reims', tests.uid('quentin'), 100000)$$), '^erreur 42501',
  'anon ne crée pas de fiche');

-- 2. Photos des fiches (project_images) : écriture par le propriétaire de la fiche ou un admin
select tests.se_connecter('quentin');
select is(tests.compter($$select 1 from public.project_images where project_id = tests.id('fiche_quentin')$$), '1',
  'Quentin lit les photos de sa fiche');
select is(tests.executer($$insert into public.project_images (id, project_id, storage_path, type)
                           values ('2d000000-0000-4000-8000-000000000001', tests.id('fiche_quentin'),
                                   tests.id('fiche_quentin') || '/main-2-1764760000000.jpg', 'main')$$), '1',
  'Quentin ajoute une photo à sa fiche');
select is(tests.executer($$delete from public.project_images where id = '2d000000-0000-4000-8000-000000000001'$$), '1',
  'Quentin supprime une photo de sa fiche');
select tests.se_connecter('eloise');
select is(tests.compter($$select 1 from public.project_images where project_id = tests.id('fiche_quentin')$$), '0',
  'Eloïse ne lit pas les photos de la fiche de Quentin');
select matches(tests.executer($$insert into public.project_images (project_id, storage_path, type)
                                values (tests.id('fiche_quentin'), tests.id('fiche_quentin') || '/main-3-1764760000000.jpg', 'main')$$),
  '^erreur 42501', 'Eloïse n''ajoute pas de photo à la fiche de Quentin');
select is(tests.executer($$update public.project_images set legende = 'par Eloïse' where id = tests.id('photo_quentin')$$), '0',
  'Eloïse ne modifie pas une photo de la fiche de Quentin');
select is(tests.executer($$delete from public.project_images where id = tests.id('photo_quentin')$$), '0',
  'Eloïse ne supprime pas une photo de la fiche de Quentin');
select tests.se_connecter('alvin');
select is(tests.executer($$insert into public.project_images (project_id, storage_path, type)
                           values (tests.id('fiche_eloise'), tests.id('fiche_eloise') || '/main-2-1764760000000.jpg', 'main')$$), '1',
  'Alvin (admin) ajoute une photo à la fiche d''Eloïse');
select tests.anonyme();
select matches(tests.compter($$select 1 from public.project_images$$), '^(0$|erreur 42501)', 'anon ne lit aucune ligne de project_images');
select matches(tests.executer($$insert into public.project_images (project_id, storage_path, type)
                                values (tests.id('fiche_quentin'), tests.id('fiche_quentin') || '/anon-1764760000000.jpg', 'main')$$),
  '^erreur 42501', 'anon n''ajoute pas de photo');

-- 3. Bucket project-images : lecture par l'équipe active (storage.copy de la duplication, list de deleteProject),
--    écriture dans « <id de la fiche>/... » par le propriétaire de la fiche ou un admin. Les images restent
--    servies par leur URL publique, hors RLS.
select tests.se_connecter('eloise');
select is(tests.compter($$select 1 from storage.objects where bucket_id = 'project-images'$$), '4',
  'Eloïse (membre actif) liste les 4 fichiers du bucket project-images');
select tests.se_connecter('quentin');
select is(tests.executer($$insert into storage.objects (bucket_id, name, owner, owner_id)
                           values ('project-images', tests.id('fiche_quentin') || '/main-3-1764760000000.jpg', auth.uid(), auth.uid()::text)$$), '1',
  'Quentin dépose un fichier dans le dossier de sa fiche');
select matches(tests.executer($$insert into storage.objects (bucket_id, name, owner, owner_id)
                                values ('project-images', tests.id('fiche_eloise') || '/main-3-1764760000000.jpg', auth.uid(), auth.uid()::text)$$),
  '^erreur 42501', 'Quentin ne dépose pas de fichier dans le dossier de la fiche d''Eloïse');
select matches(tests.executer($$insert into storage.objects (bucket_id, name, owner, owner_id)
                                values ('project-images', '2c000000-0000-4000-8000-000000000099/main-1-1764760000000.jpg', auth.uid(), auth.uid()::text)$$),
  '^erreur 42501', 'Quentin ne dépose pas de fichier sous l''identifiant d''une fiche inexistante');
-- 42501 seulement : le premier segment du chemin est comparé en texte, jamais converti en uuid. 22P02 révélerait
-- une conversion, qui pourrait aussi faire échouer les écritures du bucket villes (dossiers nommés par slug),
-- selon l'ordre dans lequel Postgres évalue les policies.
select matches(tests.executer($$insert into storage.objects (bucket_id, name, owner, owner_id)
                                values ('project-images', 'divers/photo-1764760000000.jpg', auth.uid(), auth.uid()::text)$$),
  '^erreur 42501', 'Quentin ne dépose pas de fichier dans un dossier quelconque');
select matches(tests.executer($$insert into storage.objects (bucket_id, name, owner, owner_id)
                                values ('project-images', 'photo-1764760000000.jpg', auth.uid(), auth.uid()::text)$$),
  '^erreur 42501', 'Quentin ne dépose pas de fichier à la racine du bucket');
select is(tests.executer($$update storage.objects set name = tests.id('fiche_quentin') || '/main-4-1764760000000.jpg'
                           where bucket_id = 'project-images' and name = tests.id('fiche_quentin') || '/main-3-1764760000000.jpg'$$), '1',
  'Quentin renomme un fichier dans le dossier de sa fiche');
select matches(tests.executer($$update storage.objects set name = tests.id('fiche_eloise') || '/main-4-1764760000000.jpg'
                                where bucket_id = 'project-images' and name = tests.id('fiche_quentin') || '/main-4-1764760000000.jpg'$$),
  '^(0$|erreur 42501)', 'Quentin ne déplace pas un fichier dans le dossier de la fiche d''Eloïse');
select tests.se_connecter('eloise');
select is(tests.executer($$delete from storage.objects
                           where bucket_id = 'project-images' and name = tests.id('fiche_quentin') || '/cover-1-1764750000000.jpg'$$), '0',
  'Eloïse ne supprime pas un fichier de la fiche de Quentin');
select is(tests.executer($$update storage.objects set metadata = '{}'
                           where bucket_id = 'project-images' and name = tests.id('fiche_quentin') || '/cover-1-1764750000000.jpg'$$), '0',
  'Eloïse ne modifie pas un fichier de la fiche de Quentin');
select tests.se_connecter('alvin');
select is(tests.executer($$delete from storage.objects
                           where bucket_id = 'project-images' and name = tests.id('fiche_quentin') || '/secondary-2-1764750000001.jpg'$$), '1',
  'Alvin (admin) supprime un fichier de la fiche de Quentin');
select tests.se_connecter('quentin');
select is(tests.executer($$delete from storage.objects
                           where bucket_id = 'project-images' and name = tests.id('fiche_quentin') || '/main-4-1764760000000.jpg'$$), '1',
  'Quentin supprime un fichier de sa fiche');

-- Ancien accès anonyme aux JPG d'un dossier public/ (policy héritée) : disparu
select tests.revenir();
select is(tests.executer($$insert into storage.objects (bucket_id, name) values ('project-images', 'public/ancienne-1764760000000.jpg')$$), '1',
  'Préparation : un fichier JPG dans un dossier public/ du bucket project-images');
select tests.anonyme();
select matches(tests.compter($$select 1 from storage.objects where bucket_id = 'project-images' and name like 'public/%'$$), '^(0$|erreur 42501)',
  'L''ancien accès anonyme aux JPG du dossier public/ a disparu');
select matches(tests.compter($$select 1 from storage.objects where bucket_id in ('project-images', 'villes')$$), '^(0$|erreur 42501)',
  'anon ne liste aucun fichier des buckets project-images et villes');
select matches(tests.executer($$insert into storage.objects (bucket_id, name)
                                values ('project-images', tests.id('fiche_quentin') || '/anon-1764760000000.jpg')$$), '^erreur 42501',
  'anon ne dépose pas de fichier dans project-images');
select matches(tests.executer($$delete from storage.objects where bucket_id = 'project-images'$$), '^(0$|erreur 42501)',
  'anon ne supprime aucun fichier de project-images');

-- Supprimer une fiche puis ses photos, dans l'ordre de deleteProject (spécification 2.8 : les photos ne sont
-- supprimées qu'après la suppression effective de la ligne). Le propriétaire doit encore pouvoir supprimer les
-- fichiers restés dans le dossier de la fiche disparue, un collègue jamais ; un admin peut nettoyer un dossier
-- resté orphelin ; personne n'y dépose plus rien, ni ne le reprend sous une nouvelle fiche.
select tests.se_connecter('quentin');
select is(tests.executer($$insert into public.projects (id, name, city, charge_id, prix_achat)
                           values ('2c000000-0000-4000-8000-000000000001', 'Fiche à supprimer', 'Reims', auth.uid(), 90000)$$), '1',
  'Quentin crée une fiche');
select is(tests.executer($$insert into storage.objects (bucket_id, name, owner, owner_id)
                           values ('project-images', '2c000000-0000-4000-8000-000000000001/cover-1-1764770000000.jpg', auth.uid(), auth.uid()::text),
                                  ('project-images', '2c000000-0000-4000-8000-000000000001/secondary-2-1764770000001.jpg', auth.uid(), auth.uid()::text)$$), '2',
  'Quentin dépose deux photos de cette fiche');
select is(tests.executer($$delete from public.projects where id = '2c000000-0000-4000-8000-000000000001'$$), '1',
  'Quentin supprime sa fiche');
select matches(tests.executer($$insert into storage.objects (bucket_id, name, owner, owner_id)
                                values ('project-images', '2c000000-0000-4000-8000-000000000001/main-3-1764770000002.jpg', auth.uid(), auth.uid()::text)$$),
  '^erreur 42501', 'Quentin ne dépose plus de fichier dans le dossier de sa fiche supprimée');
select tests.se_connecter('eloise');
select is(tests.executer($$delete from storage.objects
                           where bucket_id = 'project-images' and name like '2c000000-0000-4000-8000-000000000001/%'$$), '0',
  'Eloïse ne supprime pas les fichiers restés dans le dossier de la fiche supprimée de Quentin');
select tests.se_connecter('alvin');
select is(tests.executer($$delete from storage.objects
                           where bucket_id = 'project-images' and name = '2c000000-0000-4000-8000-000000000001/secondary-2-1764770000001.jpg'$$), '1',
  'Alvin (admin) supprime un fichier resté dans le dossier d''une fiche supprimée');
select tests.se_connecter('quentin');
select is(tests.executer($$delete from storage.objects
                           where bucket_id = 'project-images' and name like '2c000000-0000-4000-8000-000000000001/%'$$), '1',
  'Quentin supprime ensuite les fichiers de la fiche qu''il vient de supprimer (deleteProject, 2.8)');

-- Fiche réattribuée à un collègue depuis le dashboard : son ancien propriétaire ne supprime plus les fichiers
-- qu'il y avait déposés (la permission de l'auteur d'un fichier ne vaut que pour une fiche qui n'existe plus).
select tests.revenir();
select is(tests.executer($$update public.projects set charge_id = tests.uid('eloise') where id = tests.id('fiche_quentin')$$), '1',
  'Préparation : la fiche de Quentin est réattribuée à Eloïse');
select tests.se_connecter('quentin');
select is(tests.executer($$delete from storage.objects
                           where bucket_id = 'project-images' and name = tests.id('fiche_quentin') || '/cover-1-1764750000000.jpg'$$), '0',
  'Quentin ne supprime plus le fichier qu''il avait déposé dans la fiche réattribuée à Eloïse');
select tests.se_connecter('eloise');
select is(tests.executer($$delete from storage.objects
                           where bucket_id = 'project-images' and name = tests.id('fiche_quentin') || '/cover-1-1764750000000.jpg'$$), '1',
  'Eloïse, nouvelle propriétaire de la fiche, supprime ce fichier');

-- Après la suppression d'une fiche, son dernier propriétaire vide tout son dossier (deleteProject : la ligne,
-- puis les fichiers), même les fichiers d'un ancien propriétaire ou d'un admin (private.fiches_supprimees).
select tests.revenir();
select is(tests.executer($$update public.projects set charge_id = tests.uid('eloise') where id = tests.id('fiche_ancien')$$), '1',
  'Préparation : la fiche d''Ancien est réattribuée à Eloïse depuis le dashboard');
select tests.se_connecter('eloise');
select is(tests.executer($$delete from public.projects where id = tests.id('fiche_ancien')$$), '1',
  'Eloïse supprime la fiche qui lui a été réattribuée');
select is(tests.executer($$delete from storage.objects where bucket_id = 'project-images' and name like tests.id('fiche_ancien') || '/%'$$), '1',
  'Eloïse supprime ensuite le fichier déposé par l''ancien propriétaire de la fiche');
select tests.se_connecter('alvin');
select is(tests.executer($$insert into storage.objects (bucket_id, name, owner, owner_id)
                           values ('project-images', tests.id('fiche_eloise') || '/main-2-1764790000000.jpg', auth.uid(), auth.uid()::text)$$), '1',
  'Alvin (admin) dépose une photo dans le dossier de la fiche d''Eloïse');
select tests.se_connecter('eloise');
select is(tests.executer($$delete from public.projects where id = tests.id('fiche_eloise')$$), '1', 'Eloïse supprime sa fiche');
select is(tests.executer($$delete from storage.objects where bucket_id = 'project-images' and name like tests.id('fiche_eloise') || '/%'$$), '2',
  'Eloïse supprime ensuite tous les fichiers de sa fiche, y compris celui d''Alvin');

-- Personne ne prend le dossier d'une fiche supprimée : ni en créant une fiche sous son identifiant, ni en
-- changeant l'identifiant de la sienne (b_projects_avant). Un collègue n'en efface rien.
select tests.se_connecter('quentin');
select is(tests.executer($$insert into public.projects (id, name, city, charge_id, prix_achat)
                           values ('2c000000-0000-4000-8000-000000000003', 'Fiche orpheline', 'Reims', auth.uid(), 90000)$$), '1',
  'Quentin crée une fiche');
select is(tests.executer($$insert into storage.objects (bucket_id, name, owner, owner_id)
                           values ('project-images', '2c000000-0000-4000-8000-000000000003/cover-1-1764780000000.jpg', auth.uid(), auth.uid()::text)$$), '1',
  'Quentin dépose une photo de cette fiche');
select is(tests.executer($$delete from public.projects where id = '2c000000-0000-4000-8000-000000000003'$$), '1',
  'Quentin supprime la fiche avant d''en supprimer la photo');
select tests.se_connecter('attente');
select matches(tests.executer($$insert into public.projects (id, name, city, charge_id, prix_achat)
                                values ('2c000000-0000-4000-8000-000000000003', 'Sonde', 'Reims', auth.uid(), 1)$$), '^erreur 42501',
  'Attente (inactif) reçoit 42501, pas dossier_occupe, sous l''identifiant d''un dossier orphelin qui contient une photo');
select tests.se_connecter('eloise');
select matches(tests.executer($$insert into public.projects (id, name, city, charge_id, prix_achat)
                                values ('2c000000-0000-4000-8000-000000000003', 'Capture', 'Reims', auth.uid(), 1)$$),
  '^erreur .*dossier_occupe', 'Eloïse ne crée pas de fiche sous l''identifiant d''un dossier qui contient encore une photo');
select is(tests.executer($$insert into public.projects (id, name, city, charge_id, prix_achat)
                           values ('2c000000-0000-4000-8000-000000000004', 'Fiche sans photo', 'Reims', auth.uid(), 1)$$), '1',
  'Eloïse crée une fiche sans photo');
select matches(tests.executer($$update public.projects set id = '2c000000-0000-4000-8000-000000000003'
                                where id = '2c000000-0000-4000-8000-000000000004'$$),
  '^erreur .*identifiant_fige', 'Eloïse ne change pas l''identifiant de sa fiche pour celui du dossier orphelin');
select is(tests.executer($$delete from storage.objects
                           where bucket_id = 'project-images' and name like '2c000000-0000-4000-8000-000000000003/%'$$), '0',
  'Eloïse n''efface pas la photo restée dans le dossier de la fiche supprimée de Quentin');
select tests.se_connecter('quentin');
select is(tests.executer($$delete from storage.objects
                           where bucket_id = 'project-images' and name like '2c000000-0000-4000-8000-000000000003/%'$$), '1',
  'Quentin, dernier propriétaire de la fiche, efface la photo restée dans son dossier');

-- 4. Villes. anon (PDF diagnostic, chargerMarketData) lit exactement 5 colonnes ; l'équipe active lit, ajoute et
--    modifie ; seul un admin supprime, et jamais une ville utilisée.
select tests.anonyme();
select is(tests.valeur($$select slug || ' ' || nom || ' ' || prix_m2_min || ' ' || prix_m2_max || ' ' || rendement_moyen_pct
                          from public.villes where slug = 'reims'$$), 'reims Reims 2000 3200 6.50',
  'anon lit slug, nom, prix_m2_min, prix_m2_max et rendement_moyen_pct de Reims (PDF diagnostic)');
select is(tests.compter($$select slug from public.villes$$), '3', 'anon lit le slug des 3 villes');
select matches(tests.valeur($$select habitants from public.villes where slug = 'reims'$$), '^erreur 42501',
  'anon n''a pas accès à la colonne habitants');
select matches(tests.valeur($$select id::text from public.villes where slug = 'reims'$$), '^erreur 42501',
  'anon n''a pas accès à la colonne id');
select matches(tests.compter($$select * from public.villes$$), '^erreur 42501', 'anon ne lit pas toutes les colonnes (select *)');
select matches(tests.executer($$insert into public.villes (nom, slug) values ('Dijon', 'dijon')$$), '^erreur 42501',
  'anon n''ajoute pas de ville');
select matches(tests.executer($$update public.villes set nom = 'Reims modifiée' where slug = 'reims'$$), '^erreur 42501',
  'anon ne modifie pas de ville');
select tests.se_connecter('eloise');
select is(tests.compter($$select 1 from public.villes$$), '3', 'Eloïse lit les 3 villes du catalogue');
select is(tests.executer($$insert into public.villes (nom, slug) values ('Dijon', 'dijon') returning *$$), '1',
  'Eloïse ajoute une ville et la relit aussitôt (insert puis select, comme creerVille)');
select is(tests.executer($$update public.villes set surnom = 'Cité des sacres' where id = tests.id('reims')$$), '1',
  'Eloïse modifie une ville');
select is(tests.executer($$delete from public.villes where id = tests.id('epernay')$$), '0', 'Eloïse (non admin) ne supprime pas de ville');
select tests.se_connecter('alvin');
select is(tests.executer($$delete from public.villes where id = tests.id('epernay')$$), '1',
  'Alvin (admin) supprime une ville que rien n''utilise');
select matches(tests.executer($$delete from public.villes where id = tests.id('reims')$$), '^erreur 23503',
  'Alvin (admin) ne supprime pas une ville utilisée par une fiche');

-- 5. Bucket villes : lecture et écriture par tout membre actif. Remplacer une image supprime l'ancienne,
--    souvent envoyée par un autre chargé (envoyerImageVille, retirerImageVille).
select tests.se_connecter('eloise');
select is(tests.compter($$select 1 from storage.objects where bucket_id = 'villes'$$), '2', 'Eloïse liste les 2 fichiers du bucket villes');
select is(tests.executer($$insert into storage.objects (bucket_id, name, owner, owner_id)
                           values ('villes', 'troyes/photo-1764760000000.jpg', auth.uid(), auth.uid()::text)$$), '1',
  'Eloïse dépose la photo d''une ville');
select is(tests.executer($$delete from storage.objects where bucket_id = 'villes' and name = 'reims/photo-1764750000000.jpg'$$), '1',
  'Eloïse supprime l''ancienne photo de Reims, envoyée par Quentin');
select tests.se_connecter('ancien');
select matches(tests.executer($$insert into storage.objects (bucket_id, name, owner, owner_id)
                                values ('villes', 'troyes/photo-1764760000001.jpg', auth.uid(), auth.uid()::text)$$), '^erreur 42501',
  'Ancien (inactif) ne dépose pas de fichier dans le bucket villes');
select is(tests.executer($$delete from storage.objects where bucket_id = 'villes'$$), '0',
  'Ancien (inactif) ne supprime aucun fichier du bucket villes');
select tests.anonyme();
select matches(tests.executer($$insert into storage.objects (bucket_id, name) values ('villes', 'troyes/anon-1764760000000.jpg')$$),
  '^erreur 42501', 'anon ne dépose pas de fichier dans le bucket villes');
select matches(tests.executer($$delete from storage.objects where bucket_id = 'villes'$$), '^(0$|erreur 42501)',
  'anon ne supprime aucun fichier du bucket villes');

select * from finish();
rollback;
