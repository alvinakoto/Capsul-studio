-- 05. Fonctions du sprint 1 : clients_similaires (doublons proposés pendant la saisie) et creer_client (un client,
-- ses personnes et ses villes en un seul appel, y compris pour un collègue).
-- Sources : spécification 2.7, section 9 (écran Nouveau client), section 11 (recette S1).
-- Hypothèse : les clés du jsonb de creer_client sont les noms des colonnes (nom, charge_id, date_signature_contrat,
-- origine, budget, exploitations_recherchees... ; prenom, nom, email, telephone, est_principal pour une personne).
-- Les deux exemples de la recette S1 (section 11) sont des noms de vrais clients : ils sont remplacés ici par des
-- noms inventés qui posent exactement les mêmes cas (accents et majuscules d'un nom à particule, ordre des
-- prénoms d'un couple). Aucune donnée réelle dans ce dépôt de tests.
begin;
set local client_min_messages = warning;
select plan(39);

-- 0. La recherche par nom de clients_similaires passe par l'index trigramme clients_nom_trgm : sans parcours
--    séquentiel permis, le compteur d'index de la transaction augmente. Premier appel de la session, pour que
--    le plan de la fonction soit calculé avec ce réglage.
select pg_catalog.pg_stat_get_xact_numscans('public.clients_nom_trgm'::pg_catalog.regclass) as scans_avant \gset
select tests.se_connecter('eloise');
select pg_catalog.set_config('enable_seqscan', 'off', true);
select is(tests.compter($$select 1 from public.clients_similaires('Kevin De Testeville', '{}', '{}') where id = tests.id('client_quentin')$$), '1',
  'Sans parcours séquentiel permis, « Kevin De Testeville » propose toujours « Kévin de Testeville »');
select pg_catalog.set_config('enable_seqscan', 'on', true);
select tests.revenir();
select cmp_ok(pg_catalog.pg_stat_get_xact_numscans('public.clients_nom_trgm'::pg_catalog.regclass), '>', :scans_avant::bigint,
  'La recherche par nom de clients_similaires utilise l''index trigramme clients_nom_trgm');

-- 1. clients_similaires : au plus 5 candidats, score 1 sur une adresse ou un téléphone identique, sinon
--    similarité du nom sans accents ni majuscules
select tests.se_connecter('eloise');
select is(tests.compter($$select 1 from public.clients_similaires('Kevin De Testeville', '{}', '{}') where id = tests.id('client_quentin')$$), '1',
  '« Kevin De Testeville » propose « Kévin de Testeville » (accents et majuscules ignorés)');
select is(tests.valeur($$select charge_nom from public.clients_similaires('Kevin De Testeville', '{}', '{}') where id = tests.id('client_quentin')$$),
  'Quentin TEST', 'Le candidat est présenté avec le nom de son chargé');
select is(tests.compter($$select 1 from public.clients_similaires('Paul et Mathilde', '{}', '{}') where id = tests.id('client_sans')$$), '1',
  '« Paul et Mathilde » propose « Mathilde et Paul » (ordre des prénoms indifférent)');
select is(tests.valeur($$select (score = 1)::text from public.clients_similaires('Nom Sans Rapport', array['martin.exemple@example.com'], '{}')
                          where id = tests.id('client_eloise')$$), 'true',
  'Une adresse identique à celle d''une personne donne le score 1');
select is(tests.compter($$select 1 from public.clients_similaires('Nom Sans Rapport', array['  Martin.Exemple@Example.com '], '{}')
                           where id = tests.id('client_eloise')$$), '1',
  'Une adresse saisie en majuscules, avec des espaces autour, retrouve la personne du client');
select is(tests.valeur($$select (score = 1)::text from public.clients_similaires('Nom Sans Rapport', '{}', array['+33611000004'])
                          where id = tests.id('client_quentin')$$), 'true',
  'Un téléphone identique à celui d''une personne donne le score 1');
select is(tests.compter($$select 1 from public.clients_similaires('Zéphyrin Quintessence', '{}', '{}')$$), '0',
  'Un nom sans rapport ne propose aucun client');
select tests.revenir();
select is(tests.executer($$insert into public.clients (origine, nom, date_signature_contrat) select 'site', 'Homonyme Essai', current_date from generate_series(1, 7)$$), '7',
  'Préparation : 7 clients portent le même nom');
select tests.se_connecter('eloise');
select is(tests.compter($$select 1 from public.clients_similaires('Homonyme Essai', '{}', '{}')$$), '5',
  'clients_similaires ne renvoie jamais plus de 5 candidats');
select tests.se_connecter('attente');
select matches(tests.compter($$select 1 from public.clients_similaires('Kevin De Testeville', array['martin.exemple@example.com'], '{}')$$),
  '^(0$|erreur)', 'Un compte inactif n''obtient aucun candidat');
select tests.anonyme();
select matches(tests.compter($$select 1 from public.clients_similaires('Kevin De Testeville', '{}', '{}')$$), '^erreur 42501',
  'anon n''exécute pas clients_similaires');

-- 2. creer_client : un couple avec deux téléphones, en un seul appel
select tests.se_connecter('eloise');
select coalesce(tests.valeur($$select public.creer_client(
    jsonb_build_object('nom', 'Julie et Thomas Essai', 'charge_id', auth.uid(), 'date_signature_contrat', '2026-12-01',
                       'origine', 'site', 'budget', 180000, 'exploitations_recherchees', jsonb_build_array('lld')),
    jsonb_build_array(
      jsonb_build_object('prenom', 'Julie', 'nom', 'Essai', 'email', 'julie.essai@example.com', 'telephone', '+33622000001', 'est_principal', true),
      jsonb_build_object('prenom', 'Thomas', 'nom', 'Essai', 'telephone', '+33622000002')),
    array[tests.id('reims')])$$), 'aucune valeur') as id_couple \gset
select tests.revenir();
select is(tests.valeur($$select id::text from public.clients where nom = 'Julie et Thomas Essai'$$), :'id_couple'::text,
  'creer_client crée le couple et renvoie l''identifiant du client créé');
select is(tests.compter($$select 1 from public.contacts c join public.clients cl on cl.id = c.client_id
                           where cl.nom = 'Julie et Thomas Essai' and c.telephone in ('+33622000001', '+33622000002')$$), '2',
  'Les deux personnes du couple sont créées, chacune avec son téléphone');
select is(tests.compter($$select 1 from public.contacts c join public.clients cl on cl.id = c.client_id
                           where cl.nom = 'Julie et Thomas Essai' and c.est_principal$$), '1',
  'Le couple a une seule personne principale');

-- 3. Quentin crée un client pour Eloïse (recette S1) : client, personne et villes créés, Eloïse chargée
select tests.se_connecter('quentin');
select matches(coalesce(tests.valeur($$select public.creer_client(
    jsonb_build_object('nom', 'Client Pour Eloise Essai', 'charge_id', tests.uid('eloise'), 'date_signature_contrat', '2026-12-02',
                       'origine', 'reseau_equipe'),
    jsonb_build_array(jsonb_build_object('prenom', 'Sarah', 'nom', 'Essai', 'email', 'sarah.essai@example.com',
                                         'telephone', '+33622000003', 'est_principal', true)),
    array[tests.id('reims'), tests.id('troyes')])::text$$), 'aucune valeur'),
  '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$', 'Quentin crée un client pour Eloïse');
select tests.revenir();
select is(tests.valeur($$select charge_id::text from public.clients where nom = 'Client Pour Eloise Essai'$$), tests.uid('eloise')::text,
  'Eloïse est la chargée du client créé par Quentin');
select is(tests.valeur($$select created_by::text from public.clients where nom = 'Client Pour Eloise Essai'$$), tests.uid('quentin')::text,
  'Quentin est l''auteur du client');
select is(tests.compter($$select 1 from public.contacts c join public.clients cl on cl.id = c.client_id where cl.nom = 'Client Pour Eloise Essai'$$), '1',
  'La personne du client est créée');
select is(tests.compter($$select 1 from public.client_villes v join public.clients cl on cl.id = v.client_id where cl.nom = 'Client Pour Eloise Essai'$$), '2',
  'Les 2 villes recherchées du client sont créées');
select tests.se_connecter('quentin');
select is(tests.executer($$update public.clients set notes = 'par Quentin' where nom = 'Client Pour Eloise Essai'$$), '0',
  'Quentin, ni chargé ni intervenant, ne modifie plus ce client une fois Eloïse chargée (option 2)');

-- 4. creer_client ne lit qu'une liste de colonnes : toute autre clé (stade, notion_id, import_notion, auteur,
--    faute de frappe) est refusée par champ_non_autorise, dans le client comme dans une personne. Les adresses
--    sont enregistrées en minuscules, sans espaces autour.
select tests.se_connecter('eloise');
select matches(coalesce(tests.valeur($$select public.creer_client(
    jsonb_build_object('nom', 'Client Cles Forgees Essai', 'charge_id', auth.uid(), 'date_signature_contrat', '2026-12-02', 'origine', 'site',
                       'stade', 'prospect', 'notion_id', 'notion-forge', 'import_notion', jsonb_build_object('forge', true),
                       'created_by', tests.uid('alvin')),
    '[]'::jsonb, '{}'::uuid[])::text$$), 'aucune valeur'),
  '^erreur .*champ_non_autorise',
  'creer_client refuse stade, notion_id, import_notion et created_by (champ_non_autorise)');
