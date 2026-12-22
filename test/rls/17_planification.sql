-- 17. Tâches planifiées (migration v2_planification, sprint 3) : appel des routes /api/cron/* (adresse et secrets
-- lus dans Vault, en-têtes, délai), condition de capsul-notifications (mail rapide en attente, de 7 h à 20 h à
-- Paris), contrôle des réponses (capsul-controle), ménage (capsul-menage) et état pour les admins
-- (etat_planification). Sur le banc, pg_cron ne peut pas s'installer (base différente de cron.database_name) :
-- les tâches elles-mêmes sont essayées à part (supabase/retour_arriere/README.md, section 15) ; pg_net s'installe
-- mais n'envoie rien (son processus sert la base postgres) : les appels restent dans net.http_request_queue, où
-- ce fichier les lit, et les réponses sont simulées dans net._http_response.
-- Sources : spécification, section 6 (« Tâches planifiées », « Appels HTTP », « Pannes visibles »).
begin;
set local client_min_messages = warning;
select plan(24);

-- 1. Structure et droits --------------------------------------------------------------------------------------
select is(tests.valeur($$select string_agg(extname, ',' order by extname) from pg_catalog.pg_extension where extname in ('pg_net', 'pg_cron')$$),
  'pg_net', 'pg_net est installée ; pg_cron non (banc : base différente de cron.database_name)');
select is(tests.valeur($$select (c.relrowsecurity and not pg_catalog.has_table_privilege('authenticated', c.oid, 'select')
                                 and not pg_catalog.has_table_privilege('service_role', c.oid, 'select'))::text
                           from pg_catalog.pg_class c where c.oid = 'private.appels_planifies'::pg_catalog.regclass$$), 'true',
  'Les appels notés ne se lisent pas depuis l''API');
select tests.se_connecter('quentin');
select matches(tests.executer($$select private.appeler_route('/api/cron/notifications')$$), '^erreur 42501',
  'Personne n''appelle une route planifiée depuis l''application');
select matches(tests.compter($$select * from public.etat_planification()$$), '^erreur 42501 acces_refuse',
  'L''état des tâches planifiées est réservé aux admins');
select tests.anonyme();
select matches(tests.compter($$select * from public.etat_planification()$$), '^erreur 42501',
  'Sans compte, l''état des tâches planifiées est refusé');
select tests.revenir();

-- 2. Secret absent : rien n'est appelé, l'incident est noté une fois par heure ------------------------------
select is(tests.valeur($$select coalesce(private.appeler_route('/api/cron/notifications')::text, 'aucun appel')$$), 'aucun appel',
  'Sans secret dans Vault, la route n''est pas appelée');
select is(tests.valeur($$select coalesce(private.appeler_route('/api/cron/notifications')::text, 'aucun appel')$$), 'aucun appel',
  'Second passage dans l''heure');
select is(tests.valeur($$select count(*)::text || ' ' || min(detail) from private.journal_cron$$),
  '1 /api/cron/notifications non appelée : secret studio_url ou cron_secret absent de Vault',
  'L''incident « secret absent » n''est noté qu''une fois dans l''heure');
select is(tests.compter($$select 1 from net.http_request_queue$$), '0', 'Aucune requête en file');

-- 3. Avec les secrets : appel de la route ---------------------------------------------------------------------
select vault.create_secret('https://studio.example/', 'studio_url');
select vault.create_secret('secret-de-test-cron', 'cron_secret');
select vault.create_secret('secret-de-test-vercel', 'vercel_bypass');
create temporary table appel (id bigint) on commit drop;
insert into appel select private.appeler_route('/api/cron/notifications');
select is(tests.valeur($$select q.method || ' ' || q.url || ' ' || (q.headers->>'Authorization') || ' ' || (q.headers->>'x-vercel-protection-bypass')
                                || ' ' || q.timeout_milliseconds::text
                           from net.http_request_queue q where q.id = (select id from pg_temp.appel)$$),
  'POST https://studio.example/api/cron/notifications Bearer secret-de-test-cron secret-de-test-vercel 30000',
  'Appel POST de la route : adresse sans double barre, secret, contournement de la protection Vercel, délai de 30 s');
select is(tests.valeur($$select chemin || ' ' || (controle_le is null)::text from private.appels_planifies where id = (select id from pg_temp.appel)$$),
  '/api/cron/notifications true', 'L''appel est noté avec sa route, pas encore contrôlé');
delete from vault.secrets where name = 'vercel_bypass';
delete from appel;
insert into appel select private.appeler_route('/api/cron/essai');
select is(tests.valeur($$select (q.headers ? 'x-vercel-protection-bypass')::text from net.http_request_queue q
                          where q.id = (select id from pg_temp.appel)$$), 'false',
  'Sans secret vercel_bypass (production), l''en-tête de contournement n''est pas envoyé');

-- 4. capsul-notifications : seulement s'il y a un mail rapide en attente, de 7 h à 20 h à Paris -------------
delete from net.http_request_queue;
select private.cron_notifications();
select is(tests.compter($$select 1 from net.http_request_queue$$), '0', 'Aucun mail en attente : la route n''est pas appelée');
insert into public.notifications (destinataire_id, type, lien, cle_dedup, email_mode, created_at)
values (tests.uid('quentin'), 'mention', '/clients', 'essai:recente', 'rapide', now() - interval '2 minutes');
select private.cron_notifications();
select is(tests.compter($$select 1 from net.http_request_queue$$), '0', 'Une mention de moins de 5 minutes n''appelle pas la route');
update public.notifications set created_at = now() - interval '6 minutes' where cle_dedup = 'essai:recente';
select private.cron_notifications();
select is(tests.compter($$select 1 from net.http_request_queue where url like '%/api/cron/notifications'$$),
  case when date_part('hour', now() at time zone 'Europe/Paris') between 7 and 19 then '1' else '0' end,
  'Mention en attente depuis 6 minutes : route appelée de 7 h à 20 h à Paris, pas en dehors');

-- 5. capsul-controle : réponses examinées une fois ------------------------------------------------------------
delete from private.journal_cron;
insert into private.appels_planifies (id, chemin, created_at) values
  (900001, '/api/cron/notifications', now() - interval '10 minutes'),
  (900002, '/api/cron/notifications', now() - interval '10 minutes'),
  (900003, '/api/cron/notifications', now() - interval '10 minutes'),
  (900004, '/api/cron/notifications', now() - interval '2 hours');
insert into net._http_response (id, status_code, content, timed_out, error_msg) values
  (900001, 401, '{"erreur":"secret_invalide"}', false, null),
  (900002, 200, '{"envoyes":2}', false, null),
  (900003, null, null, true, 'Timeout of 30000 ms reached');
select private.cron_controle();
select is(tests.valeur($$select string_agg(coalesce(statut::text, '-') || ' ' || detail, ' | ' order by detail) from private.journal_cron$$),
  '- /api/cron/notifications : aucune réponse au bout d''une heure (appel 900004) | - /api/cron/notifications : délai de 30 s dépassé (appel 900003) | 401 /api/cron/notifications : HTTP 401 (appel 900001) : {"erreur":"secret_invalide"}',
  'Un 401, un délai dépassé et un appel sans réponse deviennent des incidents ; la réponse 200 non');
select is(tests.compter($$select 1 from private.appels_planifies where id between 900001 and 900004 and controle_le is null$$), '0',
  'Les 4 appels sont marqués contrôlés');
select private.cron_controle();
select is(tests.compter($$select 1 from private.journal_cron$$), '3', 'Un second contrôle ne note rien de plus');

-- 6. etat_planification (admins) ------------------------------------------------------------------------------
select tests.se_connecter('alvin');
select is(tests.compter($$select 1 from public.etat_planification() where detail like '%(appel 9000%'$$), '3',
  'Alvin voit les 3 incidents');
select is(tests.compter($$select 1 from public.etat_planification() where detail like 'pg_cron n''est pas activé%'$$), '1',
  'pg_cron absent : signalé comme un incident (aucune tâche ne tourne)');
select tests.revenir();
update private.journal_cron set created_at = now() - interval '8 days' where detail like '%(appel 900001)%';
select tests.se_connecter('lucas');
select is(tests.compter($$select 1 from public.etat_planification() where detail like '%(appel 9000%'$$), '2',
  'Un incident de plus de 7 jours n''est plus montré');
select tests.revenir();

-- 7. capsul-menage : rétention ----------------------------------------------------------------------------------
insert into public.notifications (destinataire_id, type, lien, cle_dedup, lue_le) values
  (tests.uid('quentin'), 'rejoint', '/operations', 'essai:lue-vieille', now() - interval '91 days'),
  (tests.uid('quentin'), 'rejoint', '/operations', 'essai:lue-recente', now() - interval '10 days'),
  (tests.uid('quentin'), 'rejoint', '/operations', 'essai:non-lue', null);
update public.notifications set created_at = now() - interval '200 days' where cle_dedup = 'essai:non-lue';
update private.journal_cron set created_at = now() - interval '91 days' where detail like '%(appel 900004)%';
update private.appels_planifies set created_at = now() - interval '8 days' where id = 900001;
select private.cron_menage();
select is(tests.valeur($$select string_agg(cle_dedup, ',' order by cle_dedup) from public.notifications where cle_dedup like 'essai:%'$$),
  'essai:lue-recente,essai:non-lue,essai:recente',
  'Seules les notifications lues depuis plus de 90 jours sont supprimées (une non lue reste)');
select is(tests.valeur($$select count(*)::text from private.journal_cron where detail like '%(appel 900004)%'$$), '0',
  'Les incidents de plus de 90 jours sont supprimés');
select is(tests.valeur($$select string_agg(id::text, ',' order by id) from private.appels_planifies where id between 900001 and 900004$$),
  '900002,900003,900004', 'Les appels notés de plus de 7 jours sont supprimés');

select * from finish();
rollback;
