-- 24. Alertes complètes (migration v2_alertes) : une notification se remet en non lue, par son destinataire seul, à l'heure
-- de la base et sans faire repartir de mail ; les notifications de tâches disent lesquelles (créées par une étape, reçues
-- d'un autre référent, tâches d'un client, dossier préparé, tâches du jour), jamais celles d'une autre personne, d'un autre
-- lot ou seulement recalculées.
-- Source : demande d'Alvin du 31 décembre 2026 (docs/v2/sprint-3/README.md, section 7).
-- Jeu de test : operation_eloise (client_eloise, étape compromis, référente eloise, enzo en déco), sans aucune tâche. Enzo
-- est la seule déco : il est ajouté d'office aux opérations locatives.
begin;
set local client_min_messages = warning;
select plan(38);

create temporary table ops (nom text primary key, id uuid) on commit drop;
grant select on ops to authenticated, service_role;
create or replace function pg_temp.op(p_nom text) returns uuid language sql as $$ select id from pg_temp.ops where nom = p_nom $$;
-- Numéros (ordre) des tâches que cite la dernière notification d'une personne sur un dossier, dans l'ordre où elle les cite
create or replace function pg_temp.citees(p_nom text, p_type text, p_dossier uuid default null) returns text language sql as $$
  select (n.donnees->>'nb') || ' : ' || coalesce((select string_agg(coalesce(nullif(t.ordre, 0)::text, t.titre), ',' order by c.rang)
                                                    from jsonb_array_elements_text(n.donnees->'taches') with ordinality as c(id, rang)
                                                    join public.taches t on t.id = c.id::uuid), 'aucune')
    from public.notifications n
   where n.destinataire_id = tests.uid(p_nom) and n.type = p_type and (p_dossier is null or p_dossier in (n.operation_id, n.client_id))
   order by n.id desc limit 1 $$;
create or replace function pg_temp.mention(p_nom text) returns text language sql as $$
  select coalesce(lue_le::text, 'non lue') || ' ' || email_mode || ' ' || (email_envoye_le is not null)::text
    from public.notifications where destinataire_id = tests.uid(p_nom) and type = 'mention' $$;

-- 1. Remettre en non lue ----------------------------------------------------------------------------------------
select tests.se_connecter('eloise');
select is(tests.executer($$insert into public.activites (client_id, operation_id, type, contenu)
                           values (tests.id('client_eloise'), tests.id('operation_eloise'), 'commentaire',
                                   'À voir <@' || tests.uid('quentin') || '> <@' || tests.uid('lucas') || '> <@' || tests.uid('alvin') || '>')$$), '1',
  'Eloïse mentionne Quentin, Lucas et Alvin');
select tests.revenir();
update public.notifications set created_at = now() - interval '6 minutes';

select tests.se_connecter('quentin');
select is(tests.executer($$update public.notifications set lue_le = '2001-01-01' where destinataire_id = auth.uid()$$), '1', 'Quentin ouvre la sienne');
select tests.revenir();
select is(pg_temp.mention('quentin'), now()::text || ' rapide false', '… lue à l''heure de la base');
update public.notifications set lue_le = '2026-12-01 08:00+01' where destinataire_id = tests.uid('quentin');
select tests.se_connecter('quentin');
select is(tests.executer($$update public.notifications set lue_le = '2030-01-01' where destinataire_id = auth.uid()$$), '1', 'Il l''ouvre de nouveau');
select tests.revenir();
select is(pg_temp.mention('quentin'), '2026-12-01 08:00:00+01'::timestamptz::text || ' rapide false', '… déjà lue, l''heure ne bouge pas');
select tests.se_connecter('quentin');
select is(tests.executer($$update public.notifications set lue_le = null where destinataire_id = auth.uid()$$), '1', 'Quentin la remet en non lue');
select tests.revenir();
select is(pg_temp.mention('quentin'), 'non lue aucun false', '… non lue, et son mail rapide ne partira pas : il l''a déjà vue');

-- Lucas n'a pas ouvert la sienne : rien ne change pour lui, son mail part
select tests.se_connecter('lucas');
select is(tests.executer($$update public.notifications set lue_le = null where destinataire_id = auth.uid()$$), '1', 'Lucas marque non lue une notification qu''il n''a jamais ouverte');
select tests.revenir();
select is(pg_temp.mention('lucas'), 'non lue rapide false', '… son mail rapide reste à envoyer');
select tests.service();
select is(tests.valeur($$select string_agg(split_part(r.nom, ' ', 1), ',' order by r.nom) from public.reserver_notifications_email(20) as r$$), 'Alvin,Lucas',
  'Mails rapides : Alvin et Lucas, pas Quentin');
select is(tests.valeur($$select public.marquer_notifications_email(array(select id from public.notifications where type = 'mention' and email_mode = 'rapide'), true)::text$$), '2',
  'Leurs mails partent');
