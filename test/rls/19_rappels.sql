-- 19. Rappels et mail du matin (migration v2_rappels, sprint 4) : tâches du jour, une notification par personne et par
-- jour ; jalons d'une opération (prêt à 21, 7 et 2 jours, acte à 14, début des travaux à 2, livraison à 7), par seuil
-- franchi ; rappels qui ne sont plus vrais retirés ; mail du matin, une fois par jour ouvré, à qui a quelque chose à
-- lire ; droits. Les jours sont passés en paramètre (private.rappeler, private.resume_a_envoyer) : le résultat ne dépend
-- pas de l'heure du banc, sauf la section 6, qui en tient compte.
-- Sources : spécification, section 6 (rappels, résumé du matin), critères de recette 5, 6 et 7 du sprint 4.
begin;
set local client_min_messages = warning;
select plan(45);

create temporary table ops (nom text primary key, id uuid) on commit drop;
grant select on ops to authenticated, service_role;
create or replace function pg_temp.op(p_nom text) returns uuid language sql as $$ select id from pg_temp.ops where nom = p_nom $$;
create or replace function pg_temp.jour(n int default 0) returns date language sql as $$ select private.aujourdhui() + n $$;
-- Rappels d'une opération : « jalon seuil personne mode », dans l'ordre
create or replace function pg_temp.rappels(p_op uuid) returns text language sql as $$
  select coalesce(string_agg((n.donnees->>'jalon') || ' ' || (n.donnees->>'seuil') || ' ' || split_part(u.full_name, ' ', 1) || ' ' || n.email_mode, ', '
                             order by n.donnees->>'jalon', n.donnees->>'seuil', u.full_name), 'aucun')
    from public.notifications n join public.users u on u.id = n.destinataire_id where n.operation_id = p_op and n.type = 'echeance' $$;
create or replace function pg_temp.du_jour() returns text language sql as $$
  select coalesce(string_agg(split_part(u.full_name, ' ', 1) || ' ' || (n.donnees->>'nb') || ' dont ' || (n.donnees->>'retard') || case when n.lue_le is null then '' else ' lue' end, ', '
                             order by u.full_name, n.id), 'aucune')
    from public.notifications n join public.users u on u.id = n.destinataire_id where n.type = 'taches_du_jour' $$;

-- Opérations sans tâche (mode reprise), chacune à son étape
select set_config('capsul.reprise', 'on', true);
with n as (
  insert into public.operations (client_id, adresse, charge_id, nature, etape, statut, financement_mode, date_limite_pret, date_acte_prevue, date_debut_travaux, date_livraison_prevue)
  values (tests.id('client_eloise'), 'Prêt', tests.uid('eloise'), 'locatif', 'compromis', 'en_cours', 'courtier_partenaire', pg_temp.jour(5), pg_temp.jour(40), null, null),
         (tests.id('client_eloise'), 'Comptant', tests.uid('eloise'), 'locatif', 'compromis', 'en_cours', 'comptant', pg_temp.jour(5), pg_temp.jour(14), null, null),
         (tests.id('client_eloise'), 'Travaux', tests.uid('eloise'), 'locatif', 'acte_authentique', 'en_cours', 'courtier_partenaire', pg_temp.jour(1), pg_temp.jour(1), pg_temp.jour(2), pg_temp.jour(6)),
         (tests.id('client_eloise'), 'Livraison', tests.uid('eloise'), 'locatif', 'decoration', 'en_cours', 'courtier_partenaire', null, null, pg_temp.jour(1), pg_temp.jour(7)),
         (tests.id('client_eloise'), 'Standby', tests.uid('eloise'), 'locatif', 'compromis', 'standby', 'courtier_partenaire', pg_temp.jour(5), pg_temp.jour(5), null, null)
  returning id, adresse)
insert into ops select adresse, id from n;
insert into public.operation_membres (operation_id, user_id, role) values
  (pg_temp.op('Travaux'), tests.uid('quentin'), 'travaux'), (pg_temp.op('Livraison'), tests.uid('enzo'), 'deco'), (pg_temp.op('Livraison'), tests.uid('quentin'), 'suivi');
select set_config('capsul.reprise', '', true);
delete from public.notifications;

