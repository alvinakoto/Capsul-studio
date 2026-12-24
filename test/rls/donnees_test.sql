-- Jeu de données des tests RLS, chargé par test/rls/lancer.sh en supabase_admin juste après les migrations
-- (la base est vide à ce moment-là), puis figé : chaque fichier de test travaille dans une transaction annulée.
--
-- Tout est fictif : adresses en @capsul-france.com pour l'équipe (prénoms seulement), en @example.com pour
-- les clients, noms de clients inventés. Les identifiants fixes viennent de tests.uid() et tests.id()
-- (aide_tests.sql), pour que les tests désignent les lignes sans les rechercher.
--
-- Contenu :
--   comptes   alvin et lucas (admins), quentin et eloise (chargés), enzo (déco) : actifs ;
--             ancien (ancien collaborateur, propriétaire de données), attente (vient de s'inscrire),
--             externe (adresse gmail créée avant le contrôle du domaine) : inactifs ;
--   villes    reims, troyes, epernay (epernay n'est utilisée par rien) ;
--   fiches    une par compte : quentin, eloise, alvin, ancien, aucune rattachée à un client ;
--   photos    lignes project_images et fichiers du bucket project-images sous « <id de la fiche>/<fichier> »,
--             comme lib/supabase/storage.ts ; fichiers du bucket villes sous « <slug>/<fichier> » ;
--   partenaires VANETYS (courtier) et QLOWER (expert-comptable) ;
--   clients   client_eloise (chargée eloise), client_sans (sans chargé, repris de Notion),
--             client_ancien (chargé ancien, inactif), client_quentin (chargé quentin, apporté par VANETYS),
--             avec leurs personnes et leurs villes recherchées ;
--   opération operation_eloise sur client_eloise : référente eloise (membre « charge »), enzo membre « deco »,
--             donc enzo est intervenant de client_eloise ;
--   tâches    aucune, ni notification : celles que ces créations produisent depuis v2_taches sont retirées, chaque
--             fichier part d'un dossier sans tâche (la création est testée dans 18_taches.sql).

begin;

-- 1. Comptes, créés comme par une inscription : l'insertion dans auth.users déclenche on_auth_user_created,
--    qui crée la ligne public.users (compte inactif, sans fonction).
insert into auth.users (id, email, raw_user_meta_data, aud, role) values
  (tests.uid('alvin'),   'alvin.test@capsul-france.com',   '{"full_name":"Alvin TEST"}',   'authenticated', 'authenticated'),
  (tests.uid('lucas'),   'lucas.test@capsul-france.com',   '{"full_name":"Lucas TEST"}',   'authenticated', 'authenticated'),
  (tests.uid('quentin'), 'quentin.test@capsul-france.com', '{"full_name":"Quentin TEST"}', 'authenticated', 'authenticated'),
  (tests.uid('eloise'),  'eloise.test@capsul-france.com',  '{"full_name":"Eloïse TEST"}',  'authenticated', 'authenticated'),
  (tests.uid('enzo'),    'enzo.test@capsul-france.com',    '{"full_name":"Enzo TEST"}',    'authenticated', 'authenticated'),
  (tests.uid('ancien'),  'ancien.test@capsul-france.com',  '{"full_name":"Ancien TEST"}',  'authenticated', 'authenticated'),
  (tests.uid('attente'), 'attente.test@capsul-france.com', '{"full_name":"Attente TEST"}', 'authenticated', 'authenticated');

-- Le compte externe date d'avant le contrôle du domaine : le trigger d'inscription le refuserait aujourd'hui.
-- On le crée trigger coupé, puis sa ligne public.users à la main, comme elle existerait.
alter table auth.users disable trigger on_auth_user_created;
insert into auth.users (id, email, raw_user_meta_data, aud, role)
values (tests.uid('externe'), 'externe.test@gmail.com', '{"full_name":"Externe TEST"}', 'authenticated', 'authenticated');
alter table auth.users enable trigger on_auth_user_created;
insert into public.users (id, email, full_name) values (tests.uid('externe'), 'externe.test@gmail.com', 'Externe TEST');

-- 2. Activation, rôle et fonctions, posés depuis le dashboard en production. Ancien est actif le temps de
--    créer ses données (fiche, client dont il est chargé), puis désactivé à la fin de ce fichier.
update public.users u
   set actif = v.actif, role = v.role, fonctions = v.fonctions
  from (values
    (tests.uid('alvin'),   true,  'admin',  '{gestion}'::text[]),
    (tests.uid('lucas'),   true,  'admin',  '{direction,charge}'::text[]),
    (tests.uid('quentin'), true,  'charge', '{charge}'::text[]),
    (tests.uid('eloise'),  true,  'charge', '{charge}'::text[]),
    (tests.uid('enzo'),    true,  'charge', '{deco}'::text[]),
    (tests.uid('ancien'),  true,  'charge', '{charge}'::text[]),
    (tests.uid('attente'), false, 'charge', '{}'::text[]),
    (tests.uid('externe'), false, 'charge', '{}'::text[])
  ) as v(id, actif, role, fonctions)
 where u.id = v.id;

-- 3. Villes (chiffres de test, pas ceux du catalogue)
insert into public.villes (id, nom, slug, habitants, etudiants, prix_m2_min, prix_m2_max, rendement_moyen_pct) values
  (tests.id('reims'),   'Reims',   'reims',   180000, 30000, 2000, 3200, 6.50),
  (tests.id('troyes'),  'Troyes',  'troyes',   60000,  8000, 1300, 2100, 7.80),
  (tests.id('epernay'), 'Épernay', 'epernay',  22000,  1000, 1800, 2600, 5.90);

-- 4. Fiches, une par compte, sans client rattaché (client_id reste vide)
insert into public.projects (id, name, address, city, ville, ville_id, charge_id, prix_achat, type_bien, status) values
  (tests.id('fiche_quentin'), '10 rue du Test',      '10 rue du Test',      'Reims',  'Reims',  tests.id('reims'),  tests.uid('quentin'), 150000, 'T2', 'simulation'),
  (tests.id('fiche_eloise'),  '20 avenue de l''Essai', '20 avenue de l''Essai', 'Troyes', 'Troyes', tests.id('troyes'), tests.uid('eloise'),   98000, 'T3', 'draft'),
  (tests.id('fiche_alvin'),   '30 place du Banc',    '30 place du Banc',    'Reims',  'Reims',  tests.id('reims'),  tests.uid('alvin'),   210000, 'T4', 'draft'),
  (tests.id('fiche_ancien'),  '40 impasse Fictive',  '40 impasse Fictive',  'Troyes', 'Troyes', tests.id('troyes'), tests.uid('ancien'),   75000, 'studio', 'validated');

-- 5. Photos : lignes project_images et fichiers du bucket public project-images.
--    Chemin réel (lib/supabase/storage.ts) : « <id de la fiche>/<type>-<rang>-<horodatage>.<ext> ».
insert into public.project_images (id, project_id, storage_path, public_url, nom_fichier, ordre, type) values
  (tests.id('photo_quentin'), tests.id('fiche_quentin'), tests.id('fiche_quentin') || '/cover-1-1764750000000.jpg',
   'http://localhost:54321/storage/v1/object/public/project-images/' || tests.id('fiche_quentin') || '/cover-1-1764750000000.jpg',
   'cover-1-1764750000000.jpg', 0, 'cover'),
  (tests.id('photo_eloise'),  tests.id('fiche_eloise'),  tests.id('fiche_eloise') || '/cover-1-1764750000000.jpg',
   'http://localhost:54321/storage/v1/object/public/project-images/' || tests.id('fiche_eloise') || '/cover-1-1764750000000.jpg',
   'cover-1-1764750000000.jpg', 0, 'cover'),
  (tests.id('photo_ancien'),  tests.id('fiche_ancien'),  tests.id('fiche_ancien') || '/cover-1-1764750000000.jpg',
   'http://localhost:54321/storage/v1/object/public/project-images/' || tests.id('fiche_ancien') || '/cover-1-1764750000000.jpg',
   'cover-1-1764750000000.jpg', 0, 'cover');

-- Fichiers : 4 dans project-images (2 pour la fiche de Quentin), 2 dans villes (envoyés par deux chargés).
-- owner et owner_id : le compte qui a envoyé le fichier, comme les pose le service Storage.
insert into storage.objects (bucket_id, name, owner, owner_id, metadata) values
  ('project-images', tests.id('fiche_quentin') || '/cover-1-1764750000000.jpg',     tests.uid('quentin'), tests.uid('quentin')::text, '{"mimetype":"image/jpeg","size":120000}'),
  ('project-images', tests.id('fiche_quentin') || '/secondary-2-1764750000001.jpg', tests.uid('quentin'), tests.uid('quentin')::text, '{"mimetype":"image/jpeg","size":95000}'),
  ('project-images', tests.id('fiche_eloise')  || '/cover-1-1764750000000.jpg',     tests.uid('eloise'),  tests.uid('eloise')::text,  '{"mimetype":"image/jpeg","size":110000}'),
  ('project-images', tests.id('fiche_ancien')  || '/cover-1-1764750000000.jpg',     tests.uid('ancien'),  tests.uid('ancien')::text,  '{"mimetype":"image/jpeg","size":80000}'),
  ('villes', 'reims/photo-1764750000000.jpg',  tests.uid('quentin'), tests.uid('quentin')::text, '{"mimetype":"image/jpeg","size":300000}'),
  ('villes', 'troyes/carte-1764750000000.png', tests.uid('eloise'),  tests.uid('eloise')::text,  '{"mimetype":"image/png","size":250000}');

-- 6. Partenaires
insert into public.partenaires (id, nom, categories, lien_convention) values
  (tests.id('vanetys'), 'VANETYS', '{courtier}',         'https://example.com/conventions/vanetys'),
  (tests.id('qlower'),  'QLOWER',  '{expert_comptable}', 'https://example.com/conventions/qlower');

-- 7. Clients. Un client signé a une date de signature (contrainte clients_signature_ou_reprise).
--    client_sans vient de la reprise Notion : notion_id et import_notion ne se posent qu'en reprise
--    (capsul.reprise = 'on', réglage du script de reprise), d'où ce réglage le temps de son insertion.
insert into public.clients (id, nom, charge_id, date_signature_contrat, budget, exploitations_recherchees, origine, apporteur_partenaire_id) values
  (tests.id('client_eloise'),  'Martin Exemple',      tests.uid('eloise'),  '2026-11-02', 150000, '{lld}',     'site',      null),
  (tests.id('client_ancien'),  'Bernard Ancien',      tests.uid('ancien'),  '2025-06-01', 120000, '{lld,lcd}', 'publicite', null),
  (tests.id('client_quentin'), 'Kévin de Testeville', tests.uid('quentin'), '2026-09-20', 200000, '{lcd}',     'partenaire', tests.id('vanetys'));

set local capsul.reprise = 'on';
insert into public.clients (id, nom, date_signature_contrat, origine, notion_id, import_notion)
values (tests.id('client_sans'), 'Mathilde et Paul', '2026-10-15', 'recommandation_client',
        'notion-test-client-sans', '{"source": "test"}');
set local capsul.reprise = 'off';

-- Personnes : téléphones en E.164, adresses en minuscules
insert into public.contacts (id, client_id, prenom, nom, email, telephone, est_principal) values
  (tests.id('contact_eloise'),   tests.id('client_eloise'),  'Martin',   'Exemple',      'martin.exemple@example.com',   '+33611000001', true),
  (tests.id('contact_eloise_2'), tests.id('client_eloise'),  'Léa',      'Exemple',      null,                           '+33611000002', false),
  (tests.id('contact_sans'),     tests.id('client_sans'),    'Mathilde', 'Essai',        'mathilde.essai@example.com',   '+33611000003', true),
  (tests.id('contact_ancien'),   tests.id('client_ancien'),  'Bernard',  'Ancien',       'bernard.ancien@example.com',   null,           true),
  (tests.id('contact_quentin'),  tests.id('client_quentin'), 'Kévin',    'de Testeville', 'kevin.testeville@example.com', '+33611000004', true);

-- Villes recherchées (epernay n'en fait pas partie)
insert into public.client_villes (client_id, ville_id) values
  (tests.id('client_eloise'),  tests.id('reims')),
  (tests.id('client_eloise'),  tests.id('troyes')),
  (tests.id('client_sans'),    tests.id('reims')),
  (tests.id('client_quentin'), tests.id('troyes'));

-- 8. Opération de client_eloise, référente eloise, avec enzo en déco. Les intervenants sont insérés « sans
--    doublon » : si un trigger d'un sprint suivant les pose déjà (référent, déco par défaut), rien ne change.
insert into public.operations (id, client_id, adresse, ville_id, type_bien, nature, exploitations, etape, statut, charge_id, date_compromis)
values (tests.id('operation_eloise'), tests.id('client_eloise'), '5 rue de la Recette', tests.id('reims'), 'T2', 'locatif',
        '{lld}', 'compromis', 'en_cours', tests.uid('eloise'), '2026-11-20');
insert into public.operation_membres (operation_id, user_id, role) values
  (tests.id('operation_eloise'), tests.uid('eloise'), 'charge'),
  (tests.id('operation_eloise'), tests.uid('enzo'),   'deco')
on conflict (operation_id, user_id) do nothing;

-- 9. Ni tâche ni notification au départ (voir l'en-tête). Ancien quitte l'équipe : son compte est désactivé, ses
--    données restent
delete from public.notifications;
delete from public.taches;
update public.users set actif = false where id = tests.uid('ancien');

-- 10. Contrôle du jeu de données : un écart ici fausserait tous les tests, on s'arrête tout de suite
do $$
begin
  if (select count(*) from public.users) <> 8
     or (select count(*) from public.users where actif) <> 5
     or (select count(*) from public.users where actif and role = 'admin') <> 2
     or (select count(*) from public.projects) <> 4
     or (select count(*) from public.clients) <> 4
     or (select count(*) from public.contacts) <> 5
     or (select count(*) from public.client_villes) <> 4
     or (select count(*) from public.operation_membres where operation_id = tests.id('operation_eloise')) <> 2
     or (select charge_id from public.clients where id = tests.id('client_ancien')) is distinct from tests.uid('ancien')
     or exists (select 1 from public.taches) or exists (select 1 from public.notifications)
  then
    raise exception 'donnees_test.sql : jeu de données incomplet (comptes, fiches, clients ou intervenants)';
  end if;
end $$;

commit;
