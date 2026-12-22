-- 16. Fil et notifications en session de l'API (fichier joué comme une session de PostgREST : connexion
-- authenticator, puis rôle authenticated et jeton du compte ; voir 08_session_api.sql). Il vérifie que le réglage
-- capsul.reprise, s'il est posé par une requête de l'API, n'ouvre rien : un commentaire garde l'heure de la base
-- et ses mentions relevées, et prévient la personne mentionnée. Il vérifie aussi que la clé de service exécute la
-- réservation et le marquage des mails rapides dans une session de l'API.
-- La session authenticator charge pg-safeupdate : toute modification ou suppression a une clause where.
-- Sources : spécification 2.1 (private.en_reprise), 2.6 (b_activites_avant, c_activites_apres), 2.7
-- (reserver_notifications_email), section 6.
begin;
set local search_path = public, extensions;   -- pgTAP (la session postgres l'a par sa configuration)
set local client_min_messages = warning;
set local role authenticated;
select plan(7);

select tests.se_connecter('quentin');
set local capsul.reprise = 'on';
select is(tests.valeur($$select session_user::text || ' ' || current_user::text || ' ' || private.en_reprise()::text$$),
  'authenticator authenticated false', 'Session de l''API : capsul.reprise posé n''est pas une reprise');
select is(tests.executer($$insert into public.activites (client_id, operation_id, type, contenu)
                           values (tests.id('client_eloise'), tests.id('operation_eloise'), 'commentaire',
                                   'Depuis l''API <@' || tests.uid('eloise') || '>')$$), '1',
  'Quentin commente l''opération d''Eloïse en la mentionnant');
select is(tests.valeur($$select mentions::text || ' ' || (created_at = pg_catalog.now())::text || ' ' || (auteur_id = auth.uid())::text
                           from public.activites where contenu like 'Depuis l''API%'$$),
  '{0a000000-0000-4000-8000-000000000004} true true', 'Heure, auteur et mentions posés par la base malgré capsul.reprise');
select is(tests.executer($$update public.activites set supprime_le = pg_catalog.now() where contenu like 'Depuis l''API%'$$), '1',
  'Quentin retire son commentaire');
select tests.se_connecter('eloise');
select is(tests.compter($$select 1 from public.notifications where type = 'mention'$$), '0',
  'La mention non lue disparaît avec le commentaire retiré');

-- Clé de service : réservation et marquage des mails rapides dans une session de l'API
select tests.service();
select is(tests.compter($$select * from public.reserver_notifications_email(20)$$), '0',
  'La clé de service réserve les mails rapides (rien n''attend depuis 5 minutes)');
select is(tests.valeur($$select public.marquer_notifications_email('{}', true)::text$$), '0',
  'La clé de service note les envois');

select * from finish();
rollback;