-- 1. Droits -----------------------------------------------------------------------------------------------------
select tests.se_connecter('quentin');
select matches(tests.executer($$select private.rappeler(current_date)$$), '^erreur 42501', 'Personne ne déclenche les rappels depuis l''application');
select matches(tests.compter($$select * from public.resumes_du_jour()$$), '^erreur 42501', 'La liste des servis est réservée à la clé de service');
select matches(tests.executer($$select public.marquer_resume(tests.uid('quentin'), false)$$), '^erreur 42501', '… comme le fait de noter un envoi');
select matches(tests.compter($$select * from public.pannes_du_matin()$$), '^erreur 42501 acces_refuse', 'Les pannes sont réservées aux admins');
select tests.se_connecter('alvin');
select is(tests.valeur($$select mails_en_echec || ' ' || incidents from public.pannes_du_matin()$$), '0 0', 'Un admin les lit');
select tests.anonyme();
select matches(tests.compter($$select * from public.mon_resume()$$), '^erreur 42501', 'Sans compte, rien');
select tests.revenir();

-- 2. Tâches du jour ------------------------------------------------------------------------------------------------
insert into public.taches (client_id, operation_id, titre, assigne_id, echeance) values
  (tests.id('client_eloise'), tests.id('operation_eloise'), 'En retard', tests.uid('enzo'), pg_temp.jour(-3)),
  (tests.id('client_eloise'), tests.id('operation_eloise'), 'Du jour', tests.uid('enzo'), pg_temp.jour()),
  (tests.id('client_eloise'), tests.id('operation_eloise'), 'De demain', tests.uid('enzo'), pg_temp.jour(1)),
  (tests.id('client_eloise'), tests.id('operation_eloise'), 'Sans date', tests.uid('enzo'), null),
  (tests.id('client_eloise'), tests.id('operation_eloise'), 'À attribuer', null, pg_temp.jour(-1)),
  (tests.id('client_eloise'), pg_temp.op('Standby'), 'Opération en standby', tests.uid('eloise'), pg_temp.jour(-1)),
  (tests.id('client_eloise'), null, 'Tâche du client', tests.uid('quentin'), pg_temp.jour());
delete from public.notifications;
select private.rappeler(pg_temp.jour());
select is(pg_temp.du_jour(), 'Enzo 2 dont 1, Quentin 1 dont 0', 'Une notification par personne : en retard et du jour, hors standby, sans date et à attribuer');
select is(tests.valeur($$select string_agg(distinct lien || ' ' || email_mode, ',') from public.notifications where type = 'taches_du_jour'$$), '/aujourdhui resume', '… vers « Aujourd''hui », dans le mail du matin');
select private.rappeler(pg_temp.jour());
select is(pg_temp.du_jour(), 'Enzo 2 dont 1, Quentin 1 dont 0', 'Un second passage le même jour n''ajoute rien');
update public.notifications set lue_le = now() where type = 'taches_du_jour' and destinataire_id = tests.uid('enzo');
select private.rappeler(pg_temp.jour(1));
select is(pg_temp.du_jour(), 'Enzo 2 dont 1 lue, Enzo 3 dont 2, Quentin 1 dont 1', 'Le lendemain : une nouvelle, celle de la veille restée non lue est retirée');
update public.taches set statut = 'faite' where titre in ('En retard', 'Du jour', 'De demain', 'Tâche du client');
select private.rappeler(pg_temp.jour(2));
select is(pg_temp.du_jour(), 'Enzo 2 dont 1 lue', 'Tout est fait : plus rien, et plus de rappel périmé');

-- 3. Jalons : seuil franchi et destinataires ----------------------------------------------------------------------
delete from public.notifications;
select private.rappeler(pg_temp.jour());
select is(pg_temp.rappels(pg_temp.op('Prêt')), 'limite_pret 7 Alvin resume, limite_pret 7 Eloïse resume, limite_pret 7 Lucas resume',
  'Limite de prêt dans 5 jours : le seuil de 7 jours est franchi, le référent et les admins sont prévenus tout de suite');
select is(pg_temp.rappels(pg_temp.op('Comptant')), 'acte 14 Eloïse resume', 'Achat comptant : aucun rappel de prêt ; acte dans 14 jours : le référent');
select is(pg_temp.rappels(pg_temp.op('Travaux')), 'debut_travaux 2 Eloïse resume, debut_travaux 2 Quentin resume',
  'Travaux dans 2 jours : le référent et le responsable travaux ; ni prêt ni acte une fois l''acte signé, ni livraison avant les travaux');
