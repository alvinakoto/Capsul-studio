-- 15. Fil, mentions et notifications (migration v2_fil_notifications, sprint 3) : commentaires (auteur, heure,
-- client et mentions posés par la base, modification et retrait par l'auteur seulement), notifications des
-- commentaires, des changements d'étape et des intervenants qui rejoignent, private.notifier (comptes actifs,
-- sans l'auteur, sans doublon, ne lève jamais), lecture et marquage des notifications, reprise sans effet,
-- réservation des mails rapides (clé de service), publication temps réel.
-- Sources : spécification 2.5, 2.6, section 4 (fil), section 6 (notifications) et section 7 (droits), critères de
-- recette du sprint 3 (section 11).
-- Jeu de test : operation_eloise (client_eloise, étape compromis, référente eloise, enzo en déco), client_quentin
-- (chargé quentin), client_sans (sans chargé), client_ancien (chargé inactif). Les jetons de mention sont
-- <@uuid> : quentin ...03, eloise ...04, lucas ...02, alvin ...01, ancien ...06 (inactif).
begin;
set local client_min_messages = warning;
select plan(83);

-- Identifiants des commentaires créés par ce fichier (le texte d'un commentaire retiré disparaît)
create temporary table ids (nom text primary key, id bigint) on commit drop;
grant select on ids to authenticated, service_role;

select is(tests.compter($$select 1 from public.notifications$$), '0', 'Le jeu de test ne contient aucune notification');

-- 1. Commenter ------------------------------------------------------------------------------------------------
select tests.se_connecter('eloise');
select matches(tests.executer($$insert into public.activites (client_id, operation_id, type, contenu, created_at)
                                values (tests.id('client_eloise'), tests.id('operation_eloise'), 'commentaire', 'Antidaté', '2001-01-01')$$),
  '^erreur 42501', 'L''heure d''un commentaire ne se saisit pas (droit de colonne)');
select is(tests.executer($$insert into public.activites (client_id, operation_id, type, auteur_id, contenu)
                           values (tests.id('client_quentin'), tests.id('operation_eloise'), 'commentaire', tests.uid('lucas'),
                                   'Point fait avec <@' || tests.uid('quentin') || '> <@' || tests.uid('ancien') || '> <@'
                                   || tests.uid('eloise') || '> <@0a000000-0000-4000-8000-0000000000ff> <@'
                                   || pg_catalog.upper(tests.uid('quentin')::text) || '>')$$), '1',
  'Eloïse commente son opération (auteur et client forgés)');
select tests.revenir();
insert into ids select 'c1', id from public.activites where contenu like 'Point fait avec%';
select is(tests.valeur($$select (auteur_id = tests.uid('eloise'))::text || ' ' || (client_id = tests.id('client_eloise'))::text
                                || ' ' || donnees::text || ' ' || (created_at = pg_catalog.now())::text || ' '
                                || (modifie_le is null and supprime_le is null)::text
                           from public.activites where id = (select id from pg_temp.ids where nom = 'c1')$$),
  'true true {} true true', 'Auteur, client de l''opération, données et heure posés par la base');
select is(tests.valeur($$select mentions::text from public.activites where id = (select id from pg_temp.ids where nom = 'c1')$$),
  '{0a000000-0000-4000-8000-000000000003}',
  'Mentions : comptes actifs seulement, sans l''auteur, sans doublon (majuscules comprises), jeton inconnu ignoré');

-- Notifications du commentaire
select is(tests.valeur($$select string_agg(type || ':' || email_mode, ',' order by type) from public.notifications
                          where destinataire_id = tests.uid('quentin')$$), 'mention:rapide',
  'Quentin, mentionné, reçoit une mention (mail rapide), et pas en plus le commentaire');
select is(tests.valeur($$select (lien = '/operations/' || tests.id('operation_eloise') || '?activite=' || activite_id)::text
                                || ' ' || (donnees->>'auteur' = tests.uid('eloise')::text)::text
                                || ' ' || (client_id = tests.id('client_eloise') and operation_id = tests.id('operation_eloise'))::text
                           from public.notifications where destinataire_id = tests.uid('quentin')$$), 'true true true',
  'La mention mène au commentaire, nomme son auteur et désigne le client et l''opération');
select is(tests.valeur($$select string_agg(type || ':' || email_mode, ',') from public.notifications
                          where destinataire_id = tests.uid('enzo')$$), 'commentaire:aucun',
  'Enzo, intervenant (déco), est prévenu du commentaire, sans mail');
select is(tests.compter($$select 1 from public.notifications where destinataire_id in (tests.uid('eloise'), tests.uid('ancien'),
                                                                                       tests.uid('lucas'))$$), '0',
  'Ni l''autrice, ni le compte inactif mentionné, ni le nom forgé ne reçoivent rien');

select tests.se_connecter('eloise');
select matches(tests.executer($$insert into public.activites (client_id, operation_id, type, contenu)
                                values (tests.id('client_eloise'), tests.id('operation_eloise'), 'commentaire', E'  \n\t ')$$),
  '^erreur P0001 commentaire_vide', 'Un commentaire vide (blancs et retours à la ligne) est refusé');
select matches(tests.executer($$insert into public.activites (client_id, operation_id, type, contenu)
                                values (tests.id('client_eloise'), tests.id('operation_eloise'), 'commentaire', pg_catalog.repeat('a', 5001))$$),
  '^erreur 23514', 'Un commentaire de plus de 5 000 caractères est refusé');
select matches(tests.executer($$insert into public.activites (client_id, operation_id, type, contenu)
                                values (tests.id('client_eloise'), tests.id('operation_eloise'), 'evenement', 'Faux événement')$$),
  '^erreur 42501', 'Un événement ne s''écrit pas depuis l''application');
select tests.se_connecter('attente');
select matches(tests.executer($$insert into public.activites (client_id, type, contenu)
                                values (tests.id('client_eloise'), 'commentaire', 'Compte inactif')$$),
  '^erreur 42501', 'Un compte inactif ne commente pas');

-- Commentaires sur le client lui-même
select tests.se_connecter('quentin');
select is(tests.executer($$insert into public.activites (client_id, type, contenu)
                           values (tests.id('client_eloise'), 'commentaire', 'Note d''appel client Eloïse')$$), '1',
  'Quentin commente le client d''Eloïse (note d''appel)');
select tests.revenir();
insert into ids select 'note', id from public.activites where contenu = 'Note d''appel client Eloïse';
select is(tests.valeur($$select type || ' ' || (lien = '/clients/' || tests.id('client_eloise') || '?activite='
                                                 || (select id from pg_temp.ids where nom = 'note'))::text
                           from public.notifications where destinataire_id = tests.uid('eloise')$$), 'commentaire true',
  'La chargée du client est prévenue, avec un lien vers la fiche client');
select tests.se_connecter('quentin');
select is(tests.executer($$insert into public.activites (client_id, type, contenu)
                           values (tests.id('client_sans'), 'commentaire', 'Note client sans chargé')$$), '1',
  'Un commentaire sur un client sans chargé est enregistré, sans erreur');
select is(tests.executer($$insert into public.activites (client_id, type, contenu)
                           values (tests.id('client_ancien'), 'commentaire', 'Note client chargé inactif')$$), '1',
  'Un commentaire sur un client au chargé inactif est enregistré');
select tests.revenir();
select is(tests.compter($$select 1 from public.notifications n join public.activites a on a.id = n.activite_id
                           where a.contenu in ('Note client sans chargé', 'Note client chargé inactif')$$), '0',
  'Ni le client sans chargé ni le chargé inactif ne produisent de notification');

-- 2. Modifier ses commentaires -------------------------------------------------------------------------------
select tests.se_connecter('eloise');
select is(tests.executer($$update public.activites set contenu = 'Point fait avec <@' || tests.uid('quentin') || '> et <@'
                                                                 || tests.uid('lucas') || '>'
                           where id = (select id from pg_temp.ids where nom = 'c1')$$), '1',
  'Eloïse ajoute une mention de Lucas en modifiant son commentaire');
select tests.revenir();
select is(tests.valeur($$select mentions::text || ' ' || (modifie_le = pg_catalog.now())::text
                           from public.activites where id = (select id from pg_temp.ids where nom = 'c1')$$),
  '{0a000000-0000-4000-8000-000000000002,0a000000-0000-4000-8000-000000000003} true',
  'Mentions relevées à nouveau, « modifié » posé par la base');
select is(tests.valeur($$select string_agg(pg_catalog.split_part(cle_dedup, ':', 1) || ':' || destinataire_id::text, ',' order by destinataire_id)
                           from public.notifications where activite_id = (select id from pg_temp.ids where nom = 'c1') and type = 'mention'$$),
  'mention:0a000000-0000-4000-8000-000000000002,mention:0a000000-0000-4000-8000-000000000003',
  'Seule la nouvelle personne (Lucas) est prévenue ; Quentin ne l''est pas une seconde fois');
select tests.se_connecter('eloise');
select is(tests.executer($$update public.activites set contenu = 'Point fait avec <@' || tests.uid('lucas') || '>'
                           where id = (select id from pg_temp.ids where nom = 'c1')$$), '1',
  'Eloïse retire la mention de Quentin');
select is(tests.executer($$update public.activites set contenu = 'Point fait avec <@' || tests.uid('lucas') || '> et <@'
                                                                 || tests.uid('quentin') || '> à nouveau'
                           where id = (select id from pg_temp.ids where nom = 'c1')$$), '1',
  'Puis la remet');
select tests.revenir();
select is(tests.compter($$select 1 from public.notifications where destinataire_id = tests.uid('quentin') and type = 'mention'$$), '1',
  'Quentin, retiré puis remis, n''a toujours qu''une mention pour ce commentaire');

select tests.se_connecter('quentin');
select is(tests.executer($$update public.activites set contenu = 'Réécrit par Quentin' where id = (select id from pg_temp.ids where nom = 'c1')$$), '0',
  'Quentin ne modifie pas le commentaire d''Eloïse');
select tests.se_connecter('eloise');
select matches(tests.executer($$update public.activites set donnees = '{"forge": true}' where id = (select id from pg_temp.ids where nom = 'c1')$$),
  '^erreur 42501', 'Les données d''un commentaire ne se modifient pas (droit de colonne)');
select matches(tests.executer($$update public.activites set mentions = '{}' where id = (select id from pg_temp.ids where nom = 'c1')$$),
  '^erreur 42501', 'Les mentions ne se modifient pas à la main (droit de colonne)');
select is(tests.executer($$update public.activites set contenu = 'Événement réécrit'
                           where operation_id = tests.id('operation_eloise') and type = 'evenement'$$), '0',
  'Un événement ne se modifie pas, même sur sa propre opération');
select matches(tests.executer($$update public.activites set contenu = '   ' where id = (select id from pg_temp.ids where nom = 'c1')$$),
  '^erreur P0001 commentaire_vide', 'Un commentaire ne se vide pas en le modifiant (il se retire)');

-- 3. Retirer un commentaire ----------------------------------------------------------------------------------
select tests.se_connecter('enzo');
select is(tests.executer($$update public.notifications set lue_le = '2001-01-01' where destinataire_id = auth.uid()$$), '1',
  'Enzo ouvre sa notification');
select tests.revenir();
select is(tests.valeur($$select (lue_le = pg_catalog.now())::text from public.notifications where destinataire_id = tests.uid('enzo')$$), 'true',
  'Marquée lue à l''heure de la base, pas à celle du téléphone');
select tests.se_connecter('eloise');
select is(tests.executer($$update public.activites set supprime_le = '2001-01-01' where id = (select id from pg_temp.ids where nom = 'c1')$$), '1',
  'Eloïse retire son commentaire');
select tests.revenir();
select is(tests.valeur($$select (contenu is null)::text || ' ' || mentions::text || ' ' || (supprime_le = pg_catalog.now())::text
                           from public.activites where id = (select id from pg_temp.ids where nom = 'c1')$$), 'true {} true',
  'Le texte et les mentions d''un commentaire retiré ne sont plus en base ; heure de retrait posée par la base');
select is(tests.valeur($$select string_agg(type || ':' || (lue_le is not null)::text, ',') from public.notifications
                          where activite_id = (select id from pg_temp.ids where nom = 'c1')$$), 'commentaire:true',
  'Les notifications non lues du commentaire retiré disparaissent (aucun mail ne partira) ; celle déjà lue reste');
select tests.se_connecter('eloise');
select is(tests.executer($$update public.activites set contenu = 'Je reviens' where id = (select id from pg_temp.ids where nom = 'c1')$$), '0',
  'Un commentaire retiré ne se modifie plus');
select is(tests.executer($$update public.activites set supprime_le = null where id = (select id from pg_temp.ids where nom = 'c1')$$), '0',
  'Un commentaire retiré ne revient pas');
select tests.revenir();
select matches(tests.executer($$update public.activites set contenu = 'Rétabli par un traitement' where id = (select id from pg_temp.ids where nom = 'c1')$$),
  '^erreur P0001 commentaire_retire', 'Même un traitement de la base ne redonne pas de texte à un commentaire retiré');

-- 4. Lire et marquer ses notifications -----------------------------------------------------------------------
select tests.se_connecter('eloise');
select is(tests.compter($$select 1 from public.notifications where destinataire_id <> auth.uid()$$), '0',
  'Eloïse ne lit que ses notifications');
select is(tests.compter($$select 1 from public.notifications$$), '1', 'Eloïse lit la sienne');
select matches(tests.executer($$insert into public.notifications (destinataire_id, type, lien, cle_dedup)
                                values (auth.uid(), 'mention', '/clients', 'forge:1')$$),
  '^erreur 42501', 'Personne n''insère une notification');
select matches(tests.executer($$delete from public.notifications where destinataire_id = auth.uid()$$),
  '^erreur 42501', 'Personne ne supprime une notification');
select matches(tests.executer($$update public.notifications set email_mode = 'aucun' where destinataire_id = auth.uid()$$),
  '^erreur 42501', 'Seule la date de lecture se modifie (droit de colonne)');
select is(tests.executer($$update public.notifications set lue_le = pg_catalog.now() where destinataire_id = tests.uid('enzo')$$), '0',
  'Eloïse ne marque pas lue la notification d''Enzo');
select tests.se_connecter('enzo');
select is(tests.executer($$update public.notifications set lue_le = null where destinataire_id = auth.uid()$$), '1',
  'Enzo remet sa notification en non lue');
select tests.revenir();
select is(tests.valeur($$select (lue_le is null)::text from public.notifications where destinataire_id = tests.uid('enzo')$$), 'true',
  '… elle l''est de nouveau (v2_alertes ; détail : 24_alertes.sql)');
select tests.se_connecter('attente');
select matches(tests.compter($$select 1 from public.notifications$$), '^(0$|erreur 42501)', 'Un compte inactif ne lit aucune notification');

-- 5. private.notifier ----------------------------------------------------------------------------------------
select tests.se_connecter('quentin');
select matches(tests.executer($$select private.notifier(array[auth.uid()], 'mention', null, null, null, null, '{}', '/clients', 'aucun', 'forge:2')$$),
  '^erreur 42501', 'Personne n''appelle private.notifier depuis l''application');
select tests.revenir();
select is(tests.executer($$select private.notifier(array[tests.uid('quentin')], 'mention', null, null, null, null, '{}',
                                                   '//site.example', 'rapide', 'essai:lien')$$), '1',
  'Un lien refusé ne fait pas échouer l''appel');
select is(tests.valeur($$select (select count(*) from private.journal_erreurs where source = 'notifier' and contexte->>'cle' = 'essai:lien')::text
                                || ' ' || (select count(*) from public.notifications where cle_dedup like 'essai:lien%')::text$$), '1 0',
  'L''erreur est notée dans le journal, aucune notification n''est créée');
select is(tests.executer($$select private.notifier(array[tests.uid('quentin'), tests.uid('quentin'), tests.uid('ancien'), null],
                                                   'rejoint', null, null, null, null, null, '/operations', null, 'essai:doublon')$$), '1',
  'Appel avec un doublon, un compte inactif et un vide');
select is(tests.executer($$select private.notifier(array[tests.uid('quentin')], 'rejoint', null, null, null, null, null,
                                                   '/operations', null, 'essai:doublon')$$), '1',
  'Le même appel, rejoué');
select is(tests.valeur($$select string_agg(destinataire_id::text || ' ' || email_mode || ' ' || donnees::text, ',')
                           from public.notifications where cle_dedup like 'essai:doublon:%'$$),
  '0a000000-0000-4000-8000-000000000003 aucun {}',
  'Une seule notification, pour le seul compte actif, sans mail par défaut, même rejouée');
select tests.se_connecter('quentin');
select set_config('role', 'postgres', true);   -- jeton de Quentin, droits de postgres : Quentin est l'appelant
select is(tests.executer($$select private.notifier(array[tests.uid('quentin'), tests.uid('enzo')], 'rejoint', null, null, null, null, null,
                                                   '/operations', null, 'essai:appelant')$$), '1',
  'Appel fait par Quentin, pour lui et pour Enzo');
select tests.revenir();
select is(tests.valeur($$select string_agg(destinataire_id::text, ',') from public.notifications where cle_dedup like 'essai:appelant:%'$$),
  '0a000000-0000-4000-8000-000000000005', 'L''appelant n''est jamais prévenu de sa propre action');

-- 6. Étape ou statut changé par un autre ---------------------------------------------------------------------
select tests.se_connecter('lucas');
select is(tests.executer($$update public.operations set etape = 'acte_authentique' where id = tests.id('operation_eloise')$$), '1',
  'Lucas (admin) passe l''opération d''Eloïse en Acte authentique');
select tests.revenir();
select is(tests.valeur($$select string_agg(pg_catalog.split_part(u.full_name, ' ', 1) || ' ' || (n.donnees->'etape')::text || ' '
                                           || (n.donnees->>'auteur' = tests.uid('lucas')::text)::text || ' ' || n.email_mode, ',' order by u.full_name)
                           from public.notifications n join public.users u on u.id = n.destinataire_id
                          where n.type = 'etape' and n.operation_id = tests.id('operation_eloise')$$),
  'Eloïse ["compromis", "acte_authentique"] true aucun,Enzo ["compromis", "acte_authentique"] true aucun',
  'La référente et la déco sont prévenues (étape avant et après, auteur), sans mail ; pas Lucas');
select tests.se_connecter('eloise');
select is(tests.executer($$update public.operations set etape = 'travaux' where id = tests.id('operation_eloise')$$), '1',
  'Eloïse passe elle-même son opération en Travaux');
select tests.revenir();
select is(tests.valeur($$select string_agg(pg_catalog.split_part(u.full_name, ' ', 1) || ':' || c.nb::text, ',' order by u.full_name)
                           from (select destinataire_id, count(*) as nb from public.notifications
                                  where type = 'etape' and operation_id = tests.id('operation_eloise') group by destinataire_id) c
                           join public.users u on u.id = c.destinataire_id$$),
  'Eloïse:1,Enzo:2', 'Seule la déco est prévenue du changement fait par la référente');
select tests.se_connecter('lucas');
select is(tests.executer($$update public.operations set statut = 'standby' where id = tests.id('operation_eloise')$$), '1',
  'Lucas met l''opération en standby');
select tests.revenir();
select is(tests.valeur($$select (donnees ? 'etape')::text || ' ' || (donnees->'statut')::text from public.notifications
                          where type = 'etape' and destinataire_id = tests.uid('eloise') order by id desc limit 1$$),
  'false ["en_cours", "standby"]', 'Un changement de statut seul est notifié avec le statut avant et après');

-- 7. Quelqu'un rejoint l'opération ---------------------------------------------------------------------------
select tests.se_connecter('quentin');
select is(tests.executer($$insert into public.operation_membres (operation_id, user_id, role) values (tests.id('operation_eloise'), auth.uid(), 'suivi')$$), '1',
  'Quentin rejoint l''opération d''Eloïse');
select tests.revenir();
select is(tests.valeur($$select (donnees->>'user_id')::text || ' ' || (donnees->>'role') || ' ' || email_mode from public.notifications
                          where type = 'rejoint' and destinataire_id = tests.uid('eloise')$$),
  '0a000000-0000-4000-8000-000000000003 suivi aucun', 'La référente est prévenue que Quentin a rejoint, sans mail');
select tests.se_connecter('lucas');
select is(tests.executer($$insert into public.operations (id, client_id, adresse, charge_id, nature)
                           values ('1b000000-0000-4000-8000-0000000000aa', tests.id('client_quentin'), '9 rue Essai Notif', tests.uid('quentin'), 'locatif')$$), '1',
  'Lucas crée une opération dont Quentin est référent');
select tests.revenir();
select is(tests.valeur($$select (select string_agg(role, ',' order by role) from public.operation_membres
                                  where operation_id = '1b000000-0000-4000-8000-0000000000aa')
                                || ' ' || (select count(*) from public.notifications where operation_id = '1b000000-0000-4000-8000-0000000000aa'
                                                                                       and type <> 'taches_etape')::text$$),
  'charge,deco 0', 'La déco ajoutée d''office à la création ne produit aucune notification (celle de ses tâches : 18_taches.sql)');
delete from public.notifications where type = 'taches_etape';   -- tâches créées par les opérations de ce fichier
select tests.se_connecter('lucas');
select is(tests.executer($$insert into public.operation_membres (operation_id, user_id, role) values ('1b000000-0000-4000-8000-0000000000aa', tests.uid('alvin'), 'suivi')$$), '1',
  'Lucas ajoute Alvin à cette opération');
select tests.revenir();
select is(tests.valeur($$select destinataire_id::text || ' ' || (donnees->>'auteur' = tests.uid('lucas')::text)::text from public.notifications
                          where type = 'rejoint' and operation_id = '1b000000-0000-4000-8000-0000000000aa'$$),
  '0a000000-0000-4000-8000-000000000003 true', 'Le référent est prévenu d''un ajout fait par un autre, avec son auteur');

-- 8. Reprise et copie vers la production : lignes écrites telles quelles, sans notification -----------------
select set_config('capsul.reprise', 'on', true);
insert into public.activites (client_id, operation_id, type, auteur_id, contenu, mentions, created_at)
values (tests.id('client_eloise'), tests.id('operation_eloise'), 'commentaire', tests.uid('eloise'),
        'Repris <@' || tests.uid('quentin') || '>', array[tests.uid('quentin')], '2024-05-01 10:00+02');
select set_config('capsul.reprise', '', true);
select is(tests.valeur($$select (created_at = '2024-05-01 10:00+02')::text || ' ' || mentions::text || ' '
                                || (select count(*) from public.notifications n where n.activite_id = a.id)::text
                           from public.activites a where contenu like 'Repris%'$$),
  'true {0a000000-0000-4000-8000-000000000003} 0', 'En reprise, heure et mentions gardées, aucune notification');

-- 9. Mails rapides (clé de service) --------------------------------------------------------------------------
select tests.se_connecter('eloise');
select is(tests.executer($$insert into public.activites (client_id, operation_id, type, contenu)
                           values (tests.id('client_eloise'), tests.id('operation_eloise'), 'commentaire',
                                   'Relance <@' || tests.uid('quentin') || '> et <@' || tests.uid('alvin') || '>')$$), '1',
  'Eloïse mentionne Quentin et Alvin');
select is(tests.executer($$insert into public.activites (client_id, operation_id, type, contenu)
                           values (tests.id('client_eloise'), tests.id('operation_eloise'), 'commentaire', 'Suite <@' || tests.uid('quentin') || '>')$$), '1',
  'Puis Quentin une seconde fois, dans un autre commentaire');
select tests.revenir();
-- La première mention de Quentin attend depuis 6 minutes, celle d'Alvin aussi ; la seconde de Quentin est récente
update public.notifications set created_at = now() - interval '6 minutes'
 where type = 'mention' and activite_id = (select id from public.activites where contenu like 'Relance%');
select tests.se_connecter('alvin');
select is(tests.executer($$update public.notifications set lue_le = pg_catalog.now() where destinataire_id = auth.uid() and type = 'mention'$$), '1',
  'Alvin lit sa mention dans l''application avant le passage');
select tests.se_connecter('quentin');
select matches(tests.compter($$select * from public.reserver_notifications_email(20)$$), '^erreur 42501',
  'Seule la clé de service réserve les mails');
select tests.service();
select is(tests.valeur($$select string_agg(r.destinataire_id::text || ' ' || r.email || ' ' || r.type || ' ' || r.client_nom, ',')
                           from (select * from public.reserver_notifications_email(20)) as r$$),
  '0a000000-0000-4000-8000-000000000003 quentin.test@capsul-france.com mention Martin Exemple,0a000000-0000-4000-8000-000000000003 quentin.test@capsul-france.com mention Martin Exemple',
  'Quentin : ses 2 mentions en attente partent ensemble, la récente comprise ; rien pour Alvin, qui l''a lue');
select is(tests.compter($$select * from public.reserver_notifications_email(20)$$), '0',
  'Un second passage pendant l''envoi ne réserve rien (verrou de 10 minutes)');
select tests.revenir();
select is(tests.valeur($$select count(*)::text || ' ' || bool_and(email_verrou_jusqua > now() + interval '9 minutes')::text
                           from public.notifications where destinataire_id = tests.uid('quentin') and email_mode = 'rapide'
                            and email_envoye_le is null and lue_le is null$$), '2 true', 'Les 2 notifications sont verrouillées 10 minutes');
select tests.service();
select is(tests.valeur($$select public.marquer_notifications_email(array(select id from public.notifications where destinataire_id = tests.uid('quentin')
                                                                           and email_mode = 'rapide' and email_envoye_le is null), false)::text$$), '2',
  'Envoi en échec : 2 notifications notées');
select is(tests.compter($$select * from public.reserver_notifications_email(20)$$), '2',
  'Verrou levé : elles sont reprises au passage suivant');
select is(tests.valeur($$select public.marquer_notifications_email(array(select id from public.notifications where destinataire_id = tests.uid('quentin')
                                                                           and email_mode = 'rapide' and email_envoye_le is null), true)::text$$), '2',
  'Envoi réussi');
select is(tests.compter($$select * from public.reserver_notifications_email(20)$$), '0', 'Un mail ne part qu''une fois');
select tests.revenir();
select is(tests.valeur($$select string_agg(email_tentatives::text || ' ' || (email_envoye_le is not null)::text || ' ' || (email_verrou_jusqua is null)::text, ',')
                           from public.notifications where destinataire_id = tests.uid('quentin') and email_mode = 'rapide'$$),
  '1 true true,1 true true', 'Une tentative en échec, puis envoyées, sans verrou');
-- 5 échecs : plus de nouvel essai ; compte inactif : rien
update public.notifications set email_envoye_le = null, email_tentatives = 5
 where destinataire_id = tests.uid('quentin') and email_mode = 'rapide';
insert into public.notifications (destinataire_id, type, lien, cle_dedup, email_mode, created_at)
values (tests.uid('ancien'), 'mention', '/clients', 'essai:inactif', 'rapide', now() - interval '1 hour');
select tests.service();
select is(tests.compter($$select * from public.reserver_notifications_email(20)$$), '0',
  'Après 5 échecs, plus de nouvel essai ; jamais de mail vers un compte inactif');
select tests.revenir();

-- 10. Temps réel et droits de colonnes -----------------------------------------------------------------------
select is(tests.valeur($$select string_agg(tablename::text, ',' order by tablename) from pg_catalog.pg_publication_tables
                          where pubname = 'supabase_realtime' and schemaname = 'public' and tablename in ('activites', 'notifications')$$),
  'activites,notifications', 'Les commentaires et les notifications sont publiés en temps réel');
select is(tests.valeur($$select string_agg(a.attname || ':' || pg_catalog.has_column_privilege('authenticated', 'public.activites', a.attname, 'update')::text
                                           || '/' || pg_catalog.has_column_privilege('authenticated', 'public.activites', a.attname, 'insert')::text,
                                           ',' order by a.attnum)
                           from pg_catalog.pg_attribute a
                          where a.attrelid = 'public.activites'::pg_catalog.regclass and a.attnum > 0 and not a.attisdropped$$),
  'id:false/false,client_id:false/true,operation_id:false/true,type:false/true,evenement:false/false,auteur_id:false/true,contenu:true/true,mentions:false/false,donnees:false/false,created_at:false/false,modifie_le:false/false,supprime_le:true/false',
  'Application : insertion du client, de l''opération, du type, de l''auteur et du texte ; modification du texte et retrait seulement');
select is(tests.valeur($$select pg_catalog.has_function_privilege('authenticated', 'public.marquer_notifications_email(bigint[], boolean)', 'execute')::text
                                || ' ' || pg_catalog.has_function_privilege('service_role', 'public.marquer_notifications_email(bigint[], boolean)', 'execute')::text$$),
  'false true', 'Seule la clé de service note les envois');

select * from finish();
rollback;