select tests.se_connecter('alvin');
select is(tests.executer($$update public.notifications set lue_le = now() where destinataire_id = auth.uid()$$), '1', 'Alvin lit la sienne après le mail');
select is(tests.executer($$update public.notifications set lue_le = null where destinataire_id = auth.uid()$$), '1', '… puis la remet en non lue');
select tests.service();
select is(tests.compter($$select * from public.reserver_notifications_email(20)$$), '0', '… aucun second mail');
select tests.revenir();
select is(pg_temp.mention('alvin'), 'non lue rapide true', '… et elle dit toujours « envoyée par mail »');

select tests.se_connecter('eloise');
select is(tests.executer($$update public.notifications set lue_le = null where destinataire_id = tests.uid('quentin')$$), '0', 'Eloïse ne touche pas à celle de Quentin');
select matches(tests.executer($$update public.notifications set lue_le = null, email_mode = 'rapide' where destinataire_id = auth.uid()$$), '^erreur 42501',
  'Seule la date de lecture s''écrit');
select tests.revenir();
insert into public.notifications (destinataire_id, type, lien, cle_dedup, email_mode, lue_le) values (tests.uid('enzo'), 'taches_du_jour', '/aujourdhui', 'essai:resume', 'resume', now());
select tests.se_connecter('enzo');
select is(tests.executer($$update public.notifications set lue_le = null where type = 'taches_du_jour'$$), '1', 'Un rappel du matin se remet en non lue');
select tests.revenir();
select is(tests.valeur($$select (lue_le is null)::text || ' ' || email_mode from public.notifications where cle_dedup = 'essai:resume'$$), 'true resume', '… et garde son mode');

-- Remise en non lue, elle suit la même vie que les autres
select tests.se_connecter('eloise');
select tests.executer($$update public.activites set supprime_le = now() where contenu like 'À voir%'$$);
select tests.revenir();
select is(tests.valeur($$select string_agg(split_part(u.full_name, ' ', 1), ',' order by u.full_name) from public.notifications n join public.users u on u.id = n.destinataire_id where n.type = 'mention'$$),
  'Alvin,Lucas', 'Le message retiré emporte la mention de Quentin ; celles déjà parties par mail restent');
delete from public.notifications;

-- 2. Tâches créées ou reçues en lot --------------------------------------------------------------------------------
select tests.se_connecter('quentin');
select tests.executer($$insert into public.operations (client_id, adresse, charge_id, nature) values (tests.id('client_quentin'), '1 rue des Alertes', tests.uid('quentin'), 'locatif')$$);
select tests.executer($$update public.operations set etape = 'offre_validee', date_offre_validee = private.aujourdhui() where adresse = '1 rue des Alertes'$$);
select tests.revenir();
insert into ops select 'a', id from public.operations where adresse = '1 rue des Alertes';
select is(pg_temp.citees('enzo', 'taches_etape', pg_temp.op('a')), '1 : 10', 'Offre validée : Enzo sait laquelle (devis d''ameublement)');
select is(tests.compter($$select 1 from public.notifications where type = 'taches_etape' and destinataire_id = tests.uid('quentin')$$), '0', 'Rien pour Quentin, qui a changé l''étape');

-- L'étape avance et la date de la précédente change : la tâche d'avant est recalculée, elle n'est pas nouvelle
select tests.se_connecter('quentin');
select is(tests.executer($$update public.operations set etape = 'compromis', date_compromis = private.aujourdhui(), date_offre_validee = private.aujourdhui() - 7, financement_mode = 'courtier_partenaire'
                            where id = pg_temp.op('a')$$), '1', 'Compromis, avec la date de l''offre corrigée dans le même enregistrement');
select tests.revenir();
select is(tests.valeur($$select (updated_at = now() and echeance < private.aujourdhui() + 10)::text from public.taches where operation_id = pg_temp.op('a') and ordre = 10$$), 'true', 'La tâche d''avant a bien été recalculée');
select is(pg_temp.citees('enzo', 'taches_etape', pg_temp.op('a')), '2 : 20,21', '… mais Enzo n''est prévenu que des deux nouvelles, la plus pressée d''abord');
select is(coalesce(nullif(current_setting('capsul.taches_lot', true), ''), 'vide'), 'vide', 'Le lot est vidé une fois annoncé');

-- Une date choisie à la main change l'ordre d'annonce
select tests.se_connecter('quentin');
select tests.executer($$update public.taches set echeance = private.aujourdhui() + 1 where operation_id = pg_temp.op('a') and ordre = 23$$);
select is(tests.executer($$update public.operations set charge_id = tests.uid('eloise') where id = pg_temp.op('a')$$), '1', 'Quentin passe la main à Eloïse');
select tests.revenir();
select is(tests.valeur($$select (jsonb_array_length(n.donnees->'taches') = (n.donnees->>'nb')::int and not exists (
                                   select 1 from jsonb_array_elements_text(n.donnees->'taches') as c(id) join public.taches t on t.id = c.id::uuid
                                    where t.assigne_id <> tests.uid('eloise') or t.statut <> 'a_faire' or t.operation_id <> pg_temp.op('a')))::text
                           from public.notifications n where n.type = 'taches_etape' and n.destinataire_id = tests.uid('eloise')$$), 'true', 'Eloïse reçoit la liste entière de ses tâches, et rien que les siennes');
