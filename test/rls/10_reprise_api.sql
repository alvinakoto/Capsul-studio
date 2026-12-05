-- 10. Schéma de la reprise depuis une session de l'API (connexion authenticator, comme PostgREST) : ni un compte
-- connecté, ni anon, ni service_role ne lit ou n'écrit dans le schéma reprise, même en posant capsul.reprise.
begin;
set local search_path = public, extensions;   -- pgTAP (la session postgres l'a par sa configuration)
set local client_min_messages = warning;
set local role authenticated;
select plan(6);

select tests.se_connecter('alvin');   -- compte admin actif
set local capsul.reprise = 'on';
select matches(tests.valeur($$select count(*)::text from reprise.notion_brut$$), '^erreur 42501 ',
  'Un admin connecté ne lit pas reprise.notion_brut, même avec capsul.reprise');
select matches(tests.executer($$insert into reprise.anomalies (gravite, code, message) values ('info', 'essai', 'essai')$$),
  '^erreur 42501 ', 'Un admin connecté n''écrit pas dans reprise.anomalies');

select tests.anonyme();
select matches(tests.valeur($$select count(*)::text from reprise.correspondances$$), '^erreur 42501 ',
  'anon ne lit pas reprise.correspondances');

select tests.service();
select is(tests.valeur($$select session_user::text || ' ' || current_user::text$$), 'authenticator service_role',
  'La session agit comme un traitement serveur : connexion authenticator, rôle service_role');
select matches(tests.valeur($$select count(*)::text from reprise.notion_brut$$), '^erreur 42501 ',
  'service_role ne lit pas reprise.notion_brut : le schéma n''est ouvert qu''au rôle postgres des scripts');
select matches(tests.executer($$delete from reprise.correspondances where rang = 0$$), '^erreur 42501 ',
  'service_role n''efface pas les correspondances');

select * from finish();
rollback;