select tests.revenir();
select is(tests.compter($$select 1 from public.clients where nom = 'Client Cles Forgees Essai'
                           and (stade <> 'client' or notion_id is not null or import_notion is not null or created_by <> tests.uid('eloise'))$$), '0',
  'stade, notion_id, import_notion et created_by envoyés à creer_client ne sont pas repris');
select tests.se_connecter('eloise');
select matches(tests.valeur($$select public.creer_client(
    jsonb_build_object('nom', 'Client Faute Essai', 'date_signature_contrat', '2026-12-02', 'origine', 'site', 'note', 'à rappeler'),
    '[]'::jsonb, '{}'::uuid[])::text$$), '^erreur .*champ_non_autorise',
  'creer_client refuse une clé inconnue du client (faute de frappe « note ») au lieu de l''ignorer');
select matches(tests.valeur($$select public.creer_client(
    jsonb_build_object('nom', 'Client Personne Essai', 'date_signature_contrat', '2026-12-02', 'origine', 'site'),
    jsonb_build_array(jsonb_build_object('prenom', 'Léo', 'mail', 'leo.essai@example.com')), '{}'::uuid[])::text$$),
  '^erreur .*champ_non_autorise', 'creer_client refuse une clé inconnue dans une personne (« mail »)');
select matches(coalesce(tests.valeur($$select public.creer_client(
    jsonb_build_object('nom', 'Client Casse Essai', 'date_signature_contrat', '2026-12-02', 'origine', 'site'),
    jsonb_build_array(jsonb_build_object('prenom', 'Julie', 'email', ' Julie.Casse@Example.com ')), '{}'::uuid[])::text$$), 'aucune valeur'),
  '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$', 'creer_client accepte une adresse en majuscules, avec des espaces autour');