select is(pg_temp.rappels(pg_temp.op('Livraison')), 'livraison 7 Eloïse resume, livraison 7 Enzo resume',
  'Livraison dans 7 jours : la déco et le référent, pas qui suit seulement');
select is(pg_temp.rappels(pg_temp.op('Standby')), 'aucun', 'Rien pour une opération en standby');
select is(tests.valeur($$select distinct (n.donnees->>'date') || ' ' || n.lien from public.notifications n where n.operation_id = pg_temp.op('Prêt')$$),
  pg_temp.jour(5)::text || ' /operations/' || pg_temp.op('Prêt'), 'Le rappel porte la date et mène à l''opération');
select private.rappeler(pg_temp.jour());
select is(tests.compter($$select 1 from public.notifications where type = 'echeance'$$), '8', 'Un second passage n''ajoute rien');
select private.rappeler(pg_temp.jour(2));
select is(pg_temp.rappels(pg_temp.op('Prêt')), 'limite_pret 7 Alvin resume, limite_pret 7 Eloïse resume, limite_pret 7 Lucas resume', 'Entre deux seuils : rien de neuf');
select private.rappeler(pg_temp.jour(3));
select is(pg_temp.rappels(pg_temp.op('Prêt')), 'limite_pret 2 Alvin rapide, limite_pret 2 Eloïse rapide, limite_pret 2 Lucas rapide',
  'À 2 jours : un nouveau rappel, en mail rapide ; le précédent, non lu, est retiré');
select is(pg_temp.rappels(pg_temp.op('Travaux')), 'aucun', 'Début des travaux passé : le rappel non lu est retiré');
update public.notifications set lue_le = now() where operation_id = pg_temp.op('Prêt') and destinataire_id = tests.uid('eloise');
update public.operations set date_accord_pret = pg_temp.jour(3) where id = pg_temp.op('Prêt');
select private.rappeler(pg_temp.jour(4));
select is(pg_temp.rappels(pg_temp.op('Prêt')), 'limite_pret 2 Eloïse rapide', 'Accord obtenu : plus jamais de rappel, les non lus sont retirés, un rappel lu reste');

-- 4. Date saisie tard, déplacée, seuil manqué ---------------------------------------------------------------------
delete from public.notifications;
update public.operations set date_accord_pret = null, date_limite_pret = pg_temp.jour(1) where id = pg_temp.op('Prêt');
select private.rappeler(pg_temp.jour());
select is(pg_temp.rappels(pg_temp.op('Prêt')), 'limite_pret 2 Alvin rapide, limite_pret 2 Eloïse rapide, limite_pret 2 Lucas rapide', 'Limite saisie à la veille : un seul rappel, le plus pressant');
update public.operations set date_limite_pret = pg_temp.jour(20) where id = pg_temp.op('Prêt');
select private.rappeler(pg_temp.jour());
select is(pg_temp.rappels(pg_temp.op('Prêt')), 'limite_pret 21 Alvin resume, limite_pret 21 Eloïse resume, limite_pret 21 Lucas resume', 'Date repoussée : de nouveaux rappels, les anciens retirés');
update public.operations set date_limite_pret = pg_temp.jour(22) where id = pg_temp.op('Prêt');
select private.rappeler(pg_temp.jour());
select is(pg_temp.rappels(pg_temp.op('Prêt')), 'aucun', 'À 22 jours, aucun seuil n''est franchi');
update public.users set actif = false where id = tests.uid('eloise');
delete from public.notifications;
select private.rappeler(pg_temp.jour());
select is(pg_temp.rappels(pg_temp.op('Livraison')), 'livraison 7 Enzo resume', 'Référent au compte désactivé : les autres sont prévenus');
update public.users set actif = true where id = tests.uid('eloise');
select is(tests.compter($$select 1 from private.journal_erreurs$$), '0', 'Aucune erreur notée');

-- 5. Mail du matin -------------------------------------------------------------------------------------------------
delete from private.resumes_envoyes;
-- 21 décembre 2026 : lundi, heure d'hiver (Paris = UTC + 1) ; 22 juin 2026 : lundi, heure d'été (UTC + 2)
select is(tests.valeur($$select string_agg(private.resume_a_envoyer(t::timestamptz)::text, ',' order by t) from unnest(array[
    '2026-12-21 06:29+00', '2026-12-21 06:30+00', '2026-12-21 10:59+00', '2026-12-21 11:00+00']) as t$$), 'false,true,true,false', 'En hiver : de 7 h 30 à midi à Paris');
