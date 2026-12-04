-- 08. Session de l'API : ce fichier est joué dans une session ouverte comme celle de PostgREST (rôle de
-- connexion authenticator, puis rôle authenticated et jeton du compte), et non sous postgres comme les autres :
-- test/rls/lancer.sh joue ainsi tout fichier dont le nom finit par « _api.sql ».
-- Il vérifie la garde de private.en_reprise() (session_user <> 'authenticator') : le réglage capsul.reprise,
-- posé par le script de reprise, ne doit jamais ouvrir les colonnes de la reprise ni les colonnes d'audit à une
-- requête de l'API, même si elle parvient à le poser. Les autres fichiers tournent sous la session postgres et
-- ne peuvent pas le voir.
-- Il vérifie aussi les écritures de service_role (traitements serveur prévus par la spécification, clé de
-- service) : les triggers SECURITY INVOKER et les index sur private.normaliser() s'exécutent avec ses droits.
-- La session authenticator charge pg-safeupdate : toute modification ou suppression a une clause where.
-- Sources : spécification 2.1 (private.en_reprise), conventions des triggers (section 2), 2.6 (b_audit,
-- b_figer_reprise, b_clients_avant ; service_role pour les mails entrants), 2.7 (reserver_notifications_email).
begin;
set local search_path = public, extensions;   -- pgTAP (la session postgres l'a par sa configuration)
set local client_min_messages = warning;
set local role authenticated;
select plan(13);

select tests.se_connecter('quentin');
set local capsul.reprise = 'on';
select is(tests.valeur($$select session_user::text || ' ' || current_user::text$$), 'authenticator authenticated',
  'La session est celle de l''API : connexion authenticator, rôle authenticated');
select is(tests.valeur($$select private.en_reprise()::text$$), 'false',
  'Une session de l''API qui pose capsul.reprise n''est pas en reprise');
select is(tests.executer($$insert into public.clients (origine, nom, date_signature_contrat, notion_id, import_notion, created_by, created_at)
                           values ('site', 'Client Reprise Forgee Essai', current_date, 'notion-forge', '{"forge": true}',
                                   tests.uid('eloise'), '2001-01-01')$$), '1',
  'Quentin crée un client en posant capsul.reprise et des colonnes de reprise et d''audit forgées');
select is(tests.valeur($$select (notion_id is null and import_notion is null and created_by = tests.uid('quentin')
                                 and created_at > '2026-01-01')::text
                          from public.clients where nom = 'Client Reprise Forgee Essai'$$), 'true',
  'notion_id, import_notion, created_by et created_at restent posés par la base malgré capsul.reprise');
select is(tests.executer($$update public.clients set notion_id = 'notion-autre' where id = tests.id('client_sans')$$), '1',
  'Quentin modifie notion_id d''un client repris, sans chargé, en posant capsul.reprise');
select is(tests.valeur($$select notion_id from public.clients where id = tests.id('client_sans')$$), 'notion-test-client-sans',
  'notion_id d''un client repris ne change pas depuis l''API, même avec capsul.reprise');
select matches(tests.executer($$insert into public.clients (origine, nom, date_signature_contrat, charge_id)
                                values ('site', 'Client Charge Inactif Reprise Essai', current_date, tests.uid('ancien'))$$),
  '^erreur .*compte_inactif', 'Même avec capsul.reprise, un client ne se crée pas depuis l''API avec un chargé inactif');

-- service_role, sans jeton d'utilisateur (la RLS ne s'applique pas à lui) : il écrit dans clients, partenaires et
-- contacts, les gardes des triggers s'appliquent toujours, et aucune table de private ne lui est ouverte.
select tests.service();
select is(tests.valeur($$select session_user::text || ' ' || current_user::text$$), 'authenticator service_role',
  'La session agit maintenant comme un traitement serveur : connexion authenticator, rôle service_role');
select is(tests.executer($$insert into public.contacts (client_id, prenom, nom, email)
                           values (tests.id('client_eloise'), 'Serveur', 'Essai', 'serveur.essai@example.com')$$), '1',
  'service_role ajoute une personne (trigger b_dates)');
select is(tests.executer($$insert into public.clients (origine, nom, date_signature_contrat) values ('site', 'Client Serveur Essai', current_date)$$), '1',
  'service_role crée un client (b_audit, b_clients_avant, b_figer_reprise, index sur private.normaliser)');
select is(tests.executer($$insert into public.partenaires (nom) values ('Partenaire Serveur Essai')$$), '1',
  'service_role ajoute un partenaire (b_audit, index sur private.normaliser)');
select matches(tests.executer($$insert into public.clients (origine, nom, date_signature_contrat, charge_id)
                                values ('site', 'Client Serveur Inactif Essai', current_date, tests.uid('ancien'))$$),
  '^erreur .*compte_inactif', 'service_role ne crée pas de client avec un chargé inactif (b_clients_avant)');
select matches(tests.compter($$select 1 from private.fiches_supprimees$$), '^erreur 42501',
  'service_role ne lit aucune table de private (private.fiches_supprimees)');

select * from finish();
rollback;