select tests.revenir();
select is(tests.valeur($$select c.email from public.contacts c join public.clients cl on cl.id = c.client_id where cl.nom = 'Client Casse Essai'$$),
  'julie.casse@example.com', 'L''adresse de la personne est enregistrée en minuscules et sans espaces');

-- 5. Chargé inactif : refus, et rien n'est créé
select tests.se_connecter('quentin');
select matches(tests.valeur($$select public.creer_client(
    jsonb_build_object('nom', 'Client Charge Inactif Essai', 'charge_id', tests.uid('ancien'), 'date_signature_contrat', '2026-12-02', 'origine', 'site'),
    jsonb_build_array(jsonb_build_object('prenom', 'Romain', 'nom', 'Essai', 'email', 'romain.essai@example.com', 'est_principal', true)),
    array[tests.id('reims')])::text$$), '^erreur .*compte_inactif', 'creer_client refuse un chargé inactif (compte_inactif)');
select tests.revenir();
select is(tests.compter($$select 1 from public.clients where nom = 'Client Charge Inactif Essai'$$), '0',
  'Aucun client n''est créé quand le chargé est inactif');
select is(tests.compter($$select 1 from public.contacts where email = 'romain.essai@example.com'$$), '0',
  'Aucune personne n''est créée quand le chargé est inactif');