select is(tests.valeur($$select string_agg(private.resume_a_envoyer(t::timestamptz)::text, ',' order by t) from unnest(array[
    '2026-06-22 05:29+00', '2026-06-22 05:30+00', '2026-06-22 09:59+00', '2026-06-22 10:00+00']) as t$$), 'false,true,true,false', 'En été aussi');
select is(tests.valeur($$select string_agg(private.resume_a_envoyer(t::timestamptz)::text, ',' order by t) from unnest(array[
    '2026-12-25 08:00+00', '2026-12-26 08:00+00', '2026-12-27 08:00+00', '2026-12-28 08:00+00']) as t$$), 'true,false,false,true', 'Du lundi au vendredi');

delete from public.notifications;
insert into public.notifications (destinataire_id, type, lien, cle_dedup, email_mode) values
  (tests.uid('quentin'), 'taches_du_jour', '/aujourdhui', 'essai:q1', 'resume'), (tests.uid('quentin'), 'mention', '/clients', 'essai:q2', 'rapide'),
  (tests.uid('enzo'), 'taches_du_jour', '/aujourdhui', 'essai:e1', 'resume');
select tests.service();
select is(tests.compter($$select * from public.resumes_du_jour()$$), '0', 'Personne n''est encore servi');
select is(tests.executer($$select public.marquer_resume(tests.uid('quentin'), false)$$), '1', 'Mail de Quentin parti');
select is(tests.executer($$select public.marquer_resume(tests.uid('enzo'), true)$$), '1', 'Rien à dire à Enzo');
select is(tests.executer($$select public.marquer_resume(tests.uid('quentin'), true)$$), '1', 'Noté deux fois : la première compte');
select is(tests.compter($$select * from public.resumes_du_jour()$$), '2', 'Deux servis');
select is(tests.valeur($$select mails_en_echec || ' ' || incidents from public.pannes_du_matin()$$), '0 0', 'La clé de service lit les pannes');
select is(tests.compter($$select * from public.operations_tableau where taches_en_retard >= 0$$), '6', '… et les opérations de toute l''équipe, retards compris');
select tests.revenir();
select is(tests.valeur($$select string_agg(cle_dedup || ' ' || (email_envoye_le is not null)::text, ', ' order by cle_dedup) from public.notifications$$),
  'essai:e1 false, essai:q1 true, essai:q2 false', 'Les rappels de Quentin sont notés partis ; ni sa mention, ni ceux d''Enzo');
select tests.se_connecter('quentin');
select is(tests.valeur($$select vide::text from public.mon_resume()$$), 'false', 'Quentin voit que son mail est parti');
select tests.se_connecter('enzo');
select is(tests.valeur($$select vide::text from public.mon_resume()$$), 'true', 'Enzo voit qu''il n''y avait rien à dire');
select tests.se_connecter('eloise');
select is(tests.compter($$select 1 from public.mon_resume()$$), '0', 'Eloïse, pas encore servie, ne voit rien');
select tests.revenir();
-- (déjà fait pour quelqu'un quand ce test tourne le 28 décembre 2026)
insert into private.resumes_envoyes (user_id, jour) select u.id, date '2026-12-28' from public.users u where u.actif on conflict do nothing;
select is(private.resume_a_envoyer('2026-12-28 08:00+00')::text, 'false', 'Tout le monde est servi : la route n''est plus appelée');

-- 6. Tâches planifiées -----------------------------------------------------------------------------------------------
select vault.create_secret('https://studio.example/', 'studio_url');
select vault.create_secret('secret-de-test-cron', 'cron_secret');
delete from private.resumes_envoyes;
select private.cron_resume();
select is(tests.compter($$select 1 from net.http_request_queue where url = 'https://studio.example/api/cron/resume'$$),
  case when private.resume_a_envoyer(now()) then '1' else '0' end, 'capsul-resume appelle la route aux bonnes heures seulement');
delete from public.notifications;
select private.generer_rappels();
select is((tests.compter($$select 1 from public.notifications$$) <> '0')::text,
  (date_part('hour', now() at time zone 'Europe/Paris') between 6 and 20)::text, 'capsul-rappels ne fait rien hors de 6 h à 21 h');
select tests.se_connecter('alvin');
select is(tests.compter($$select 1 from public.etat_planification() where detail like 'pg_cron n''est pas activé%'$$), '1', 'L''état des tâches planifiées répond toujours');
select tests.revenir();

select * from finish();
rollback;