select is(tests.valeur($$select t.ordre::text from public.notifications n join public.taches t on t.id = (n.donnees->'taches'->>0)::uuid
                          where n.type = 'taches_etape' and n.destinataire_id = tests.uid('eloise')$$),
  (select ordre::text from public.taches where operation_id = pg_temp.op('a') and assigne_id = tests.uid('eloise') and statut = 'a_faire' order by echeance, ordre, id limit 1),
  '… la plus pressée d''abord');

-- Dossier préparé après coup : celles qui restent à faire seulement
select tests.se_connecter('eloise');
select is(tests.valeur($$select (public.preparer_taches_etape(tests.id('operation_eloise'), array['7ac4e000-0000-4000-8000-000000000020']::uuid[]) > 0)::text$$), 'true', 'Eloïse prépare son dossier, prise de cotes déjà faite');
select tests.revenir();
select is(pg_temp.citees('enzo', 'taches_etape', tests.id('operation_eloise')), '1 : 21', 'Enzo n''est prévenu que de celle qui reste');

-- Client : à la création, puis quand il change de chargé
select tests.se_connecter('eloise');
select tests.valeur($$select public.creer_client(jsonb_build_object('nom', 'Client des Alertes', 'charge_id', tests.uid('quentin'), 'date_signature_contrat', '2026-12-20', 'origine', 'site'), '[{"prenom":"Nina"}]'::jsonb, '{}')::text$$);
select tests.revenir();
insert into ops select 'client', id from public.clients where nom = 'Client des Alertes';
select is(pg_temp.citees('quentin', 'taches_etape', pg_temp.op('client')), '2 : 1,2', 'Client créé pour Quentin : ses deux tâches');
select tests.se_connecter('quentin');
select tests.executer($$update public.taches set statut = 'faite' where client_id = pg_temp.op('client') and ordre = 1$$);
select is(tests.executer($$update public.clients set charge_id = tests.uid('lucas') where id = pg_temp.op('client')$$), '1', 'Quentin en fait une, puis confie le client à Lucas');
select tests.revenir();
select is(pg_temp.citees('lucas', 'taches_etape', pg_temp.op('client')), '1 : 2', 'Lucas ne reçoit que celle qui reste');

-- Une tâche confiée seule garde sa notification, avec son titre
select tests.se_connecter('eloise');
select tests.executer($$insert into public.taches (client_id, operation_id, titre, assigne_id) values (tests.id('client_eloise'), tests.id('operation_eloise'), 'Rappeler le syndic', tests.uid('enzo'))$$);
select tests.revenir();
select is(tests.valeur($$select (donnees->'taches' = jsonb_build_array(tache_id))::text || ' ' || (donnees->>'titre') from public.notifications where type = 'tache_attribuee'$$), 'true Rappeler le syndic',
  'Tâche confiée seule : son titre, et laquelle');

-- 3. Tâches du jour -----------------------------------------------------------------------------------------------------
delete from public.taches;
insert into public.taches (client_id, operation_id, titre, assigne_id, echeance) values
  (tests.id('client_eloise'), tests.id('operation_eloise'), 'Du jour', tests.uid('enzo'), private.aujourdhui()),
  (tests.id('client_eloise'), tests.id('operation_eloise'), 'En retard', tests.uid('enzo'), private.aujourdhui() - 3),
  (tests.id('client_eloise'), tests.id('operation_eloise'), 'De demain', tests.uid('enzo'), private.aujourdhui() + 1),
  (tests.id('client_quentin'), null, 'Tâche du client', tests.uid('quentin'), private.aujourdhui());
delete from public.notifications;
select private.rappeler(private.aujourdhui());
select is(pg_temp.citees('enzo', 'taches_du_jour') || ' / ' || pg_temp.citees('quentin', 'taches_du_jour'), '2 : En retard,Du jour / 1 : Tâche du client',
  'Tâches du jour : chacun les siennes, la plus en retard d''abord');
insert into public.taches (client_id, titre, assigne_id, echeance) select tests.id('client_eloise'), 'Tâche ' || n, tests.uid('eloise'), private.aujourdhui() - n from generate_series(1, 25) as n;
select private.rappeler(private.aujourdhui());
select is(tests.valeur($$select (donnees->>'nb') || ' ' || jsonb_array_length(donnees->'taches') || ' ' || (select titre from public.taches where id = (donnees->'taches'->>0)::uuid)
                           from public.notifications where type = 'taches_du_jour' and destinataire_id = tests.uid('eloise')$$), '25 20 Tâche 25', 'Au-delà de vingt, les vingt plus pressées');
select private.rappeler(private.aujourdhui() + 1);
select is(tests.valeur($$select string_agg(donnees->>'jour', ',') from public.notifications where type = 'taches_du_jour' and destinataire_id = tests.uid('enzo')$$), (private.aujourdhui() + 1)::text,
  'Le lendemain : une nouvelle liste, celle de la veille non lue est retirée');

select * from finish();
rollback;