-- 6. Tout ou rien : une personne invalide annule tout l'appel
select tests.se_connecter('quentin');
select matches(tests.valeur($$select public.creer_client(
    jsonb_build_object('nom', 'Client Telephone Invalide Essai', 'charge_id', auth.uid(), 'date_signature_contrat', '2026-12-02', 'origine', 'site'),
    jsonb_build_array(jsonb_build_object('prenom', 'Lina', 'nom', 'Essai', 'telephone', '06 22 00 00 04', 'est_principal', true)),
    '{}'::uuid[])::text$$), '^erreur', 'creer_client refuse une personne dont le téléphone n''est pas en E.164');
select tests.revenir();
select is(tests.compter($$select 1 from public.clients where nom = 'Client Telephone Invalide Essai'$$), '0',
  'Le client n''est pas créé non plus : tout ou rien');

-- 7. Compte inactif et anon. Un compte inactif n'apprend pas si le chargé choisi est actif : même refus
--    (acces_refuse, 42501) pour un chargé actif ou inactif, et la RLS refuse une insertion directe avant tout
--    contrôle du chargé.
select tests.se_connecter('attente');
select matches(tests.valeur($$select public.creer_client(
    jsonb_build_object('nom', 'Client Attente Essai', 'date_signature_contrat', '2026-12-02', 'origine', 'site'),
    '[]'::jsonb, '{}'::uuid[])::text$$), '^erreur', 'Un compte inactif ne crée pas de client par creer_client');
select matches(tests.valeur($$select public.creer_client(
    jsonb_build_object('nom', 'Client Sonde Essai', 'date_signature_contrat', '2026-12-02', 'charge_id', tests.uid('ancien')),
    '[]'::jsonb, '{}'::uuid[])::text$$), '^erreur 42501 acces_refuse',
  'Un compte inactif reçoit acces_refuse, et non compte_inactif, en choisissant un chargé inactif');
select matches(tests.valeur($$select public.creer_client(
    jsonb_build_object('nom', 'Client Sonde Essai', 'date_signature_contrat', '2026-12-02', 'charge_id', tests.uid('quentin')),
    '[]'::jsonb, '{}'::uuid[])::text$$), '^erreur 42501 acces_refuse',
  'Un compte inactif reçoit la même réponse en choisissant un chargé actif');
select matches(tests.executer($$insert into public.clients (nom, date_signature_contrat, charge_id)
                                values ('Client Sonde Essai', current_date, tests.uid('ancien'))$$),
  '^erreur 42501 new row violates row-level security',
  'Une insertion directe par un compte inactif est refusée par la RLS, sans dire si le chargé choisi est actif');
select tests.revenir();
select is(tests.compter($$select 1 from public.clients where nom = 'Client Attente Essai'$$), '0', 'Aucun client n''est créé par un compte inactif');
select tests.anonyme();
select matches(tests.valeur($$select public.creer_client(
    jsonb_build_object('nom', 'Client Anonyme Essai', 'date_signature_contrat', '2026-12-02', 'origine', 'site'),
    '[]'::jsonb, '{}'::uuid[])::text$$), '^erreur 42501', 'anon n''exécute pas creer_client');

select * from finish();
rollback;
